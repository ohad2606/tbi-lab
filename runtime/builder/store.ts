/**
 * Content-addressed, write-once artifact store shared with the R2 Session Host (Sprint 7): the
 * BLOB layer only (Sprint 8, D-S8-2). Who may use an artifact and which source built it are
 * grants (grants.ts), never kept here.
 *
 *   <dir>/<sha256>.bin    the artifact bytes (0444), exactly what R2 resolves, re-hashes and
 *                         copies into a private session directory before starting QEMU
 *   <dir>/<sha256>.json   the service's manifest (origin, size, creation time) — never read by R2
 *
 * The service always computes the sha256 itself; a client-supplied hash is never trusted.
 * Publishing writes a temporary file and renames it into place, so R2 never sees a partial file,
 * and an existing `<sha>.bin` is never rewritten. Files without a manifest (the R1-provisioned
 * reference images) are not managed here, are never evicted, and are usable by everyone for an
 * ESP32 Run (Session Host). PLAN-UNO Phase 3 (ops C0): the manifest records, server-side at
 * publish, the build profile that produced the artifact; `profileOf` answers only from such a
 * manifest, so a file without one (a reference image, a prebuilt upload, a manifest from before)
 * is never treated as any profile's artifact by a delivery path.
 *
 * Eviction (LRU over managed artifacts, above the byte cap) skips pinned artifacts (`isPinned`:
 * current curated builds; they still count toward the cap), artifacts whose pin check failed
 * (unknown is kept: an eviction cannot be undone) and any artifact under a lease:
 * a lease is taken just before a runtime session is created, which covers the interval until the
 * Session Host has made its private copy (D-S7-8). `onEvicted` lets the owner of the grants drop
 * them with the blob.
 *
 * Migration from Sprint 7: manifests may still carry `builds` records (one per source key). They
 * are ignored — build records now belong to their principal — so users simply build again; the
 * blobs stay until LRU removes them.
 */
import { createHash, randomBytes } from 'node:crypto';
import { readdirSync, statSync } from 'node:fs';
import { chmod, readFile, rename, rm, stat, writeFile, copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readSandboxFile } from '../harness/sandboxFile.js';
import type { ArtifactInfo } from './protocol.js';

export interface Manifest {
  sha256: string;
  bytes: number;
  origin: ArtifactInfo['origin'];
  createdAt: string;
  /** PLAN-UNO Phase 3 (C0): the profile id of the build that produced it (builds only). */
  profile?: string;
}

export interface StoreOptions {
  dir: string;
  /** Upper bound for managed artifacts (bytes); LRU above it. */
  capBytes: number;
  /** Minimum time an artifact stays after its last use or lease request. */
  graceMs: number;
  now?: () => number;
  /** Called for every evicted artifact (the grants on it are dropped). */
  onEvicted?: (sha256: string) => void;
  /**
   * Capacity A4: never evicted by LRU while true (still counted toward the cap). If it throws,
   * the artifact is kept for this round.
   */
  isPinned?: (sha256: string) => boolean;
  /** Operator log, one line (default stderr). */
  warn?: (line: string) => void;
}

const SHA = /^[0-9a-f]{64}$/;
/** A build profile id (the protocol's profile syntax). */
const PROFILE_ID = /^[a-z0-9][a-z0-9.-]{0,63}$/;

export class ArtifactStore {
  private readonly manifests = new Map<string, Manifest>();
  private readonly lastUsed = new Map<string, number>();
  private readonly leases = new Map<string, number>();
  private readonly now: () => number;
  /** Reference images present at start without a manifest: never managed, never evicted. */
  private readonly provisioned = new Set<string>();

  private pinsOverCapLogged = false;
  private pinCheckFailureLogged = false;
  private evictCallbackFailureLogged = false;

  constructor(private readonly opts: StoreOptions) {
    this.now = opts.now ?? Date.now;
    const names = new Set(readdirSync(opts.dir));
    for (const name of names) {
      const sha = /^([0-9a-f]{64})\.bin$/.exec(name)?.[1];
      if (sha && !names.has(`${sha}.json`)) this.provisioned.add(sha);
    }
  }

  /** Rebuild the in-memory index from the manifests on disk (service start). */
  async load(): Promise<void> {
    for (const name of readdirSync(this.opts.dir)) {
      const m = /^([0-9a-f]{64})\.json$/.exec(name);
      if (!m) continue;
      try {
        const raw = JSON.parse(await readFile(join(this.opts.dir, name), 'utf8')) as Manifest;
        if (raw.sha256 !== m[1] || !this.exists(raw.sha256)) continue;
        // Any Sprint 7 `builds`/`key`/`result` fields are deliberately not read (see above).
        this.manifests.set(raw.sha256, {
          sha256: raw.sha256,
          bytes: raw.bytes,
          origin: raw.origin,
          createdAt: raw.createdAt,
          ...(typeof raw.profile === 'string' && PROFILE_ID.test(raw.profile)
            ? { profile: raw.profile }
            : {}),
        });
        this.lastUsed.set(raw.sha256, statSync(this.binPath(raw.sha256)).mtimeMs);
      } catch {
        // unreadable manifest: the artifact stays but is not indexed
      }
    }
  }

