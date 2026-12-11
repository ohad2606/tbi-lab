/**
 * TBI-022: the pending sign-up store. One JSON file per request in a private directory
 * (dir 0700, files 0600, owned by the process user), written atomically (exclusive temp file,
 * fsync, rename). A directory that is readable by group/other is refused, not repaired.
 * Personal data (name, address, role) lives only here until the request is purged; the account
 * itself lives in the helper's registry once approved.
 */
import { createHash, randomBytes } from 'node:crypto';
import { lstat, mkdir, open, readdir, rename, stat, unlink, writeFile } from 'node:fs/promises';
import type { FileHandle } from 'node:fs/promises';
import { constants, type Stats } from 'node:fs';
import { join } from 'node:path';
import { newRequestId, REQUEST_ID_RE } from '../common.js';
import { errorClass } from './errors.js';
import { serialById } from './locks.js';
import type { SignupInput } from './validate.js';

export const STATUSES = [
  'pending',
  'approved',
  'rejected',
  'email_queued',
  'email_sent',
  'email_failed',
] as const;
export type SignupStatus = (typeof STATUSES)[number];

/**
 * Requests that still need the owner or are still in flight: undecided, approved with the
 * account step or the email not finished, the email scheduled by quiet hours, or the email
 * failed (Resend). The admin UI lists exactly these (`GET /signups/open`).
 */
export const OPEN_STATUSES: readonly SignupStatus[] = [
  'pending',
  'approved',
  'email_queued',
  'email_failed',
];

export interface SignupRecord extends SignupInput {
  v: 1;
  id: string;
  status: SignupStatus;
  createdAt: string;
  updatedAt: string;
  /** The account was added through the existing account path (idempotent flag). */
  accountAdded: boolean;
  /** Set before a send is attempted: a crash mid-send never causes an automatic second email. */
  emailAttemptedAt: string | null;
  emailAttempts: number;
  /** While status is `email_queued`: ISO time from which the approval email may be sent (quiet hours). */
  emailSendAfter: string | null;
  /** Error class only (never a response body or address). */
  lastError: string | null;
  /** Derived on read from the `<id>.notified` marker (written by the intake, never a record rewrite). */
  notified: boolean;
  /** Derived on read from the `<id>.notifyq` marker: the alert was deferred by quiet hours and is not sent yet. */
  notifyPending: boolean;
  /**
   * BETA-G1: set (ISO time) when the auto-approve sweep claimed this request against the daily
   * cap. Absent on every record while auto-approve is off (records are then unchanged).
   */
  autoApprovedAt?: string;
  /**
   * BETA-G1: `'owner'` when the owner's own approver added the account (e.g. after a failed
   * automatic attempt) or, with DEC-39, took an auto-claimed request over. Display (the row is
   * shown as approved automatically only without it) and one decision: with it the approval mail
   * is never exempt from quiet hours (DEC-39). Not read for pause hold, cap, cut-off or
   * eligibility. The record is intake-writable. Additive, no schema bump.
   */
  approvedBy?: 'owner';
  /**
   * BETA-G1 s8: `'web'` on a request that came through the browser route (`POST /signup/web`);
   * absent on every `/signup` (Apps Script) request. Additive, no schema bump (`v` stays 1).
   * Counted against the web sub-cap (`maxWebRecords`, via the `<id>.web` marker) and excluded
   * from auto-approval by default (autoApprove.ts).
   */
  origin?: 'web';
  /**
   * G1-AUTO-VERIFY: display mirrors written by the admin (verify mail sent / address confirmed).
   * Absent while email verification is off. Never trusted for a decision: the admin-only verify
   * state (verifyState.ts) is the source.
   */
  verifySentAt?: string;
  verifiedAt?: string;
}

/** An owner-alert marker (`<id>.notified`, `<id>.notifyq`). */
const NOTIFY_MARKER_RE = /^([0-9A-HJKMNP-TV-Z]{26})\.(?:notified|notifyq)$/;
/** G1-AUTO-VERIFY: a confirm marker dropped by the intake (`<id>.vq-<sha256(token)[0:16]>`). */
export const VERIFY_MARKER_RE = /^([0-9A-HJKMNP-TV-Z]{26})\.vq-([0-9a-f]{16})$/;
/** G1-AUTO-VERIFY slice 2: a resend request dropped by the intake (`<id>.rq`, empty, one per id). */
export const RESEND_MARKER_RE = /^([0-9A-HJKMNP-TV-Z]{26})\.rq$/;
/** At most this many confirm markers per request (counted under the store mutex). */
export const VERIFY_MARKERS_PER_ID = 3;
const VQ_SUFFIX_RE = /^[0-9a-f]{16}$/;

/** Outcome class of an intake marker write (logged as a class only; the answer never depends on it). */
export type MarkerOutcome = 'written' | 'exists' | 'skip' | 'limit';

/**
 * Retention (owner directive 2026-11-21, matching the notice published in the sign-up form):
 * a request that was not approved (`pending`, `rejected`) is deleted within `notApprovedMs` of
 * its creation; every other request (approved, email queued / failed / sent) is deleted at the
 * latest `maxMs` after its creation. Both are absolute, counted from `createdAt`: an update
 * (a retry, a cap refusal) never extends them.
 */
export interface Retention {
  notApprovedMs: number;
  maxMs: number;
}
const DAY_MS = 86_400_000;
export const DEFAULT_RETENTION: Retention = {
  notApprovedMs: 90 * DAY_MS,
  maxMs: 365 * DAY_MS,
};
/** Upper bound of both settings: the published notice says "up to 12 months". */
export const RETENTION_MAX_DAYS = 365;

/**
 * `TBI_SIGNUP_RETENTION_PENDING_DAYS` (not approved, default 90) and
 * `TBI_SIGNUP_RETENTION_MAX_DAYS` (everything, default 365): whole days 1..365, the first not
 * larger than the second. A set but invalid value throws (the caller refuses the feature).
 */
