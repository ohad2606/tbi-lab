/**
 * SEC (directive 2026-11-28-2306 item 1): reading and writing files in a directory that sandboxed
 * code can write (a build job's directory, a runtime session's directory). The sandbox may have
 * replaced any name there with a symlink (to a secret of the trusted service), a FIFO (a read
 * that never returns), a directory, or a file that is huge or still growing.
 *
 * Every read: a plain name (no path separators), opened O_RDONLY|O_NOFOLLOW|O_NONBLOCK, fstat
 * must be a regular file within the size limit, at most limit+1 bytes are read (growth after the
 * fstat is detected), the descriptor is always closed. A failure is a typed code only: never a
 * path, an errno text or file bytes, so nothing of a symlink target can leak into results or logs.
 *
 * Shared by the Build Service (builder/) and the Session Host (harness/launcher.ts); both are
 * esbuild bundles, so this module ships wherever its importers do.
 */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  closeSync,
  constants,
  fstatSync,
  openSync,
  readSync,
  renameSync,
  rmSync,
  writeSync,
} from 'node:fs';
import { open, rename, rm } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

export type SandboxFileCode = 'missing' | 'not_regular' | 'too_large' | 'bad_size';

export class SandboxFileError extends Error {
  constructor(readonly code: SandboxFileCode) {
    super(`sandbox file rejected: ${code}`);
    this.name = 'SandboxFileError';
  }
}

export interface SandboxReadOptions {
  /** Largest accepted size (bytes). */
  maxBytes: number;
  /** The file must be exactly this many bytes. */
  exactBytes?: number;
  /** Return the first maxBytes of a larger regular file instead of rejecting it. */
  truncate?: boolean;
}

const NAME = /^[A-Za-z0-9._-]+$/;
const READ_FLAGS = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;
const WRITE_FLAGS =
  constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW;

function checkName(name: string): void {
  // `.` and `..` match the character class: refuse them explicitly.
  if (!NAME.test(name) || name === '.' || name === '..') throw new SandboxFileError('not_regular');
}

function codeOf(e: unknown): SandboxFileCode {
  if (e instanceof SandboxFileError) return e.code;
  const errno = (e as NodeJS.ErrnoException | null)?.code;
  if (errno === 'ENOENT' || errno === 'ENOTDIR') return 'missing';
  // ELOOP (a symlink under O_NOFOLLOW), EISDIR, EACCES, ENXIO, ...: not a file the service reads.
  return 'not_regular';
}

function finish(buf: Buffer, got: number, size: number, opts: SandboxReadOptions): Buffer {
  // More than fstat reported: the file grew while being read (still written by the sandbox).
  if (got > size && !opts.truncate) throw new SandboxFileError('too_large');
  if (got > opts.maxBytes) {
    if (!opts.truncate) throw new SandboxFileError('too_large');
    got = opts.maxBytes;
  }
  if (opts.exactBytes !== undefined && got !== opts.exactBytes)
    throw new SandboxFileError('bad_size');
  return buf.subarray(0, got);
}

function precheck(size: number, isFile: boolean, opts: SandboxReadOptions): void {
  if (!isFile) throw new SandboxFileError('not_regular');
  if (size > opts.maxBytes && !opts.truncate) throw new SandboxFileError('too_large');
  if (opts.exactBytes !== undefined && size !== opts.exactBytes)
    throw new SandboxFileError('bad_size');
}

/** Read `dir/name` from a sandbox-writable directory. Throws SandboxFileError only. */
export function readSandboxFileSync(dir: string, name: string, opts: SandboxReadOptions): Buffer {
  try {
    checkName(name);
    const fd = openSync(join(dir, name), READ_FLAGS);
    try {
      const st = fstatSync(fd);
      precheck(st.size, st.isFile(), opts);
      const buf = Buffer.alloc(Math.min(opts.maxBytes, st.size) + 1);
      let got = 0;
      while (got < buf.length) {
        const n = readSync(fd, buf, got, buf.length - got, got);
        if (n === 0) break;
        got += n;
      }
      return finish(buf, got, st.size, opts);
    } finally {
      closeSync(fd);
    }
  } catch (e) {
    throw new SandboxFileError(codeOf(e));
  }
}

/** Asynchronous readSandboxFileSync (same checks, same codes). */
export async function readSandboxFile(
  dir: string,
  name: string,
  opts: SandboxReadOptions,
): Promise<Buffer> {
  try {
    checkName(name);
    const fh = await open(join(dir, name), READ_FLAGS);
    try {
      const st = await fh.stat();
      precheck(st.size, st.isFile(), opts);
      const buf = Buffer.alloc(Math.min(opts.maxBytes, st.size) + 1);
      let got = 0;
      while (got < buf.length) {
        const { bytesRead } = await fh.read(buf, got, buf.length - got, got);
        if (bytesRead === 0) break;
        got += bytesRead;
      }
      return finish(buf, got, st.size, opts);
    } finally {
      await fh.close();
    }
  } catch (e) {
    throw new SandboxFileError(codeOf(e));
  }
}