  binPath(sha: string): string {
    if (!SHA.test(sha)) throw new Error('bad sha');
    return join(this.opts.dir, `${sha}.bin`);
  }

  exists(sha: string): boolean {
    try {
      return statSync(this.binPath(sha)).isFile();
    } catch {
      return false;
    }
  }

  /** A provisioned reference image (R1): global by nature, never evicted. */
  isReference(sha: string): boolean {
    return this.provisioned.has(sha) && !this.manifests.has(sha) && this.exists(sha);
  }

  manifest(sha: string): Manifest | undefined {
    return this.manifests.get(sha);
  }

  /**
   * PLAN-UNO Phase 3 (ops C0): the build profile recorded at publish, or undefined (not found)
   * for anything else: a missing file, a reference image or any other file without a manifest,
   * a manifest without a profile, or a malformed sha. What a delivery route may ever serve.
   */
  profileOf(sha: string): string | undefined {
    if (!SHA.test(sha)) return undefined;
    const m = this.manifests.get(sha);
    return m?.profile && this.exists(sha) ? m.profile : undefined;
  }

  /**
   * PLAN-UNO Phase 3 s5 (ops C17): the bytes of a managed artifact read again for a download,
   * or null. Every read: no-follow open of a regular file of at most `maxBytes`, the size its
   * manifest recorded, and a sha256 equal to its name (a truncated, tampered or swapped file is
   * null, never partial bytes).
   */
  async readVerified(sha: string, maxBytes: number): Promise<Buffer | null> {
    if (!SHA.test(sha)) return null;
    const m = this.manifests.get(sha);
    if (!m) return null;
    let bytes: Buffer;
    try {
      bytes = await readSandboxFile(this.opts.dir, `${sha}.bin`, { maxBytes });
    } catch {
      return null;
    }
    if (bytes.length !== m.bytes) return null;
    return createHash('sha256').update(bytes).digest('hex') === sha ? bytes : null;
  }

  /**
   * Publish bytes. The identity is computed here, never taken from a client. `profile` (builds):
   * recorded in a NEW manifest only; an existing manifest is never rewritten.
   */
  async publish(
    bytes: Buffer,
    origin: ArtifactInfo['origin'],
    profile?: string,
  ): Promise<ArtifactInfo> {
    if (profile !== undefined && !PROFILE_ID.test(profile)) throw new Error('bad profile id');
    const sha = createHash('sha256').update(bytes).digest('hex');
    const bin = this.binPath(sha);
    if (!this.exists(sha)) {
      const tmp = join(this.opts.dir, `.tmp-${randomBytes(8).toString('hex')}`);
      await writeFile(tmp, bytes, { mode: 0o444 });
      await rename(tmp, bin);
    }
    const existing = this.manifests.get(sha);
    // Unmanaged reference images (no manifest) stay unmanaged: never write a manifest for them.
    if (!existing && !this.isReference(sha)) {
      const manifest: Manifest = {
        sha256: sha,
        bytes: bytes.length,
        origin,
        createdAt: new Date(this.now()).toISOString(),
        ...(profile ? { profile } : {}),
      };
      const tmp = join(this.opts.dir, `.tmp-${randomBytes(8).toString('hex')}`);
      await writeFile(tmp, JSON.stringify(manifest), { mode: 0o444 });
      await rename(tmp, join(this.opts.dir, `${sha}.json`));
      this.manifests.set(sha, manifest);
    }
    this.touch(sha);
    await this.evict();
    return { sha256: sha, bytes: bytes.length, origin: existing?.origin ?? origin };
  }

  /** Whether a lease currently protects the artifact. */
  isLeased(sha: string): boolean {
    return (this.leases.get(sha) ?? 0) > this.now();
  }

  /**
   * Remove one managed artifact now (quota or retention: its last grant is gone). Never a leased
   * or reference image; returns whether it was removed.
   */
  async remove(sha: string): Promise<boolean> {
    if (!this.manifests.has(sha) || this.isLeased(sha)) return false;
    await rm(join(this.opts.dir, `${sha}.json`), { force: true });
    await rm(this.binPath(sha), { force: true });
    this.forget(sha);
    return true;
  }

  /** Mark an artifact as used now (a cache hit or lookup on it). */
  used(sha: string): void {
    if (this.manifests.has(sha)) this.touch(sha);
  }