export function retentionFromEnv(env: NodeJS.ProcessEnv): Retention {
  const days = (name: string, dflt: number): number => {
    const v = env[name];
    if (v === undefined || v === '') return dflt * DAY_MS;
    if (!/^\d+$/.test(v) || Number(v) < 1 || Number(v) > RETENTION_MAX_DAYS)
      throw new Error(`${name} must be a whole number of days from 1 to ${RETENTION_MAX_DAYS}`);
    return Number(v) * DAY_MS;
  };
  const notApprovedMs = days(
    'TBI_SIGNUP_RETENTION_PENDING_DAYS',
    DEFAULT_RETENTION.notApprovedMs / DAY_MS,
  );
  const maxMs = days('TBI_SIGNUP_RETENTION_MAX_DAYS', DEFAULT_RETENTION.maxMs / DAY_MS);
  if (notApprovedMs > maxMs)
    throw new Error(
      'TBI_SIGNUP_RETENTION_PENDING_DAYS must not exceed TBI_SIGNUP_RETENTION_MAX_DAYS',
    );
  return { notApprovedMs, maxMs };
}

/** BETA-G1: the step of `PendingStore.deleteNow` that failed, as tagged in the server log. */
export type DeleteStage = 'history' | 'side' | 'web' | 'record' | 'verify' | 'audit';

/** K12: the result of `PendingStore.deleteNow`. */
export type DeleteOutcome = 'deleted' | 'already_deleted' | 'not_found' | 'incomplete';

/**
 * `not_found`: no such record (ENOENT / ENOTDIR, or a malformed id). `unreadable`: the record
 * file exists but could not be read (EACCES, EIO, ...): never "gone", so callers keep every
 * marker, claim and verify state of it.
 */

/**
 * BETA-G1 precondition 5 (shared user): the intake runs as the admin's user and can write any file
 * in this directory, so every store file is opened without following a symlink and without
 * blocking on a FIFO (O_NOFOLLOW | O_NONBLOCK), and the OPENED descriptor must be a regular file
 * owned by this process's uid and at most this size. Records and markers are a few hundred bytes
 * (fields capped in validate.ts). A refused file is "exists but unreadable", never "gone".
 */
export const STORE_FILE_MAX_BYTES = 256 * 1024;
/**
 * The delete-history lookup reads `audit.log` backwards from its end, at most this many bytes. An
 * id whose newest `delete` line lies further back is answered `incomplete` (fail closed), never
 * `not_found` or `already_deleted`; see the runbook (log rotation).
 */
export const AUDIT_SCAN_MAX_BYTES = 16 * 1024 * 1024;
const AUDIT_SCAN_CHUNK = 64 * 1024;
/**
 * Longest audit line the reader considers, in bytes without the newline (the writer's lines are
 * about 100). A longer one is skipped and never held whole.
 */
export const AUDIT_LINE_MAX = 512;
/** The writer's `time` word (`Date.toISOString`) and its only fifth word. */
const AUDIT_TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const AUDIT_ACTOR_TAGS: readonly string[] = ['actor=auto'];

/** Thrown for a store file that is a link, special file, foreign-owned or oversize (class code). */
export class StoreFileRefused extends Error {
  constructor(readonly code: 'not_regular' | 'foreign_owner' | 'too_large') {
    super(`store_file_refused_${code}`);
  }
}

async function checkOpened(fh: FileHandle, maxBytes: number): Promise<Stats> {
  const st = await fh.stat();
  if (!st.isFile()) throw new StoreFileRefused('not_regular');
  const uid = process.getuid?.();
  if (uid !== undefined && st.uid !== uid) throw new StoreFileRefused('foreign_owner');
  if (st.size > maxBytes) throw new StoreFileRefused('too_large');
  return st;
}

/** Reads a store file: see STORE_FILE_MAX_BYTES. A symlink fails with ELOOP, a FIFO is refused. */
export async function readStoreFile(
  file: string,
  maxBytes = STORE_FILE_MAX_BYTES,
): Promise<string> {
  const fh = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    await checkOpened(fh, maxBytes);
    const text = await fh.readFile('utf8');
    // Grown between fstat and read: refused as well.
    if (Buffer.byteLength(text) > maxBytes) throw new StoreFileRefused('too_large');
    return text;
  } finally {
    await fh.close();
  }
}

/**
 * Creates (0600) or keeps an empty intake marker without truncating it: no link is followed, a
 * FIFO never blocks, and the opened file must be regular and our own (else it throws).
 */
async function touchStoreFile(file: string): Promise<void> {
  const fh = await open(
    file,
    constants.O_WRONLY | constants.O_CREAT | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    0o600,
  );
  try {
    await checkOpened(fh, Number.POSITIVE_INFINITY);
  } finally {
    await fh.close();
  }
}

export class StoreError extends Error {
  constructor(readonly code: 'unsafe_dir' | 'not_found' | 'unreadable' | 'corrupt' | 'full') {
    super(code);
  }
}

const errCode = (e: unknown): string | undefined => (e as { code?: string } | null)?.code;

/** An address marker file name (`<sha256(address)>.mark`). */
const MARK_RE = /^[0-9a-f]{64}\.mark$/;
const MARK_READ = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK;

const AUDIT_APPEND =
  constants.O_RDWR |
  constants.O_APPEND |
  constants.O_CREAT |
  constants.O_NOFOLLOW |
  constants.O_NONBLOCK;

/**
 * Whether the last byte of a non-empty open file is a newline. False when it cannot be read (the
 * writer then adds one: a blank line is skipped by the reader, a glued line is lost).
 */
async function endsWithNewline(fh: FileHandle, size: number): Promise<boolean> {
  try {
    const last = Buffer.alloc(1);
    const { bytesRead } = await fh.read(last, 0, 1, size - 1);
    return bytesRead === 1 && last[0] === 0x0a;
  } catch {
    return false;
  }
}

async function syncDir(dir: string): Promise<void> {
  const fh = await open(dir, constants.O_RDONLY);
  try {
    await fh.sync();
  } finally {
    await fh.close();
  }
}

/**
 * The text of an address marker, or null when it is absent or not a regular file (a directory,
 * symlink or FIFO cannot hold an id: never followed or read). Throws when it cannot be examined
 * or read, also when it is foreign-owned or oversize (`readStoreFile`). The open flags and the
 * fstat cover an entry swapped between the two calls.
 */
async function readMark(path: string): Promise<string | null> {
  try {
    if (!(await lstat(path)).isFile()) return null;
    return (await readStoreFile(path)).trim();
  } catch (e) {
    if (errCode(e) === 'ENOENT') return null;
    throw e;
  }
}

/** Whether `path` exists and is not a regular file (lstat: a symlink is never followed). */
async function notRegularFile(path: string): Promise<boolean> {
  try {
    return !(await lstat(path)).isFile();
  } catch (e) {
    if (errCode(e) === 'ENOENT') return false;
    throw e;
  }
}

