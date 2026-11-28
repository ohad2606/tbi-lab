/**
 * SEC (directive 2026-11-28-2306 item 1): the shared reader for files in sandbox-writable
 * directories (builder + harness). A symlink to a secret, a FIFO, a directory, an oversize or
 * growing file are typed rejections that carry no path, errno text or bytes.
 */
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  logSandboxRejection,
  readSandboxFile,
  readSandboxFileSync,
  SandboxFileError,
  writeSandboxFile,
  writeSandboxFileSync,
} from '../../harness/sandboxFile.js';

const SECRET = 'TOP-SECRET-0123456789';
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
function tmp() {
  const d = mkdtempSync(join(tmpdir(), 'sbx-'));
  dirs.push(d);
  return d;
}
const hasMkfifo = (() => {
  try {
    execFileSync('sh', ['-c', 'command -v mkfifo'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

type Reader = (
  dir: string,
  name: string,
  o: Parameters<typeof readSandboxFileSync>[2],
) => Promise<Buffer>;
const readers: [string, Reader][] = [
  ['sync', async (d, n, o) => readSandboxFileSync(d, n, o)],
  ['async', readSandboxFile],
];

async function code(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return 'ok';
  } catch (e) {
    expect(e).toBeInstanceOf(SandboxFileError);
    const err = e as SandboxFileError;
    // Nothing of the file, the path or errno in the error.
    expect(err.message).toBe(`sandbox file rejected: ${err.code}`);
    expect(JSON.stringify(e) + String(err.stack)).not.toContain(SECRET);
    return err.code;
  }
}

describe.each(readers)('readSandboxFile (%s)', (_kind, read) => {
  it('reads a regular file within the limit', async () => {
    const d = tmp();
    writeFileSync(join(d, 'a.txt'), 'hello');
    expect((await read(d, 'a.txt', { maxBytes: 5 })).toString()).toBe('hello');
    expect((await read(d, 'a.txt', { maxBytes: 9, exactBytes: 5 })).toString()).toBe('hello');
  });

  it('missing is a typed code', async () => {
    expect(await code(read(tmp(), 'nope', { maxBytes: 10 }))).toBe('missing');
  });

  it('a symlink to a secret is rejected and the secret appears nowhere', async () => {
    const d = tmp();
    const secret = join(tmp(), 'secret');
    writeFileSync(secret, SECRET);
    symlinkSync(secret, join(d, 'out'));
    expect(await code(read(d, 'out', { maxBytes: 1024 }))).toBe('not_regular');
    expect(await code(read(d, 'out', { maxBytes: 1024, truncate: true }))).toBe('not_regular');
  });

  it('a directory is rejected', async () => {
    const d = tmp();
    mkdirSync(join(d, 'sub'));
    expect(await code(read(d, 'sub', { maxBytes: 10 }))).toBe('not_regular');
  });

  it('a name with a path separator or dot-dot is rejected', async () => {
    const d = tmp();
    mkdirSync(join(d, 'sub'));
    writeFileSync(join(d, 'sub', 'x'), 'x');
    expect(await code(read(d, 'sub/x', { maxBytes: 10 }))).toBe('not_regular');
    expect(await code(read(join(d, 'sub'), '..', { maxBytes: 10 }))).toBe('not_regular');
    expect(await code(read(d, '', { maxBytes: 10 }))).toBe('not_regular');
  });

  it.skipIf(!hasMkfifo)('a FIFO is rejected at once (no blocking open or read)', async () => {
    const d = tmp();
    execFileSync('mkfifo', [join(d, 'fifo')]);
    const t0 = Date.now();
    expect(await code(read(d, 'fifo', { maxBytes: 10 }))).toBe('not_regular');
    expect(Date.now() - t0).toBeLessThan(2000);
  });

  it('oversize by one byte is too_large; truncate returns the first maxBytes', async () => {
    const d = tmp();
    writeFileSync(join(d, 'big'), Buffer.alloc(11, 0x41));
    expect(await code(read(d, 'big', { maxBytes: 10 }))).toBe('too_large');
    expect((await read(d, 'big', { maxBytes: 10, truncate: true })).length).toBe(10);
  });

  it('an exact size mismatch is bad_size', async () => {
    const d = tmp();
    writeFileSync(join(d, 'img'), Buffer.alloc(9));
    expect(await code(read(d, 'img', { maxBytes: 10, exactBytes: 10 }))).toBe('bad_size');
    writeFileSync(join(d, 'img'), Buffer.alloc(11));
    expect(await code(read(d, 'img', { maxBytes: 11, exactBytes: 10 }))).toBe('bad_size');
  });
});

describe.each(readers)('readSandboxFile growth (%s)', (_kind, read) => {
  // A regular file whose content exceeds what fstat reported: /proc files report size 0 and
  // then return their bytes - deterministically what a file still growing after fstat looks like.
  it.skipIf(!existsSync('/proc/self/status'))(
    'more bytes than fstat reported is rejected',
    async () => {
      expect(await code(read('/proc/self', 'status', { maxBytes: 1 << 20 }))).toBe('too_large');
    },
  );
});

describe('writeSandboxFile', () => {
  it.each([
    ['sync', async (d: string, n: string, s: string) => writeSandboxFileSync(d, n, s, 0o640)],
    ['async', (d: string, n: string, s: string) => writeSandboxFile(d, n, s, 0o640)],
  ])('%s: replaces a planted symlink instead of writing through it', async (_k, write) => {
    const d = tmp();
    const target = join(tmp(), 'victim');
    writeFileSync(target, SECRET);
    symlinkSync(target, join(d, 'spec'));
    await write(d, 'spec', 'new');
    expect(readFileSync(target, 'utf8')).toBe(SECRET);
    expect(lstatSync(join(d, 'spec')).isFile()).toBe(true);
    expect(readFileSync(join(d, 'spec'), 'utf8')).toBe('new');
    expect((lstatSync(join(d, 'spec')).mode & 0o777).toString(8)).toBe('640');
  });

  it('a symlink to a missing target is not created through', () => {
    const d = tmp();
    const target = join(tmp(), 'new-file');
    symlinkSync(target, join(d, 'spec'));
    writeSandboxFileSync(d, 'spec', 'x', 0o600);
    expect(existsSync(target)).toBe(false);
  });
});

describe('logSandboxRejection', () => {
  it('writes one JSON line with event, site and code only', () => {
    const spy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    logSandboxRejection('builder.step', 'too_large');
    expect(spy).toHaveBeenCalledTimes(1);
    const line = spy.mock.calls[0]![0] as string;
    expect(line.endsWith('\n') && line.indexOf('\n') === line.length - 1).toBe(true);
    expect(JSON.parse(line)).toEqual({
      event: 'sandbox_file_rejected',
      site: 'builder.step',
      code: 'too_large',
    });
    spy.mockRestore();
  });
});