  /** Pin an artifact for `ms` (from now): it cannot be evicted before the lease ends. */
  lease(sha: string, ms: number): number | null {
    if (!this.exists(sha)) return null;
    const until = this.now() + ms;
    this.leases.set(sha, Math.max(this.leases.get(sha) ?? 0, until));
    this.touch(sha);
    return until;
  }

  /** Bytes held by managed artifacts. */
  managedBytes(): number {
    let total = 0;
    for (const m of this.manifests.values()) total += m.bytes;
    return total;
  }

  private touch(sha: string) {
    this.lastUsed.set(sha, this.now());
  }

  private forget(sha: string) {
    this.manifests.delete(sha);
    this.lastUsed.delete(sha);
    this.leases.delete(sha);
  }

  /** Once per process: the pinned images alone no longer fit the cap. */
  private warnPinsOverCap(pinned: Manifest[]) {
    const pinnedBytes = pinned.reduce((n, m) => n + m.bytes, 0);
    const { capBytes } = this.opts;
    if (this.pinsOverCapLogged || pinnedBytes <= capBytes) return;
    this.pinsOverCapLogged = true;
    this.warn({ event: 'artifact_pins_over_cap', pinnedBytes, capBytes });
  }

  private warn(event: object) {
    const warn = this.opts.warn ?? ((l: string) => void process.stderr.write(`${l}\n`));
    warn(JSON.stringify(event));
  }

  /** `unknown`: the check failed (cause logged once per process); never fails a publish. */
  private pinState(sha: string): 'pinned' | 'free' | 'unknown' {
    try {
      return this.opts.isPinned?.(sha) ? 'pinned' : 'free';
    } catch (e) {
      if (!this.pinCheckFailureLogged) {
        this.pinCheckFailureLogged = true;
        this.warn({ event: 'artifact_pin_check_failed', ...errorCause(e) });
      }
      return 'unknown';
    }
  }

  /**
   * The blob is already gone: a failing callback (cause logged once per process) never fails the
   * publish. A grant it left behind is dropped when it is next looked up or leased.
   */
  private evicted(sha: string): void {
    try {
      this.opts.onEvicted?.(sha);
    } catch (e) {
      if (!this.evictCallbackFailureLogged) {
        this.evictCallbackFailureLogged = true;
        this.warn({ event: 'artifact_evict_callback_failed', ...errorCause(e) });
      }
    }
  }

  /**
   * LRU over managed artifacts; never pinned (or unknown), never leased, never inside the grace
   * period. When what is protected exceeds the cap the store stays over it (publishing still
   * succeeds; the host's free-disk floor is what refuses new work).
   */
  async evict(): Promise<string[]> {
    const removed: string[] = [];
    const now = this.now();
    let total = this.managedBytes();
    if (total <= this.opts.capBytes) return removed;
    const states = [...this.manifests.values()].map((m) => ({ m, pin: this.pinState(m.sha256) }));
    this.warnPinsOverCap(states.filter((s) => s.pin === 'pinned').map((s) => s.m));
    const candidates = states
      .filter((s) => s.pin === 'free')
      .map((s) => s.m)
      .filter((m) => (this.leases.get(m.sha256) ?? 0) <= now)
      .filter((m) => now - (this.lastUsed.get(m.sha256) ?? 0) >= this.opts.graceMs)
      .sort((a, b) => (this.lastUsed.get(a.sha256) ?? 0) - (this.lastUsed.get(b.sha256) ?? 0));
    for (const m of candidates) {
      if (total <= this.opts.capBytes) break;
      await rm(join(this.opts.dir, `${m.sha256}.json`), { force: true });
      await rm(this.binPath(m.sha256), { force: true });
      this.forget(m.sha256);
      this.evicted(m.sha256);
      total -= m.bytes;
      removed.push(m.sha256);
    }
    return removed;
  }
}

/**
 * What failed, for the operator log: identifiers only. Never the message, which can quote stored
 * data (a record's parse error quotes the record).
 */
function errorCause(e: unknown): { error?: string; code?: string; errcode?: number } {
  const { name, code, errcode } = (e ?? {}) as Record<string, unknown>;
  const id = (v: unknown) => typeof v === 'string' && /^[A-Za-z0-9_]{1,64}$/.test(v);
  return {
    ...(id(name) ? { error: name as string } : {}),
    ...(id(code) ? { code: code as string } : {}),
    ...(Number.isInteger(errcode) ? { errcode: errcode as number } : {}),
  };
}

/** Copy the R1 reference images into a store directory (provisioning helper). */
export async function seedReference(from: string, to: string, shas: string[]): Promise<void> {
  for (const sha of shas) {
    const target = join(to, `${sha}.bin`);
    try {
      await stat(target);
    } catch {
      await copyFile(join(from, `${sha}.bin`), target);
      await chmod(target, 0o444);
    }
  }
}