/** A log-safe class of an error: its E-code, else `errorClass` (never a message or path). */
function logClass(e: unknown): string {
  const code = errCode(e);
  return typeof code === 'string' && /^E[A-Z0-9]{1,30}$/.test(code) ? code : errorClass(e);
}

/** `readMark` for callers that treat an unreadable marker as holding nothing. */
const markText = async (path: string): Promise<string> =>
  (await readMark(path).catch(() => null)) ?? '';

/** Whether an error from `PendingStore.get` means the record is absent (or unusable garbage). */
const goneOrCorrupt = (e: unknown): boolean =>
  e instanceof StoreError && (e.code === 'not_found' || e.code === 'corrupt');

export class PendingStore {
  constructor(
    private readonly dir: string,
    private readonly opts: {
      now?: () => number;
      maxRecords?: number;
      /**
       * BETA-G1 s8: at most this many web-origin records in the store at once (a sub-cap of
       * `maxRecords`), so the browser route can never fill the store shared with `/signup`.
       */
      maxWebRecords?: number;
      /**
       * G1-AUTO-VERIFY: called under the per-id lock after a record was deleted (owner delete or
       * purge), to remove the admin's verify state for it. Errors are ignored here (the verify
       * sweep also removes orphan state).
       */
      onRemoved?: (id: string) => Promise<void>;
      /** Fixed class lines only (never an id, path or address). */
      log?: (line: string) => void;
      /** Tests only: overrides `AUDIT_SCAN_MAX_BYTES`. */
      auditScanMaxBytes?: number;
    } = {},
  ) {}

  private now(): number {
    return (this.opts.now ?? Date.now)();
  }

  /** Creates the directory (0700) when missing; refuses one that others can read or write. */
  async init(): Promise<void> {
    await mkdir(this.dir, { recursive: true, mode: 0o700 });
    const s = await stat(this.dir);
    if (!s.isDirectory() || (s.mode & 0o077) !== 0) throw new StoreError('unsafe_dir');
  }

  private path(id: string): string {
    if (!REQUEST_ID_RE.test(id)) throw new StoreError('not_found');
    return join(this.dir, `${id}.json`);
  }

  private async write(id: string, rec: SignupRecord, exclusive: boolean): Promise<void> {
    const tmp = join(this.dir, `${id}.${randomBytes(6).toString('hex')}.tmp`);
    const fh = await open(tmp, 'wx', 0o600);
    try {
      try {
        await fh.chmod(0o600);
        await fh.writeFile(`${JSON.stringify(rec)}\n`, 'utf8');
        await fh.sync();
      } finally {
        await fh.close();
      }
      if (exclusive) {
        // A fresh id never collides in practice; refuse rather than overwrite if it does.
        if (
          await stat(this.path(id)).then(
            () => true,
            () => false,
          )
        )
          throw new Error('exists');
      }
      await rename(tmp, this.path(id));
    } catch (e) {
      await unlink(tmp).catch(() => undefined);
      throw e;
    }
  }

  private markPath(email: string): string {
    return join(this.dir, `${createHash('sha256').update(email).digest('hex')}.mark`);
  }