/**
 * Write a fresh `dir/name` in a sandbox-writable directory: whatever is there (a planted symlink
 * included) is removed, then the file is created exclusively without following links. A name
 * re-planted between the two fails the write instead of redirecting it.
 */
export function writeSandboxFileSync(
  dir: string,
  name: string,
  data: string | Uint8Array,
  mode: number,
): void {
  checkName(name);
  rmSync(join(dir, name), { force: true, recursive: true });
  createFileExclusiveSync(dir, name, data, mode);
}

/**
 * Create `dir/name` exclusively (O_CREAT|O_EXCL|O_NOFOLLOW): an existing name of any kind, a link
 * included, fails the call instead of being replaced or followed.
 */
export function createFileExclusiveSync(
  dir: string,
  name: string,
  data: string | Uint8Array,
  mode: number,
): void {
  checkName(name);
  const fd = openSync(join(dir, name), WRITE_FLAGS, mode);
  try {
    const b = typeof data === 'string' ? Buffer.from(data) : data;
    let off = 0;
    while (off < b.length) off += writeSync(fd, b, off, b.length - off);
  } finally {
    closeSync(fd);
  }
}

/** Asynchronous writeSandboxFileSync. */
export async function writeSandboxFile(
  dir: string,
  name: string,
  data: string | Uint8Array,
  mode: number,
): Promise<void> {
  checkName(name);
  const p = join(dir, name);
  await rm(p, { force: true, recursive: true });
  const fh = await open(p, WRITE_FLAGS, mode);
  try {
    await fh.writeFile(data);
  } finally {
    await fh.close();
  }
}

/** Names a directory gets when it could not be removed (same parent; retried by the sweeps). */
export const LEFTOVER_PREFIX = '.leftover-';

function leftoverName(path: string): string | null {
  if (basename(path).startsWith(LEFTOVER_PREFIX)) return null; // already set aside
  return join(dirname(path), `${LEFTOVER_PREFIX}${randomBytes(8).toString('hex')}`);
}

/**
 * Remove a directory tree that sandboxed code could write. Never throws. When the removal fails
 * (an entry the service may not delete), whatever is left is renamed within the same parent to
 * `.leftover-<random>`, so the original name is free again; the sweeps retry leftovers. False
 * when anything was left behind. The caller logs (logDiscardFailed): no path, no error text.
 */
export function discardDir(path: string): boolean {
  try {
    rmSync(path, { recursive: true, force: true });
    return true;
  } catch {
    const to = leftoverName(path);
    if (to)
      try {
        renameSync(path, to);
      } catch {
        // left in place: the next sweep tries again
      }
    return false;
  }
}

/** How long one directory removal may take before it counts as failed. */
export const DISCARD_TIMEOUT_MS = 60_000;

export interface DiscardOptions {
  /** The `rm` program (default /usr/bin/rm; tests). */
  rm?: string;
  timeoutMs?: number;
}

/** True when `rm` removed the tree (or nothing was there); false on any failure or timeout. */
function removeTree(path: string, opts: DiscardOptions): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      // An argument array, no shell; its output (paths, errno text) is never read.
      const child = spawn(opts.rm ?? '/usr/bin/rm', ['-rf', '--one-file-system', '--', path], {
        stdio: 'ignore',
        timeout: opts.timeoutMs ?? DISCARD_TIMEOUT_MS,
        killSignal: 'SIGKILL',
      });
      child.on('error', () => resolve(false));
      // Settles only once the process has ended: nothing is still removing after this.
      child.on('close', (code) => resolve(code === 0));
    } catch {
      resolve(false);
    }
  });
}

/**
 * discardDir for a long-running service, in bounded memory: `fs.promises.rm` holds memory in
 * proportion to the number of entries, which the sandbox chooses. coreutils `rm` walks by
 * directory descriptor, follows no link, reads large directories in batches and stays on one
 * file system. The caller must have confirmed that nothing of the sandbox still runs there.
 */
export async function discardDirAsync(path: string, opts: DiscardOptions = {}): Promise<boolean> {
  if (await removeTree(path, opts)) return true;
  const to = leftoverName(path);
  if (to)
    try {
      await rename(path, to);
    } catch {
      // left in place: the next sweep tries again
    }
  return false;
}

/** The one operator line for directories that could not be removed (count only). */
export function logDiscardFailed(site: string, count: number): void {
  if (count > 0)
    process.stdout.write(`${JSON.stringify({ event: 'sandbox_discard_failed', site, count })}\n`);
}

/** The one operator line for a sandbox unit that could not be confirmed stopped. */
export function logStopFailed(site: string, count?: number): void {
  process.stdout.write(
    `${JSON.stringify({ event: 'sandbox_stop_failed', site, ...(count === undefined ? {} : { count }) })}\n`,
  );
}

/** The one operator line for a rejected sandbox file (no path, no errno text, no bytes). */
export function logSandboxRejection(site: string, code: SandboxFileCode): void {
  process.stdout.write(`${JSON.stringify({ event: 'sandbox_file_rejected', site, code })}\n`);
}