  private chain: Promise<unknown> = Promise.resolve();
  /** In-process mutex for intake (the marker file is the cross-process guard). */
  private exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.chain.then(fn, fn);
    this.chain = run.catch(() => undefined);
    return run;
  }

  /**
   * Number of record files, and of those with a `<id>.web` marker (web origin), without reading
   * them. A marker without its record (a crash between the two writes) is not counted.
   */
  private async count(): Promise<{ all: number; web: number }> {
    const files = await readdir(this.dir);
    const ids = new Set<string>();
    for (const f of files) {
      const m = /^([0-9A-HJKMNP-TV-Z]{26})\.json$/.exec(f);
      if (m) ids.add(m[1]!);
    }
    let web = 0;
    for (const f of files) {
      const m = /^([0-9A-HJKMNP-TV-Z]{26})\.web$/.exec(f);
      if (m && ids.has(m[1]!)) web++;
    }
    return { all: ids.size, web };
  }

  /** A web, pending, not (mirror-)verified record, else null; never throws for a missing one. */
  private async markerTarget(id: string): Promise<SignupRecord | null> {
    if (!REQUEST_ID_RE.test(id)) return null;
    const r = await this.getOrNull(id);
    return r && r.origin === 'web' && r.status === 'pending' && !r.verifiedAt ? r : null;
  }

  /** Empty file, exclusive, 0600; EEXIST counts as success. Names only from fixed patterns. */
  private async touchMarker(name: string): Promise<MarkerOutcome> {
    try {
      const fh = await open(join(this.dir, name), 'wx', 0o600);
      await fh.close();
      return 'written';
    } catch (e) {
      if ((e as { code?: string }).code === 'EEXIST') return 'exists';
      throw e;
    }
  }

  /**
   * G1-AUTO-VERIFY slice 2 (intake): `<id>.vq-<suffix>`, zero bytes, only for an existing web
   * pending unverified record, at most VERIFY_MARKERS_PER_ID per id (counted under the mutex).
   */
  writeVerifyMarker(id: string, suffix: string): Promise<MarkerOutcome> {
    if (!REQUEST_ID_RE.test(id) || !VQ_SUFFIX_RE.test(suffix)) return Promise.resolve('skip');
    return this.exclusive(async () => {
      if (!(await this.markerTarget(id))) return 'skip';
      const name = `${id}.vq-${suffix}`;
      let n = 0;
      for (const f of await readdir(this.dir)) {
        if (f === name) return 'exists';
        const m = VERIFY_MARKER_RE.exec(f);
        if (m && m[1] === id) n++;
      }
      if (n >= VERIFY_MARKERS_PER_ID) return 'limit';
      return this.touchMarker(name);
    });
  }

  /** `<id>.rq` for an existing web pending unverified record (empty, one per id). */
  writeResendMarker(id: string): Promise<MarkerOutcome> {
    if (!REQUEST_ID_RE.test(id)) return Promise.resolve('skip');
    return this.exclusive(async () => {
      if (!(await this.markerTarget(id))) return 'skip';
      return this.touchMarker(`${id}.rq`);
    });
  }

  /** Resend by address: the address marker's holder (sha256 key), then as `writeResendMarker`. */
  async writeResendMarkerFor(email: string): Promise<MarkerOutcome> {
    const holder = await markText(this.markPath(email));
    return REQUEST_ID_RE.test(holder) ? this.writeResendMarker(holder) : 'skip';
  }

  private webMarkPath(id: string): string {
    return join(this.dir, `${this.idOnly(id)}.web`);
  }

  /**
   * Create unless the address already has a live (non-rejected) request. The address is keyed by
   * sha256 in `<hash>.mark` (created exclusively, holds the record id), so concurrent posts, in
   * this process (mutex) or another one (O_EXCL), yield exactly one record. A marker whose record
   * is gone or rejected is stale and is taken over.
   *
   * BETA-G1 s8, `origin: 'web'`: the record carries `origin: 'web'` and a `<id>.web` marker
   * (written before the record, so a stored web record is always counted). The caps are checked
   * BEFORE the dedupe for web: at the web sub-cap a known and an unknown address both get `full`
   * (no address oracle for the unauthenticated route).
   */
  createIfNew(
    input: SignupInput,
    o: { origin?: 'web' } = {},
  ): Promise<{ created: boolean; record: SignupRecord }> {
    return this.exclusive(async () => {
      const web = o.origin === 'web';
      const max = this.opts.maxRecords;
      const maxWeb = this.opts.maxWebRecords;
      const capped = async (): Promise<boolean> => {
        if (max === undefined && (!web || maxWeb === undefined)) return false;
        const n = await this.count();
        return (
          (max !== undefined && n.all >= max) || (web && maxWeb !== undefined && n.web >= maxWeb)
        );
      };
      if (web && (await capped())) throw new StoreError('full');
      const mark = this.markPath(input.email);
      const claim = async (id: string): Promise<boolean> => {
        try {
          await writeFile(mark, `${id}\n`, { flag: 'wx', mode: 0o600 });
          return true;
        } catch (e) {
          if ((e as { code?: string }).code === 'EEXIST') return false;
          throw e;
        }
      };
      // Dedupe first: at the cap a repeat of a live request is still answered (not 'full').
      const existing = await markText(mark);
      if (REQUEST_ID_RE.test(existing)) {
        const cur = await this.getOrNull(existing);
        if (cur && cur.status !== 'rejected') return { created: false, record: cur };
      }
      if (!web && (await capped())) throw new StoreError('full');
      const rec = this.build(input);
      if (web) rec.origin = 'web';
      if (!(await claim(rec.id))) {
        const holder = await markText(mark);
        const cur = REQUEST_ID_RE.test(holder) ? await this.getOrNull(holder) : null;
        if (cur && cur.status !== 'rejected') return { created: false, record: cur };
        await unlink(mark).catch(() => undefined); // stale: take over
        if (!(await claim(rec.id))) throw new StoreError('corrupt');
      }
      try {
        if (web) await writeFile(this.webMarkPath(rec.id), '', { flag: 'wx', mode: 0o600 });
        await this.write(rec.id, rec, true);
      } catch (e) {
        if (web) await unlink(this.webMarkPath(rec.id)).catch(() => undefined);
        await unlink(mark).catch(() => undefined);
        throw e;
      }
      return { created: true, record: rec };
    });
  }

  /** Intake-only marker; the record file is not rewritten, so an owner update cannot be lost. */
  async markNotified(id: string): Promise<void> {
    await touchStoreFile(join(this.dir, `${this.idOnly(id)}.notified`));
  }

  /** Intake-only: the owner alert is deferred (quiet hours); the intake's drain sends it later. */
  async markNotifyPending(id: string): Promise<void> {
    await touchStoreFile(join(this.dir, `${this.idOnly(id)}.notifyq`));
  }

  /** Removes the deferral marker (claim before a send: at most one attempt per record). */
  async clearNotifyPending(id: string): Promise<void> {
    await unlink(join(this.dir, `${this.idOnly(id)}.notifyq`)).catch(() => undefined);
  }

  private idOnly(id: string): string {
    if (!REQUEST_ID_RE.test(id)) throw new StoreError('not_found');
    return id;
  }

  /**
   * Append-only audit line: time, id, action, outcome class, and (BETA-G1, only when given) a
   * fixed actor tag such as `actor=auto`. No personal data. After a torn tail (an earlier full
   * disk or crash) the line starts on a new one. It counts only once fsynced: a throw means "not
   * appended" for the caller. One descriptor (no-follow, non-blocking, read + append) serves the
   * check, the tail read and the write; a symlink, a non-regular file, a foreign owner or a log
   * that cannot be opened for reading is refused before anything is written.
   */
  async audit(id: string, action: string, outcome: string, actor?: 'auto'): Promise<void> {
    const tag = actor ? ` actor=${actor}` : '';
    const line = `${new Date(this.now()).toISOString()} ${this.idOnly(id)} ${action} ${outcome}${tag}\n`;
    const path = join(this.dir, 'audit.log');
    const fh = await open(path, AUDIT_APPEND, 0o600);
    let size: number;
    try {
      size = (await checkOpened(fh, Number.POSITIVE_INFINITY)).size;
      const torn = size > 0 && !(await endsWithNewline(fh, size));
      await fh.writeFile(torn ? `\n${line}` : line, 'utf8');
      await fh.sync();
    } finally {
      await fh.close();
    }
    // A log that was empty may be new: its directory entry must be durable too.
    if (size === 0) await syncDir(this.dir);
  }

  private build(input: SignupInput): SignupRecord {
    const at = new Date(this.now()).toISOString();
    return {
      v: 1,
      id: newRequestId(this.now()),
      status: 'pending',
      createdAt: at,
      updatedAt: at,
      accountAdded: false,
      emailAttemptedAt: null,
      emailAttempts: 0,
      emailSendAfter: null,
      lastError: null,
      notified: false,
      notifyPending: false,
      ...input,
    };
  }

  async create(input: SignupInput): Promise<SignupRecord> {
    const max = this.opts.maxRecords;
    if (max !== undefined && (await this.list()).length >= max) throw new StoreError('full');
    const rec = this.build(input);
    await this.write(rec.id, rec, true);
    return rec;
  }

  async get(id: string): Promise<SignupRecord> {
    let text: string;
    try {
      text = await readStoreFile(this.path(id));
    } catch (e) {
      if (e instanceof StoreError) throw e;
      const code = errCode(e);
      throw new StoreError(code === 'ENOENT' || code === 'ENOTDIR' ? 'not_found' : 'unreadable');
    }
    try {
      const r = JSON.parse(text) as SignupRecord;
      if (r.v !== 1 || r.id !== id || !STATUSES.includes(r.status)) throw new Error('shape');
      r.notified = await stat(join(this.dir, `${id}.notified`)).then(
        () => true,
        () => false,
      );
      r.emailSendAfter = r.emailSendAfter ?? null;
      r.notifyPending = await stat(join(this.dir, `${id}.notifyq`)).then(
        () => true,
        () => false,
      );
      return r;
    } catch {
      throw new StoreError('corrupt');
    }
  }

  /** The record, or null when it is absent or corrupt; an unreadable record throws. */
  private getOrNull(id: string): Promise<SignupRecord | null> {
    return this.get(id).catch((e: unknown) => {
      if (goneOrCorrupt(e)) return null;
      throw e;
    });
  }

  /** Read-modify-write of one record. Callers serialise per id (see SignupService). */
  async update(
    id: string,
    patch: Partial<Omit<SignupRecord, 'v' | 'id' | 'createdAt'>>,
  ): Promise<SignupRecord> {
    const cur = await this.get(id);
    const next: SignupRecord = { ...cur, ...patch, updatedAt: new Date(this.now()).toISOString() };
    await this.write(id, next, false);
    return next;
  }

  /**
   * Record files the last `list()` skipped as unreadable (they exist but could not be read: EACCES,
   * EIO, a link, special, foreign-owned or oversize file). Corrupt and vanished files are not counted.
   */
  listUnreadable = 0;
  /** The unreadable count of each array `list()` returned (purge reads its own call's, race-free). */
  private readonly unreadableOf = new WeakMap<SignupRecord[], number>();

  /** All readable records, oldest first; corrupt files are skipped (and left for the operator). */
  async list(): Promise<SignupRecord[]> {
    const out: SignupRecord[] = [];
    let unreadable = 0;
    for (const f of await readdir(this.dir)) {
      const m = /^([0-9A-HJKMNP-TV-Z]{26})\.json$/.exec(f);
      if (!m) continue;
      try {
        out.push(await this.get(m[1]!));
      } catch (e) {
        // Skipped as before; an unreadable one is only counted.
        if (e instanceof StoreError && e.code === 'unreadable') unreadable++;
      }
    }
    out.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    this.listUnreadable = unreadable;
    this.unreadableOf.set(out, unreadable);
    return out;
  }

  /**
   * K12: the owner deletes one request now (a person asked to be forgotten), whatever its status.
   * Under the per-id lock shared with the approver and the purge, it removes the `<id>.notified`,
   * `<id>.notifyq` and `<id>.web` (web sub-cap) markers, the address marker (`<sha256>.mark`, the de-duplication lock)
   * that points to this id, any `<id>.*.tmp` left by a crash, the record `<id>.json`, and then
   * the admin verify state (`onRemoved`). A request that exists or has an audited delete first
   * gets `<time> <id> delete started` (nothing is removed if that line cannot be written); only
   * when every step succeeded is `<time> <id> delete ok` written (no personal data). A record
   * file that cannot be parsed is deleted too.
   *
   *   deleted          every file and the verify state are gone (audited `delete ok`)
   *   already_deleted  no record, and the LAST audited delete of this id is `ok`: strays (if any)
   *                    removed, no new line (a failed removal is audited `incomplete`)
   *   not_found        no record and no earlier delete (unknown id, or removed by retention);
   *                    with no side file either, never audited
   *   incomplete       a step failed (EPERM, an unreadable address marker, the verify state, an
   *                    audit line that cannot be written...): never `ok`; the log keeps `started`
   *                    (and `incomplete` if it still takes lines), so a retry re-runs the removal
   *                    and answers `deleted`. With the record GONE and an audit log that exists
   *                    but cannot be read, nothing is removed or audited (the history is unseen).
   *                    With the record PRESENT the history is not scanned: it is removed as usual,
   *                    if the log takes the `started` line (see `audit`).
   *
   * An account already added for the request is NOT touched (accounts.ts: disable).
   */
  deleteNow(id: string): Promise<DeleteOutcome> {
    if (!REQUEST_ID_RE.test(id)) return Promise.resolve('not_found');
    return serialById(id, async () => {
      // Only a request that exists or existed is ever audited: an unknown id stays unknown.
      let known = false;
      // Fixed-enum step tag for the server log (never an id, address, hash, file name or text).
      let stage: DeleteStage = 'record';
      try {
        // lstat: a planted symlink is a present (unreadable) record, never followed.
        const existed = await lstat(this.path(id)).then(
          () => true,
          (e: unknown) => {
            if (errCode(e) === 'ENOENT') return false;
            throw e;
          },
        );
        // A record present is known even if the history below cannot be read.
        known = existed;
        // BETA-G1: a present record is deleted whatever the history says, so its history is not
        // scanned; it still needs `delete started` (a log `audit` refuses keeps it) and `deleted`
        // needs `delete ok` below.
        // A gone record answers only from a readable history (an unreadable one throws).
        stage = 'history';
        const last = existed ? undefined : await this.lastDeleteOutcome(id);
        const deletedBefore = !existed && last === 'ok';
        const unfinished = !existed && last === 'incomplete';
        // The request's own files may remain: the last audited outcome does not say they are gone.
        const open = existed || unfinished;
        const earlier = existed || last !== undefined;
        known = earlier || (await readdir(this.dir)).some((f) => f.startsWith(`${id}.`));
        // Derived from the record, as createIfNew names it; unknown when it cannot be read.
        const email: unknown = existed ? (await this.get(id).catch(() => null))?.email : undefined;
        const ownMark = typeof email === 'string' ? this.markPath(email) : undefined;
        if (!known) {
          // Best effort for strays (a marker or verify state naming this id); never audited, but
          // a failure is logged by class only (no id, address, hash or path).
          await this.removeSideFiles(id, ownMark).catch((e: unknown) => {
            this.opts.log?.(`signup: unknown-id cleanup failed (${logClass(e)})`);
          });
          await this.opts.onRemoved?.(id).catch((e: unknown) => {
            this.opts.log?.(`signup: unknown-id verify cleanup failed (${logClass(e)})`);
          });
          return 'not_found';
        }
        // BETA-G1: an audited request is marked `started` BEFORE anything is removed, so a later
        // failure (also of the final `ok` line) leaves an open delete that a retry finishes; it
        // never reads as "no such request". If this line cannot be written, nothing is removed.
        if (earlier && !deletedBefore) {
          stage = 'audit';
          await this.audit(id, 'delete', 'started');
        }
        // Delete still open and the address unknown: a non-file marker may be its own.
        stage = 'side';
        await this.removeSideFiles(id, ownMark, open && ownMark === undefined);
        stage = 'web';
        await this.unlinkGone(`${id}.web`);
        stage = 'record';
        if (existed) await this.unlinkGone(`${id}.json`);
        // Idempotent; also on a retry whose record is already gone.
        stage = 'verify';
        await this.opts.onRemoved?.(id);
        // Already closed with `ok`: strays cleaned, no new line (a failure above reopens it).
        if (deletedBefore) return 'already_deleted';
        // Only leftovers of a record removed by retention: cleaned, still no such request.
        if (!earlier) return 'not_found';
        // `unfinished`: an earlier attempt removed the record but not the rest.
        stage = 'audit';
        await this.audit(id, 'delete', 'ok');
        return 'deleted';
      } catch (e) {
        this.opts.log?.(`signup: delete incomplete stage=${stage} (${logClass(e)})`);
        if (known) await this.audit(id, 'delete', 'incomplete').catch(() => undefined);
        return 'incomplete';
      }
    });
  }

  /** Unlink one file of the store dir; only ENOENT counts as already gone. */
  private async unlinkGone(name: string): Promise<void> {
    try {
      await unlink(join(this.dir, name));
    } catch (e) {
      if (errCode(e) !== 'ENOENT') throw e;
    }
  }

  /**
   * Every file of `id` but the record and `.web` (the caller holds the per-id lock): `.notified`,
   * `.notifyq`, `.rq`, every `.vq-*`, `<id>.*.tmp`, and the address marker this id holds. The
   * caller removes `.web` after this, just before the record (the unverified purge selects on it).
   * Throws on any failure (the caller keeps the record and retries). A directory under a
   * `.vq-*`, `.rq` or `.tmp` name is nothing we wrote: left alone. A `.mark` entry that is not a
   * regular file is skipped, except `ownMark` (throws `mark_not_file`: the delete or purge stays
   * unfinished and keeps the record). An unreadable regular marker is a failure when it may be this
   * request's: it is `ownMark`, or `ownMark` is unknown (record gone or unreadable).
   * `unknownOwn`: the delete is still open but `ownMark` is unknown; then ANY non-file
   * `.mark` entry may be its own and also throws `mark_not_file` (never followed or removed).
   */
  private async removeSideFiles(
    id: string,
    ownMark: string | undefined,
    unknownOwn = false,
  ): Promise<void> {
    await this.unlinkGone(`${id}.notified`);
    await this.unlinkGone(`${id}.notifyq`);
    let skipped = false;
    for (const f of await readdir(this.dir)) {
      if (f.startsWith(`${id}.vq-`) || f === `${id}.rq`) await this.unlinkFile(f);
      else if (f.startsWith(`${id}.`) && f.endsWith('.tmp')) await this.unlinkFile(f);
      else if (MARK_RE.test(f)) {
        const path = join(this.dir, f);
        // This request's own marker that is not a regular file (directory, symlink, FIFO): it
        // still wedges the address, so the delete is not finished. Never followed, opened or
        // removed here (no recursive removal); a non-file foreign marker stays skipped.
        if ((path === ownMark || unknownOwn) && (await notRegularFile(path)))
          throw new Error('mark_not_file');
        let holder: string | null;
        try {
          holder = await readMark(path);
        } catch (e) {
          if (ownMark === undefined || path === ownMark) throw e;
          skipped = true;
          continue;
        }
        if (holder === id) await this.unlinkGone(f);
      }
    }
    if (skipped) this.opts.log?.('signup: foreign marker skipped (unreadable)');
  }

  /** `unlinkGone`, tolerating an entry that is confirmed to be a directory. */
  private async unlinkFile(name: string): Promise<void> {
    try {
      await this.unlinkGone(name);
    } catch (e) {
      const code = errCode(e);
      if (code !== 'EISDIR' && code !== 'EPERM') throw e;
      if (!(await lstat(join(this.dir, name))).isDirectory()) throw e;
    }
  }

  /**
   * S4a unverified purge: under the per-id lock, re-reads the record; only a web record (origin
   * `web` AND its `<id>.web` marker) for which `judge` still says yes is removed: side files,
   * then `beforeRecord` (the admin verify state), then the `.web` marker, then LAST the record, so
   * a failure part-way is finished by the next run. Returns whether removed.
   */
  purgeIf(
    id: string,
    judge: (r: SignupRecord) => Promise<boolean>,
    beforeRecord: () => Promise<void>,
  ): Promise<boolean> {
    if (!REQUEST_ID_RE.test(id)) return Promise.resolve(false);
    return serialById(id, async () => {
      // Absent, corrupt or unreadable: nothing is removed here.
      const cur = await this.get(id).catch(() => null);
      if (!cur || cur.origin !== 'web') return false;
      const web = await stat(join(this.dir, `${id}.web`)).then(
        (s) => (s.isFile() ? 'file' : 'other'),
        (e: NodeJS.ErrnoException) => (e.code === 'ENOENT' ? 'gone' : 'other'),
      );
      // BETA-G1 fix 5: a crash between the `.web` unlink and the record unlink leaves the record
      // without its marker. Such a record is finished only while it still looks unconfirmed and
      // untouched: `pending`, no `verifiedAt` mirror, no account; `judge` re-checks the admin
      // state as for any candidate. Anything but ENOENT on the marker keeps the record.
      const orphan =
        web === 'gone' &&
        cur.status === 'pending' &&
        !cur.verifiedAt &&
        !cur.accountAdded &&
        !cur.autoApprovedAt;
      if ((web !== 'file' && !orphan) || !(await judge(cur))) return false;
      await this.removeSideFiles(
        id,
        typeof cur.email === 'string' ? this.markPath(cur.email) : undefined,
      );
      await beforeRecord();
      await unlink(join(this.dir, `${id}.web`)).catch((e: NodeJS.ErrnoException) => {
        if (!orphan || e.code !== 'ENOENT') throw e;
      });
      await unlink(this.path(id));
      return true;
    });
  }

  /** Purge only: the record is gone; a failure is counted (`purgeIncomplete`), never silent. */
  private async removed(id: string): Promise<void> {
    await this.opts.onRemoved?.(id).catch(() => {
      this.purgeIncomplete++;
    });
  }

  /**
   * The outcome (`ok`, or `incomplete` for `incomplete` and `started`; any other word is
   * ignored) of the last audit line of exactly the shape
   * `<time> <id> delete <outcome>[ actor=auto]` and at most `AUDIT_LINE_MAX` bytes, if any. Only a missing log (ENOENT) is an empty
   * history; any other error throws, so a delete never answers from a history it cannot see:
   * a symlink (ELOOP), FIFO or other non-regular file, a foreign owner, EACCES, EIO.
   *
   * BETA-G1 precondition 5: one descriptor (no-follow, non-blocking, fstat regular + own uid),
   * read backwards in 64 KiB chunks from the fstat size, partial lines carried over up to the line
   * cap (memory: one chunk plus the cap); the first matching line from the end decides. A last line without its newline (torn write, never
   * fsynced) is ignored. At most `AUDIT_SCAN_MAX_BYTES` are read: reaching that cap without a
   * match throws (fail closed: the caller answers `incomplete`), never "no history".
   */
  private async lastDeleteOutcome(id: string): Promise<'ok' | 'incomplete' | undefined> {
    let fh: FileHandle;
    try {
      fh = await open(join(this.dir, 'audit.log'), MARK_READ);
    } catch (e) {
      if (errCode(e) === 'ENOENT') return undefined;
      throw e;
    }
    try {
      // A directory: let the kernel name it (a read gives EISDIR, logged as that class).
      if ((await fh.stat()).isDirectory()) await fh.read(Buffer.alloc(1), 0, 1, 0);
      const { size } = await checkOpened(fh, Number.POSITIVE_INFINITY);
      const cap = this.opts.auditScanMaxBytes ?? AUDIT_SCAN_MAX_BYTES;
      const floor = Math.max(0, size - cap);
      const decide = (l: string): 'ok' | 'incomplete' | undefined => {
        const w = l.split(' ');
        if (w.length !== 4 && !(w.length === 5 && AUDIT_ACTOR_TAGS.includes(w[4]!)))
          return undefined;
        if (!AUDIT_TIME_RE.test(w[0]!) || w[1] !== id || w[2] !== 'delete') return undefined;
        // `started` without a later `ok` is an open delete, the same as `incomplete`.
        if (w[3] === 'ok') return 'ok';
        if (w[3] === 'incomplete' || w[3] === 'started') return 'incomplete';
        return undefined;
      };
      // Bytes after the last newline seen so far (the start of a line that continues later).
      let carry = Buffer.alloc(0);
      // That line is already longer than the cap: its bytes are dropped up to its start.
      let overlong = false;
      // The bytes after the file's last newline are a torn line: dropped once it is found.
      let tornDropped = false;
      let pos = size;
      while (pos > floor) {
        const start = Math.max(floor, pos - AUDIT_SCAN_CHUNK);
        const buf = Buffer.alloc(pos - start);
        let got = 0;
        while (got < buf.length) {
          const { bytesRead } = await fh.read(buf, got, buf.length - got, start + got);
          if (bytesRead === 0) throw new Error('audit_short_read');
          got += bytesRead;
        }
        pos = start;
        const data = carry.length > 0 ? Buffer.concat([buf, carry]) : buf;
        let end = data.length;
        while (end > 0) {
          const nl = data.lastIndexOf(0x0a, end - 1);
          if (nl < 0) break;
          if (!tornDropped) tornDropped = true;
          else if (!overlong && end - nl - 1 <= AUDIT_LINE_MAX) {
            const r = decide(data.subarray(nl + 1, end).toString('utf8'));
            if (r) return r;
          }
          overlong = false;
          end = nl;
        }
        overlong ||= end > AUDIT_LINE_MAX;
        // A copy, so the chunk itself is not retained.
        carry = Buffer.from(data.subarray(0, overlong ? 0 : end));
      }
      // The first line of the file (complete only if the scan reached the start).
      if (floor > 0) throw new Error('audit_scan_cap');
      // (Empty when it was over-long.)
      if (tornDropped && carry.length > 0) return decide(carry.toString('utf8'));
      return undefined;
    } finally {
      await fh.close();
    }
  }

  /**
   * Deletes records past their retention (see `Retention`, counted from `createdAt`); returns the
   * ids removed. `horizonMs` is the time until the next purge run: a record whose deadline falls
   * before that run is deleted now, so "within N days" holds although the purge is periodic.
   * Each candidate is re-read and re-judged under the per-id lock shared with the approver
   * (locks.ts), so a record approved, rejected or resent meanwhile is judged by its new status.
   * A record whose creation time cannot be read is deleted (it can never be shown to meet a limit).
   */
  /** Unparseable record files removed by the last purge run. */
  corruptPurged = 0;
  /**
   * Requests of the last purge run whose removal failed (the record could not be unlinked: kept,
   * with its verify state, for the next run; or its verify state could not be removed). The
   * caller logs the count; the next run retries.
   */
  purgeIncomplete = 0;
  /**
   * G1: record files of the last purge run that exist but could not be read (never judged, kept).
   * Counted in its listing and at the locked re-read of a candidate; not again in the corrupt scan.
   */
  purgeUnreadable = 0;
  /**
   * G1: address markers of the last purge run kept because they exist but could not be examined
   * or read (EACCES, EIO, foreign-owned, oversize...): never treated as holding nothing.
   */
  purgeMarksKept = 0;
  /**
   * G1: side-file unlinks of the last purge run that failed with anything but ENOENT (the file
   * stays for the next run; the record removal, its order and the removed ids are unchanged).
   */
  purgeUnlinkFailed = 0;

  async purge(retention: Retention = DEFAULT_RETENTION, horizonMs = 0): Promise<string[]> {
    this.purgeUnreadable = 0;
    this.purgeMarksKept = 0;
    this.purgeUnlinkFailed = 0;
    const unlinkClasses = new Set<string>();
    try {
      return await this.purgeRun(retention, horizonMs, unlinkClasses);
    } finally {
      // Once per run, counts and fixed class codes only (no id, address, hash, name or path).
      if (this.purgeUnreadable || this.purgeMarksKept)
        this.opts.log?.(
          `signup: purge kept unreadable records=${this.purgeUnreadable} marks=${this.purgeMarksKept}`,
        );
      if (this.purgeUnlinkFailed)
        this.opts.log?.(
          `signup: purge unlink failed ${this.purgeUnlinkFailed} (${[...unlinkClasses].sort().join(',')})`,
        );
    }
  }

  /** A purge side-file unlink: ENOENT is "already gone"; any other failure is counted, never thrown. */
  private async purgeUnlink(name: string, classes: Set<string>): Promise<void> {
    try {
      await unlink(join(this.dir, name));
    } catch (e) {
      if (errCode(e) === 'ENOENT') return;
      this.purgeUnlinkFailed++;
      classes.add(logClass(e));
    }
  }

  private async purgeRun(
    retention: Retention,
    horizonMs: number,
    unlinkClasses: Set<string>,
  ): Promise<string[]> {
    const side = (name: string) => this.purgeUnlink(name, unlinkClasses);
    const t = this.now();
    const expired = (r: SignupRecord): boolean => {
      const limit =
        r.status === 'pending' || r.status === 'rejected'
          ? Math.min(retention.notApprovedMs, retention.maxMs)
          : retention.maxMs;
      const created = Date.parse(r.createdAt);
      if (!Number.isFinite(created)) return true;
      return t + horizonMs - created >= limit;
    };
    const removed: string[] = [];
    this.purgeIncomplete = 0;
    /** The record first, strictly: a failure keeps everything else for the next run. */
    const dropRecord = async (id: string): Promise<boolean> => {
      try {
        await this.unlinkGone(`${id}.json`);
        return true;
      } catch {
        this.purgeIncomplete++;
        return false;
      }
    };
    const listed = await this.list();
    this.purgeUnreadable += this.unreadableOf.get(listed) ?? 0;
    for (const candidate of listed) {
      if (!expired(candidate)) continue;
      const id = candidate.id;
      const gone = await serialById(id, async () => {
        const cur = await this.get(id).catch((e: unknown) => {
          // Readable when listed, unreadable now: kept as before, and counted.
          if (e instanceof StoreError && e.code === 'unreadable') this.purgeUnreadable++;
          return null;
        });
        if (!cur || !expired(cur)) return false;
        if (!(await dropRecord(id))) return false;
        await side(`${id}.notified`);
        await side(`${id}.notifyq`);
        await side(`${id}.web`);
        await side(`${id}.rq`);
        await this.removed(id);
        return true;
      });
      if (gone) removed.push(id);
    }
    // Unparseable `<ULID>.json` files can never be shown to meet a limit and list() skips them:
    // remove those older than the not-approved retention (by file time).
    this.corruptPurged = 0;
    const notApproved = Math.min(retention.notApprovedMs, retention.maxMs);
    for (const f of await readdir(this.dir)) {
      const m = /^([0-9A-HJKMNP-TV-Z]{26})\.json$/.exec(f);
      if (!m) continue;
      const id = m[1]!;
      const gone = await serialById(id, async () => {
        const ok = await this.get(id).then(
          () => true,
          (e: unknown) => !(e instanceof StoreError && e.code === 'corrupt'),
        );
        if (ok) return false;
        const s = await stat(this.path(id)).catch(() => null);
        if (!s || t + horizonMs - s.mtimeMs < notApproved) return false;
        if (!(await dropRecord(id))) return false;
        await side(`${id}.notified`);
        await side(`${id}.notifyq`);
        await side(`${id}.web`);
        await side(`${id}.rq`);
        await this.removed(id);
        return true;
      });
      if (gone) this.corruptPurged++;
    }
    // Address markers whose record is gone, and orphaned temp files from a crash.
    for (const f of await readdir(this.dir)) {
      if (f.endsWith('.mark')) {
        // G1: only ENOENT / ENOTDIR mean "gone"; any other failure to examine or read the marker
        // (EACCES, EIO, foreign-owned, oversize...) keeps it and is counted, never read as empty.
        const gone = (e: unknown): boolean => {
          const code = errCode(e);
          if (code === 'ENOENT' || code === 'ENOTDIR') return true;
          this.purgeMarksKept++;
          return false;
        };
        let s: Stats;
        try {
          s = await lstat(join(this.dir, f));
        } catch (e) {
          gone(e);
          continue;
        }
        // Not a regular file: not a marker of ours; neither followed nor removed.
        if (!s.isFile()) continue;
        let id: string;
        try {
          // null: vanished or swapped for a non-file since the lstat (holds no id, as before).
          id = (await readMark(join(this.dir, f))) ?? '';
        } catch (e) {
          if (!gone(e)) continue;
          id = '';
        }
        const live =
          REQUEST_ID_RE.test(id) &&
          // Unreadable (not absent) keeps its marker.
          (await this.get(id).then(
            () => true,
            (e: unknown) => !goneOrCorrupt(e),
          ));
        if (!live && t - s.mtimeMs > 3600_000) await side(f);
        continue;
      }
      // Confirm markers whose record is gone (G1-AUTO-VERIFY): nothing can consume them any more.
      const vq = VERIFY_MARKER_RE.exec(f) ?? RESEND_MARKER_RE.exec(f);
      if (vq) {
        if (
          !(await stat(this.path(vq[1]!)).then(
            () => true,
            (e: unknown) => errCode(e) !== 'ENOENT',
          ))
        )
          await side(f);
        continue;
      }
      // Owner-alert markers whose record is gone. By name and lstat only: never followed or read.
      const nm = NOTIFY_MARKER_RE.exec(f);
      if (nm) {
        const id = nm[1]!;
        try {
          const gone = await stat(this.path(id)).then(
            () => false,
            (e: unknown) => errCode(e) === 'ENOENT',
          );
          if (!gone) continue;
          const s = await lstat(join(this.dir, f));
          if (s.isFile() && t - s.mtimeMs > 3600_000) await this.unlinkGone(f);
        } catch (e) {
          if (errCode(e) !== 'ENOENT')
            this.opts.log?.(`signup: orphan marker kept id=${id} (${logClass(e)})`);
        }
        continue;
      }
      // Web markers whose record is gone (a crash between marker and record); not counted anyway.
      const wm = /^([0-9A-HJKMNP-TV-Z]{26})\.web$/.exec(f);
      if (wm) {
        const gone = await stat(this.path(wm[1]!)).then(
          () => false,
          (e: unknown) => errCode(e) === 'ENOENT',
        );
        const s = await stat(join(this.dir, f)).catch(() => null);
        if (gone && s && t - s.mtimeMs > 3600_000) await side(f);
        continue;
      }
      if (!f.endsWith('.tmp')) continue;
      const s = await stat(join(this.dir, f)).catch(() => null);
      if (s && t - s.mtimeMs > 3600_000) await side(f);
    }
    return removed;
  }
}
