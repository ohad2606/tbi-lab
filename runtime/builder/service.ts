/**
 * Build service core (Sprint 7): one compilation at a time, a short queue, a hard timeout, a
 * temporary-storage watchdog, guaranteed cleanup, a cache by source key, and short-lived build
 * records. Providers do the toolchain work; this module owns every limit (D-S7-8).
 *
 * Sprint 8 (D-S8-2/3/4): every call names its principal. Cache hits, lookups, build status and
 * leases see only the caller's own grants plus the shared system records (curated sources, R1
 * reference images); an identical private source of another user is compiled again (the bytes
 * are still stored once). A lease issues a run ticket for the Session Host.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdtemp, opendir, readdir, rm, lstat } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { logSandboxRejection, readSandboxFile, SandboxFileError } from '../harness/sandboxFile.js';
import { checkRequestFiles, requestKey, requestLibraries } from './libraries.js';
import {
  RequestError,
  type BuildRequest,
  type BuildResult,
  type BuildState,
  type BuildStatus,
} from './protocol.js';
import { PREWARM_ATTEMPTS } from './prewarm.js';
import { liveSandboxDirs } from './runner.js';
import { ESP32_ARDUINO_PROFILE, profileById, UNO_AVR_PROFILE } from '@tbi-lab/domain';
import type { Principal } from '../identity/principal.js';
import { isAuthorized, type AccessView, type EmailTag } from '../identity/access.js';
import { signTicket, type TicketFeatures } from '../identity/ticket.js';
import { GLOBAL, type Grants, type Owner, type StoredBuild } from './grants.js';
import { FEATURES_ANALYZER } from './features.js';
import type { BuildProvider, ProviderOutput } from './provider.js';
import type { ArtifactStore } from './store.js';
import type { Policy } from '../policy/policy.js';
import type { RateLimiter } from '../policy/rate.js';
import { Refusal, admissionEvent } from '../policy/refusal.js';
import { checkResources, type ResourceProbe } from '../policy/resources.js';

/** Ownership, authorization and policy (Sprint 8). */
export interface ServiceAccess {
  grants: Grants;
  /** Key shared with the Session Host for run tickets. */
  ticketKey: Buffer;
  /** Source keys of the curated system sources: their builds are shared (`global`). */
  systemKeys: ReadonlySet<string>;
  /** Plans, quotas and global limits (Phase 4). */
  policy: Policy;
  /** Persistent per-principal rate windows (submissions, failures, uploads). */
  rates: RateLimiter;
  /** Host resources (disk, memory); tests substitute. */
  probe?: ResourceProbe;
  /**
   * Live runtime sessions on this host right now (the Session Host's health). New builds do not
   * START while sessions use the CPUs (policy). `null` = unknown (health stale or unreachable):
   * fail closed — no new build starts until a fresh reading shows free CPUs. Absent = no runtime
   * on this host (development, unit tests): builds are never deferred.
   */
  liveSessions?: () => number | null;
}

/** The service itself, as the submitter of its prewarm builds (never a signed-in user). */
export const PREWARM = 'p_service-prewarm' as Principal;

export interface ServiceLimits {
  /** Builds waiting behind the active one (D-S7-8: 3). */
  maxQueued: number;
  /** Hard compilation timeout (D-S7-8: 240 s). */
  timeoutMs: number;
  /** Temporary storage per build (D-S7-8: 512 MiB). */
  maxTempBytes: number;
  /** Watchdog period for the temporary-storage check. */
  watchdogMs: number;
  /** Finished build records are kept this long (status polling, lookup). */
  recordTtlMs: number;
  maxRecords: number;
}

export const DEFAULT_LIMITS: ServiceLimits = {
  maxQueued: 3,
  timeoutMs: 240_000,
  maxTempBytes: 512 * 1024 * 1024,
  watchdogMs: 2_000,
  recordTtlMs: 24 * 60 * 60 * 1000,
  maxRecords: 500,
};

interface BuildRecord {
  id: string;
  token: string;
  key: string;
  /** Who the build belongs to: the submitter, or `global` for a curated system source. */
  owner: Owner;
  /** Who asked for it: their quota and limits apply (also for a shared system source). */
  submitter: Principal;
  /** Sprint 23B: the email tag of the submitter's gate identity (revocation matches on it). */
  emailTag: string | null;
  /** Sprint 23B: stops the compile of a running build (revocation). */
  cancel?: () => void;
  revoked?: boolean;
  request: BuildRequest;
  provider: BuildProvider;
  state: BuildState;
  result?: BuildResult;
  submittedAt: number;
  finishedAt?: number;
}

export class BuildService {
  private readonly providers = new Map<string, BuildProvider>();
  private readonly records = new Map<string, BuildRecord>();
  private readonly queue: BuildRecord[] = [];
  /** Builds compiling now (at most the policy's `maxActiveBuilds`). */
  private readonly active = new Set<BuildRecord>();
  private readonly idle = new Set<() => void>();
  /**
   * Capacity A4: failed prewarm builds per curated source key since its last successful build, by
   * anyone (this process), and the passes still to skip before the next attempt.
   */
  private readonly prewarmFailures = new Map<string, { count: number; skip: number }>();
  /** Capacity A4: rebuilds spent on a missing core seed since a seed was last seen. */
  private seedRebuilds = 0;

  constructor(
    providers: BuildProvider[],
    readonly store: ArtifactStore,
    private readonly workRoot: string,
    readonly limits: ServiceLimits,
    readonly access: ServiceAccess,
  ) {
    for (const p of providers) this.providers.set(p.profile.id, p);
  }

  /** Remove job directories left behind by a previous process (crash, kill). */
  async sweep(): Promise<void> {
    for (const name of await readdir(this.workRoot))
      if (name.startsWith('job-'))
        await rm(join(this.workRoot, name), { recursive: true, force: true });
  }

  profiles(): string[] {
    return [...this.providers.keys()];
  }

  /**
   * Submit a build. A finished successful build of the same input is returned at once (cache
   * hit, no compilation); an identical build already queued or running is shared.
   */
  submit(
    request: BuildRequest,
    principal: Principal,
    emailTag: string | null = null,
  ): { cached: BuildResult } | { buildId: string; token: string } {
    const provider = this.providers.get(request.profile);
    if (!provider) throw new RequestError(400, 'unknown_profile');
    // Sprint 13 security audit (#4): refuse an over-size source BEFORE it is held in a build
    // record (records live up to a day; the provider's own check came after the record).
    // Sprint 26: the whole file set (names, paths, per-file and project limits) and libraries.
    checkRequestFiles(request);
    const key = requestKey(request);
    const hit = this.cachedResult(principal, key);
    if (hit) return { cached: hit };
    const owner: Owner = this.access.systemKeys.has(key) ? GLOBAL : principal;
    // Only the same owner's pending build is shared: joining someone else's would reveal it.
    const pending = [...this.queue, ...this.active].find((r) => r.key === key && r.owner === owner);
    if (pending) return { buildId: pending.id, token: pending.token };
    this.admit(principal);
    this.prune();
    const record: BuildRecord = {
      id: `b_${randomBytes(12).toString('hex')}`,
      token: randomBytes(24).toString('base64url'),
      key,
      owner,
      submitter: principal,
      emailTag,
      request,
      provider,
      state: 'queued',
      submittedAt: Date.now(),
    };
    this.records.set(record.id, record);
    this.queue.push(record);
    admissionEvent('build', 'submit', 'admitted', principal);
    this.pump();
    return { buildId: record.id, token: record.token };
  }

  /**
   * Admission of a NEW compilation (Phase 4), checked synchronously in one go so that concurrent
   * requests cannot race past a limit; the rate token is taken last, so a refused request never
   * consumes it. Order: the user's own limits, then shared capacity, then the user's rate.
   */
  private admit(principal: Principal): void {
    const plan = this.access.policy.plan(principal);
    const g = this.access.policy.config.global;
    const mine = (r: BuildRecord | null) => r?.submitter === principal;
    const inFlight = this.queue.filter(mine).length + [...this.active].filter(mine).length;
    if (inFlight >= plan.build.maxActive + plan.build.maxQueued) throw new Refusal('build_quota');
    const failures = this.access.rates.check(principal, 'build-failure', plan.build.failures);
    if (!failures.ok) {
      const last = this.access.rates.latest(principal, 'build-failure') ?? Date.now();
      const wait = last + plan.build.cooldownMs - Date.now();
      if (wait > 0) throw new Refusal('build_cooldown', wait);
    }
    this.checkStorage(principal);
    checkResources(g.resources, this.workRoot, this.access.probe);
    if (this.queue.length >= g.build.maxQueued) throw new Refusal('builder_busy', 30_000);
    const rate = this.access.rates.take(principal, 'build-submit', plan.build.submissions);
    if (!rate.ok) throw new Refusal('rate_limited', rate.retryAfterMs);
  }

  /**
   * A principal at their artifact quota can still build when their own least recently used,
   * unleased artifact can make room; otherwise `storage_quota`.
   */
  private checkStorage(principal: Principal): void {
    const s = this.access.policy.plan(principal).storage;
    const u = this.access.grants.usage(principal);
    if (u.artifacts < s.maxArtifacts && u.bytes < s.maxBytes) return;
    const evictable = this.access.grants
      .lruOf(principal)
      .some((a) => !this.store.isLeased(a.sha256));
    if (!evictable) throw new Refusal('storage_quota');
  }

  /**
   * Bring a principal back within their storage quota by dropping their own least recently used
   * grants (never a leased artifact, never someone else's); a blob is removed only when nobody
   * holds a grant on it any more.
   */
  private async enforceStorage(principal: Principal): Promise<void> {
    const s = this.access.policy.plan(principal).storage;
    for (const a of this.access.grants.lruOf(principal)) {
      const u = this.access.grants.usage(principal);
      if (u.artifacts <= s.maxArtifacts && u.bytes <= s.maxBytes) return;
      if (this.store.isLeased(a.sha256)) continue;
      this.access.grants.dropGrant(principal, a.sha256);
      if (this.access.grants.holders(a.sha256) === 0) await this.store.remove(a.sha256);
    }
  }

  /**
   * Retention (policy, not schema): private grants unused longer than their owner's plan allows
   * are dropped — never a leased artifact, never a shared system record; an artifact nobody holds
   * any more is removed. Returns how many grants were dropped.
   */
  async sweepRetention(now = Date.now()): Promise<number> {
    const policy = this.access.policy;
    let dropped = 0;
    for (const c of this.access.grants.unusedSince(now - policy.minRetentionMs)) {
      const days = policy.plan(c.owner).storage.retentionDays;
      if (c.lastUsedAt >= now - days * 24 * 3600_000 || this.store.isLeased(c.sha256)) continue;
      this.access.grants.dropGrant(c.owner, c.sha256);
      dropped++;
      if (this.access.grants.holders(c.sha256) === 0) await this.store.remove(c.sha256);
    }
    return dropped;
  }

  /**
   * Status of a build, for its owner only (a shared system build: anyone holding its token). A
   * wrong token or another owner is indistinguishable from an unknown id.
   */
  status(id: string, token: string, principal: Principal): BuildStatus | null {
    const r = this.records.get(id);
    // Constant-time token comparison (Sprint 13 audit #9; hashes give equal lengths).
    const same = (a: string, b: string) =>
      timingSafeEqual(
        createHash('sha256').update(a).digest(),
        createHash('sha256').update(b).digest(),
      );
    if (!r || !same(r.token, token) || (r.owner !== principal && r.owner !== GLOBAL)) return null;
    const position = r.state === 'queued' ? this.queue.indexOf(r) : undefined;
    return {
      buildId: r.id,
      state: r.state,
      ...(position !== undefined && position >= 0 ? { position } : {}),
      ...(r.result ? { result: r.result } : {}),
    };
  }

  /** The caller's successful build of a source key, if its artifact still exists. Never builds. */
  lookup(key: string, principal: Principal): BuildResult | null {
    return this.cachedResult(principal, key);
  }

  /**
   * Pin an artifact the principal may use and issue a run ticket for it; null (like "unknown")
   * when there is no grant — own, global, or an R1 reference image — or no blob. Throws
   * `capability_disabled` for an image held only as a prebuilt upload when the plan disallows it.
   */
  lease(principal: Principal, sha: string, ms: number): { until: number; ticket: string } | null {
    // PLAN-UNO Phase 3 (ops R3/C0): only an ESP32 image runs in QEMU; a Uno HEX (or anything of
    // a profile this service cannot place) is "unknown" here, before any grant or blob is used.
    if (artifactUse(this.store.profileOf(sha)) !== 'qemu') return null;
    const reference = this.store.isReference(sha);
    if (!reference && !this.access.grants.canUse(principal, sha)) return null;
    // FW-FREE: the prebuilt capability holds at run time too, not only at upload: an image this
    // principal holds only as an Advanced upload (e.g. made while on another plan) is refused
    // when the plan now disallows prebuilt binaries. Built firmware (own or shared) and R1
    // reference images are unaffected. Checked before the blob is touched (no lease, no pin).
    if (
      !reference &&
      !this.access.policy.plan(principal).capabilities.allowPrebuiltBinary &&
      !this.access.grants.canUseBuilt(principal, sha)
    )
      throw new Refusal('capability_disabled');
    const until = this.store.lease(sha, ms);
    if (until === null) {
      this.access.grants.dropArtifact(sha);
      return null;
    }
    if (!reference) this.access.grants.touchFor(principal, sha);
    // Sprint 25: the features of the current analysis of this image, when one exists (an older
    // record may lack what the runtime now needs, e.g. inputReads). With none current, the first
    // record's: this fails closed (no inputReads watches every pin; a `requires` the runtime does
    // not announce is refused at the handshake), and the next Build writes a current one.
    const builds = reference ? [] : this.access.grants.buildsOf(principal, sha);
    const f = (builds.find((b) => this.isCurrent(b)) ?? builds[0])?.features ?? null;
    const features: TicketFeatures | null = f
      ? {
          internalPull: f.internalPull,
          gpioInterrupt: f.gpioInterrupt,
          restart: f.restart,
          unsupported: f.unsupported,
          ...(f.requires?.length ? { requires: f.requires } : {}),
          ...(f.inputReads ? { inputReads: f.inputReads } : {}),
        }
      : null;
    const ticket = signTicket(this.access.ticketKey, {
      v: 1,
      principal,
      sha256: sha,
      features,
      exp: until,
    });
    return { until, ticket };
  }

  /**
   * PLAN-UNO Phase 3 s5 (ops C15-C17): the bytes of a browser-run artifact (the Uno HEX) for its
   * holder, read and checked again now. `not_found` is every case that must look like "unknown":
   * no recorded browser profile (ESP32 builds, R1 reference images, prebuilt uploads, manifests
   * without a profile), no grant of this principal (own or global), or a profile this process
   * does not offer with a download check. `invalid`: the stored file failed the re-check (no-follow
   * regular file within the size cap, recorded size, sha256 == name, the profile's HEX rule); the
   * HTTP answer is the same 404. The caller owns the switch, the budget and the log line.
   */
  async downloadArtifact(
    principal: Principal,
    sha: string,
  ): Promise<
    { ok: true; bytes: Buffer } | { ok: false; reason: 'not_found' | 'stale' | 'invalid' }
  > {
    // ops L2: decided from the grant store alone, before any file access. A build record this
    // principal may use (own or shared) of a browser-run profile offered here with a download
    // check; then one of the CURRENT analysis vouches for the image (`stale` otherwise: the same
    // 404, named only in the log). The shared record counts too: one sha is one set of bytes.
    const records = this.access.grants
      .readableBuildsOf(principal, sha)
      .filter(
        (b) =>
          typeof b.profile === 'string' &&
          artifactUse(b.profile) === 'browser' &&
          !!this.providers.get(b.profile)?.artifactRule?.recheck,
      );
    if (records.length === 0) return { ok: false, reason: 'not_found' };
    const current = records.find((b) => this.isDownloadable(b, sha));
    if (!current) return { ok: false, reason: 'stale' };
    const profile = this.store.profileOf(sha);
    if (profile !== current.profile) return { ok: false, reason: 'not_found' };
    const rule = this.providers.get(profile)!.artifactRule!;
    const bytes = await this.store.readVerified(sha, rule.maxBytes);
    // The program size of the record that vouches for the image, never another one's.
    if (!bytes || !rule.recheck!(bytes, [this.workRoot], current.sizes?.program))
      return { ok: false, reason: 'invalid' };
    // A download is a use: the holder's grant and the blob stay fresh for retention and LRU.
    this.access.grants.touchFor(principal, sha);
    this.store.used(sha);
    return { ok: true, bytes };
  }

  /**
   * An Advanced prebuilt image: stored once, granted to its uploader only, under the same policy
   * as built firmware — capability, upload rate, storage quota, host resources.
   */
  async publishPrebuilt(principal: Principal, bytes: Buffer) {
    const plan = this.access.policy.plan(principal);
    if (!plan.capabilities.allowPrebuiltBinary) throw new Refusal('capability_disabled');
    this.checkStorage(principal);
    checkResources(
      this.access.policy.config.global.resources,
      this.workRoot,
      this.access.probe,
      false,
    );
    const rate = this.access.rates.take(principal, 'prebuilt-upload', plan.storage.prebuiltUploads);
    if (!rate.ok) throw new Refusal('rate_limited', rate.retryAfterMs);
    const artifact = await this.store.publish(bytes, 'prebuilt');
    this.access.grants.recordPrebuilt(principal, artifact.sha256, artifact.bytes);
    await this.enforceStorage(principal);
    admissionEvent('build', 'prebuilt', 'admitted', principal);
    return artifact;
  }

  /**
   * Sprint 18F: build the curated system sources that have no current shared build (after a
   * deploy, a toolchain or analyser change), one at a time and only while nobody else is
   * building or queued, so the first user to open an example gets a cache hit. The first one
   * also leaves the core seed. Shared builds follow the usual start rules (live sessions defer
   * them); a user's build of the same source joins the pending one. No build starts below the
   * host's resource floors (the pass ends there). A source whose build failed is tried again
   * after 1, 2, 4, 8, ... calls; after PREWARM_ATTEMPTS failures in a row it is left alone, as is
   * a seed that many rebuilds did not leave. A build that never started (`capacity_timeout`) is
   * not an attempt. Returns what it built.
   */
  async prewarm(
    sources: readonly BuildRequest[],
    opts: { pollMs?: number; stopped?: () => boolean } = {},
  ): Promise<number> {
    let built = 0;
    // At most one rebuild for a missing seed per run (a harvest that keeps failing costs one).
    let seedTried = false;
    for (const request of sources) {
      if (opts.stopped?.()) break;
      const provider = this.providers.get(request.profile);
      if (!provider) continue;
      const key = requestKey(request);
      if (!this.access.systemKeys.has(key)) continue;
      const failed = this.prewarmFailures.get(key);
      if (failed) {
        if (failed.count >= PREWARM_ATTEMPTS) continue;
        if (failed.skip > 0) {
          failed.skip--;
          continue;
        }
      }
      // Built again although shared and current when the provider has no seed (lost, or a new
      // seed format): a curated build is the only thing that leaves one.
      let seedless = false;
      if (!seedTried && provider.hasCoreSeed) {
        const present = await provider
          .hasCoreSeed(join(this.workRoot, 'job-000000'))
          .catch(() => null);
        if (present) this.seedRebuilds = 0;
        seedless = present === false;
      }
      // A current build is rebuilt for the seed only a bounded number of times.
      if (seedless && this.seedRebuilds >= PREWARM_ATTEMPTS && this.cachedResult(GLOBAL, key))
        seedless = false;
      if (!seedless && this.cachedResult(GLOBAL, key)) continue;
      // Wait for an idle service: users first.
      while (this.queue.length || this.active.size) {
        if (opts.stopped?.()) return built;
        await new Promise((r) => setTimeout(r, opts.pollMs ?? 1000));
      }
      if (!seedless && this.cachedResult(GLOBAL, key)) continue;
      let seedRebuild = false;
      if (seedless) {
        seedTried = true;
        seedRebuild = this.cachedResult(GLOBAL, key) !== null;
      }
      if (opts.stopped?.()) break;
      // The floors a user's build is admitted under; nothing more is started this pass.
      try {
        checkResources(
          this.access.policy.config.global.resources,
          this.workRoot,
          this.access.probe,
        );
      } catch (e) {
        if (!(e instanceof Refusal)) throw e;
        admissionEvent('build', 'prewarm', e.code, PREWARM);
        break;
      }
      this.prune();
      const record: BuildRecord = {
        id: `b_${randomBytes(12).toString('hex')}`,
        token: randomBytes(24).toString('base64url'),
        key,
        owner: GLOBAL,
        submitter: PREWARM,
        emailTag: null,
        request,
        provider,
        state: 'queued',
        submittedAt: Date.now(),
      };
      this.records.set(record.id, record);
      this.queue.push(record);
      this.pump();
      await new Promise<void>((resolve) => {
        const check = () =>
          record.finishedAt !== undefined || opts.stopped?.()
            ? resolve()
            : setTimeout(check, opts.pollMs ?? 1000);
        check();
      });
      if (record.finishedAt === undefined) break;
      // Waited too long for capacity: it never started, so it says nothing about the source. The
      // pass ends here, so the other sources do not take queue slots ahead of users.
      if (record.result?.failure === 'capacity_timeout') break;
      if (seedRebuild) this.seedRebuilds++;
      if (record.result?.ok) {
        built++;
      } else {
        // Read again: a successful build may have cleared it while this pass waited.
        const count = (this.prewarmFailures.get(key)?.count ?? 0) + 1;
        this.prewarmFailures.set(key, { count, skip: 2 ** (count - 1) - 1 });
      }
    }
    return built;
  }

  /** Curated sources of an offered profile that have no current shared build (a count only). */
  missing(sources: readonly BuildRequest[]): number {
    return sources.filter((r) => {
      const key = requestKey(r);
      return (
        this.providers.has(r.profile) &&
        this.access.systemKeys.has(key) &&
        !this.cachedResult(GLOBAL, key)
      );
    }).length;
  }

  /**
   * Capacity A4: whether the store must keep this image: a CURRENT shared build of a curated
   * source, of a profile this process offers. Only `global` build grants count (never a user's
   * build or upload).
   */
  isPinned(sha: string): boolean {
    return this.access.grants
      .buildsOf(GLOBAL, sha)
      .some(
        (b) =>
          this.providers.has(b.profile) && this.access.systemKeys.has(b.key) && this.isCurrent(b),
      );
  }

  /** Resolves when no build is active or queued (tests, shutdown). */
  whenIdle(): Promise<void> {
    if (this.active.size === 0 && this.queue.length === 0) return Promise.resolve();
    return new Promise((resolve) => this.idle.add(resolve));
  }

  /**
   * A record of the current rules: analysed by the current rule set, with the inputs the profile
   * now has (Sprint 24: MicroPython's compile check, its analysis version, the runtime's
   * capabilities). Anything else is built again (same image, an up-to-date feature report).
   */
  private isCurrent(b: StoredBuild): boolean {
    if ((b.analyzer ?? 1) < FEATURES_ANALYZER) return false;
    const provider = this.providers.get(b.profile);
    if (!provider) return true;
    if (b.profileHash !== provider.profileHash) return false;
    // ops L2: the profile's own analysis version, recorded since L2 (absent: built again).
    if (provider.avrAnalyzer !== undefined && b.avrAnalyzer !== provider.avrAnalyzer) return false;
    // Sprint 25 closure: analysed for this runtime's capabilities (a record from before the field,
    // or for another runtime, is built again: its `requires` belongs to that runtime).
    const caps = provider.analysisCapabilities;
    return !caps || b.capabilities?.join(',') === caps.join(',');
  }

  /**
   * ops L2: a record that may vouch for a download: of this image, with both analyser versions
   * and the profile hash recorded and all current (a missing field is never current).
   */
  private isDownloadable(b: StoredBuild, sha: string): boolean {
    const provider = this.providers.get(b.profile);
    return (
      provider?.avrAnalyzer !== undefined &&
      b.artifact?.sha256 === sha &&
      typeof b.analyzer === 'number' &&
      typeof b.avrAnalyzer === 'number' &&
      typeof b.profileHash === 'string' &&
      this.isCurrent(b)
    );
  }

  private cachedResult(principal: Owner, key: string): BuildResult | null {
    // Sprint 25: the first CURRENT record (own, then shared): an older own record must not hide
    // a current shared one (a system build is rebuilt under 'global').
    const hit = this.access.grants.findBuilds(principal, key).find((r) => this.isCurrent(r.build));
    const found = hit?.build;
    if (!found?.artifact) return null;
    this.access.grants.touch(hit!.owner, found.artifact.sha256);
    if (!this.store.exists(found.artifact.sha256)) {
      this.access.grants.dropArtifact(found.artifact.sha256);
      return null;
    }
    this.store.used(found.artifact.sha256);
    const {
      analyzer: _analyzer,
      avrAnalyzer: _avrAnalyzer,
      capabilities: _capabilities,
      ...result
    } = found;
    return { ...result, timings: { queuedMs: 0, buildMs: 0 } };
  }

  private prune() {
    const now = Date.now();
    const finished = [...this.records.values()].filter((r) => r.finishedAt !== undefined);
    for (const r of finished)
      if (now - r.finishedAt! > this.limits.recordTtlMs) this.records.delete(r.id);
    const overflow = this.records.size - this.limits.maxRecords;
    if (overflow > 0)
      finished
        .sort((a, b) => a.finishedAt! - b.finishedAt!)
        .slice(0, overflow)
        .forEach((r) => this.records.delete(r.id));
  }

  private deferred: ReturnType<typeof setTimeout> | null = null;

  /**
   * Start the next build when capacity allows (Phase 4 admission):
   * - a build that waited longer than the policy allows fails as `capacity_timeout` (it never
   *   starts late into contention);
   * - while live runtime sessions occupy the CPUs, NO NEW build starts (sessions have priority;
   *   nothing that runs is ever stopped) — it waits in the queue and is retried every second;
   * - the same when that count is UNKNOWN (stale/unavailable Session Host health): fail closed, so
   *   a compile never starts on top of a live session nobody can see. A wait that outlasts the
   *   policy ends as `capacity_timeout` above.
   */
  private pump(): void {
    const policy = this.access.policy;
    const now = Date.now();
    for (const r of [...this.queue])
      if (now - r.submittedAt > policy.config.global.build.maxQueueWaitMs) {
        this.queue.splice(this.queue.indexOf(r), 1);
        r.result = this.failed(r, 'capacity_timeout', 'The build waited too long for capacity.', 0);
        r.state = 'failed';
        r.finishedAt = now;
        admissionEvent('build', 'start', 'builder_busy', r.submitter);
      }
    if (!this.queue.length) {
      if (this.active.size === 0) {
        for (const done of this.idle) done();
        this.idle.clear();
      }
      return;
    }
    // Start queued builds in order (fair: first come, first served) while workers are free.
    while (this.queue.length && this.active.size < policy.maxActiveBuilds) {
      const watch = this.access.liveSessions;
      const live = watch ? watch() : 0;
      if (live === null || live >= policy.deferBuildsAtLiveSessions) {
        if (!this.deferred)
          this.deferred = setTimeout(() => {
            this.deferred = null;
            this.pump();
          }, 1000);
        return;
      }
      const next = this.queue.shift()!;
      this.active.add(next);
      next.state = 'building';
      void this.execute(next);
    }
  }

  /** Compile one build to completion, then free its worker and start the next. */
  private async execute(next: BuildRecord): Promise<void> {
    try {
      next.result = await this.run(next);
    } catch (e) {
      // Operator log: the error only (never source text or identifiers).
      process.stderr.write(`build ${next.id}: internal error: ${(e as Error).message}\n`);
      next.result = this.failed(next, 'internal', 'Build service: internal error.', 0);
    }
    next.state = next.result.ok ? 'succeeded' : 'failed';
    next.finishedAt = Date.now();
    // Capacity A4: published and recorded, whoever asked: the source's prewarm backoff is over.
    if (next.result.ok) this.prewarmFailures.delete(next.key);
    // Failed builds count toward the submitter's cool-down; they hold no capacity afterwards.
    // (Bookkeeping must never take the pump down: a failure here is logged, the queue goes on.)
    try {
      if (
        !next.result.ok &&
        next.result.failure !== 'internal' &&
        next.result.failure !== 'account_disabled' &&
        next.submitter !== PREWARM
      )
        this.access.rates.record(next.submitter, 'build-failure');
    } catch (e) {
      process.stderr.write(
        `build ${next.id}: could not record a failure: ${(e as Error).message}\n`,
      );
    }
    if (next.result.ok && next.owner === next.submitter)
      await this.enforceStorage(next.submitter).catch(() => undefined);
    this.active.delete(next);
    this.pump();
  }

  /**
   * Sprint 23B: cancel the queued and running builds of every submitter the access view no longer
   * authorizes (`allowed` applies the host rule, deny wins). They end `failed` with
   * `account_disabled`; other accounts' builds are untouched. Builds of curated system sources
   * (owner `global`) may be shared with other accounts and only produce curated images: they are
   * left to finish. Returns how many were cancelled.
   */
  revokeUnauthorized(allowed: (submitter: Principal, emailTag: string | null) => boolean): number {
    let n = 0;
    const now = Date.now();
    for (const r of [...this.queue]) {
      if (r.owner === GLOBAL || allowed(r.submitter, r.emailTag)) continue;
      this.queue.splice(this.queue.indexOf(r), 1);
      r.result = this.failed(r, 'account_disabled', 'Access to TBI Lab ended for this account.', 0);
      r.state = 'failed';
      r.finishedAt = now;
      n++;
    }
    for (const r of this.active) {
      if (r.owner === GLOBAL || r.revoked || allowed(r.submitter, r.emailTag)) continue;
      r.revoked = true;
      r.cancel?.();
      n++;
    }
    if (n) this.pump();
    return n;
  }

  /** Builds of a principal currently queued or compiling (tests, operator summaries). */
  inFlight(principal: Principal): number {
    return (
      this.queue.filter((r) => r.submitter === principal).length +
      [...this.active].filter((r) => r.submitter === principal).length
    );
  }

  /** Stop the deferral timer (shutdown, tests). */
  close(): void {
    if (this.deferred) clearTimeout(this.deferred);
    this.deferred = null;
  }

  private failed(
    r: BuildRecord,
    failure: BuildResult['failure'],
    message: string,
    buildMs: number,
  ) {
    return {
      key: r.key,
      profile: r.request.profile,
      profileHash: r.provider.profileHash,
      ok: false,
      failure,
      diagnostics: [{ severity: 'error' as const, message }],
      log: { text: '', truncated: false },
      timings: { queuedMs: Date.now() - r.submittedAt - buildMs, buildMs },
    } satisfies BuildResult;
  }

  /** A build stopped by revocation (Sprint 23B): failed, `account_disabled`. */
  private cancelled(r: BuildRecord, started: number): BuildResult {
    return this.failed(
      r,
      'account_disabled',
      'Access to TBI Lab ended for this account.',
      Date.now() - started,
    );
  }

  private async run(r: BuildRecord): Promise<BuildResult> {
    const started = Date.now();
    const queuedMs = started - r.submittedAt;
    const abort = new AbortController();
    let reason: 'timeout' | 'storage_limit' | 'account_disabled' | null = null;
    r.cancel = () => {
      reason = 'account_disabled';
      abort.abort();
    };
    if (r.revoked) r.cancel();
    const dir = await mkdtemp(join(this.workRoot, 'job-'));
    const timer = setTimeout(() => {
      reason = 'timeout';
      abort.abort();
    }, this.limits.timeoutMs);
    const watchdog = setInterval(
      skipWhileRunning(async () => {
        const bytes = await treeBytes(dir);
        if (bytes > this.limits.maxTempBytes && !abort.signal.aborted) {
          reason = 'storage_limit';
          abort.abort();
        }
      }),
      this.limits.watchdogMs,
    );
    let out: ProviderOutput;
    try {
      // Revoked before the compile started: no compile at all.
      out = abort.signal.aborted
        ? { ok: false, diagnostics: [], log: { text: '', truncated: false } }
        : await r.provider.build({
            dir,
            files: r.request.files,
            libraries: requestLibraries(r.request),
            signal: abort.signal,
            curated: r.owner === GLOBAL,
          });
      // Operator log (Sprint 18F evidence): duration and whether the core seed applied; no
      // source text or identifiers.
      process.stdout.write(
        `${JSON.stringify({ event: 'build', outcome: out.ok ? 'ok' : (out.failure ?? 'failed'), curated: r.owner === GLOBAL, coreSeed: out.coreSeed ?? 'none', queuedMs, buildMs: Date.now() - started })}\n`,
      );
      if (!abort.signal.aborted && out.ok && out.imagePath) {
        const base: Omit<BuildResult, 'timings' | 'artifact'> = {
          key: r.key,
          profile: r.request.profile,
          profileHash: r.provider.profileHash,
          ok: true,
          ...(out.features ? { features: out.features } : {}),
          ...(out.sizes ? { sizes: out.sizes } : {}),
          diagnostics: out.diagnostics,
          log: out.log,
        };
        // The job's output is untrusted (it comes out of the sandbox): only a well-formed
        // merged image is published, and the store computes its identity itself.
        // SEC: read only from the job directory itself, without following a planted link, and
        // only a regular file of exactly a merged image's size.
        // PLAN-UNO Phase 3 (ops R2): a profile with its own artifact (the Uno's HEX) brings its
        // own rule; every other profile keeps the merged-image rule below unchanged.
        const rule = r.provider.artifactRule;
        let bytes: Buffer | null = null;
        if (dirname(out.imagePath) === dir)
          try {
            bytes = await readSandboxFile(
              dir,
              basename(out.imagePath),
              rule
                ? { maxBytes: rule.maxBytes }
                : { maxBytes: MERGED_IMAGE_BYTES, exactBytes: MERGED_IMAGE_BYTES },
            );
          } catch (e) {
            logSandboxRejection(
              'builder.image',
              e instanceof SandboxFileError ? e.code : 'not_regular',
            );
          }
        if (
          !bytes ||
          !(rule ? rule.accept(bytes, out, [this.workRoot, dir]) : isMergedImage(bytes))
        )
          return this.failed(r, 'internal', 'Build service: the build produced no valid image.', 0);
        // Review N4: a revocation can land after the compile finished (during the reads and
        // writes below). Checked again right before publishing and right before the grant: a
        // revoked account gets neither an artifact nor a grant.
        if (abort.signal.aborted) return this.cancelled(r, started);
        const artifact = await this.store.publish(bytes, 'build', r.request.profile);
        // Published but never granted: the blob is left to the store's normal eviction. Removing
        // it here could race an identical build of another account that publishes and is
        // granted in between (final review N7); an ungranted blob is unreachable to the revoked
        // account in any case.
        if (abort.signal.aborted) return this.cancelled(r, started);
        this.access.grants.recordBuild(r.owner, {
          ...base,
          artifact,
          analyzer: FEATURES_ANALYZER,
          ...(r.provider.avrAnalyzer !== undefined ? { avrAnalyzer: r.provider.avrAnalyzer } : {}),
          ...(r.provider.analysisCapabilities
            ? { capabilities: [...r.provider.analysisCapabilities] }
            : {}),
        });
        const result: BuildResult = {
          ...base,
          artifact,
          timings: { queuedMs, buildMs: Date.now() - started },
        };
        return result;
      }
    } finally {
      clearTimeout(timer);
      clearInterval(watchdog);
      // SEC: a directory whose sandbox may still run is left for the next start's sweep.
      if (!liveSandboxDirs.has(dir)) await rm(dir, { recursive: true, force: true });
    }
    const buildMs = Date.now() - started;
    if (reason === 'account_disabled') return this.cancelled(r, started);
    if (reason === 'timeout')
      return this.failed(
        r,
        'timeout',
        `The build took longer than ${this.limits.timeoutMs / 1000} s and was stopped.`,
        buildMs,
      );
    if (reason === 'storage_limit')
      return this.failed(
        r,
        'storage_limit',
        'The build used too much temporary storage and was stopped.',
        buildMs,
      );
    return {
      key: r.key,
      profile: r.request.profile,
      profileHash: r.provider.profileHash,
      ok: false,
      failure: out!.failure ?? 'compile_error',
      diagnostics: out!.diagnostics,
      log: out!.log,
      timings: { queuedMs, buildMs },
    };
  }
}

/** A tick function that does nothing while the previous call of `task` is still running. */
export function skipWhileRunning(task: () => Promise<void>): () => void {
  let running = false;
  return () => {
    if (running) return;
    running = true;
    void task().finally(() => {
      running = false;
    });
  };
}

/**
 * PLAN-UNO Phase 3 (ops C0/R3): what an artifact may be used for, from the profile its store
 * manifest recorded at publish (`ArtifactStore.profileOf`). No recorded profile (R1 reference
 * images, prebuilt uploads, manifests from before Phase 3): an ESP32 Run only, as before. A
 * Classic ESP32 profile: a QEMU Run. The Uno: the in-browser runtime only (delivery route in a
 * later slice). An unknown profile id: nothing.
 */
export function artifactUse(profile: string | undefined): 'qemu' | 'browser' | 'none' {
  if (profile === undefined) return 'qemu';
  const board = profileById(profile)?.board;
  if (board === ESP32_ARDUINO_PROFILE.board) return 'qemu';
  if (board === UNO_AVR_PROFILE.board) return 'browser';
  return 'none';
}

/** A merged Classic ESP32 flash image is exactly 4 MiB. */
export const MERGED_IMAGE_BYTES = 4 * 1024 * 1024;

/** A merged Classic ESP32 flash image: exactly 4 MiB, ESP image headers at 0x1000 and 0x10000. */
export function isMergedImage(b: Buffer): boolean {
  return b.length === MERGED_IMAGE_BYTES && b[0x1000] === 0xe9 && b[0x10000] === 0xe9;
}

/**
 * treeBytes' bounds. A real job tree (sketch, libraries, arduino-cli build and cache directories)
 * holds a few thousand entries a handful of levels deep; the sandbox may write far more.
 */
export const TREE_MAX_ENTRIES = 200_000;
export const TREE_MAX_DEPTH = 64;

/**
 * Total size of a directory tree (bytes); symlinks are not followed. SEC: each directory is
 * lstat-ed, opened, and lstat-ed again (same device and inode), so a directory the sandbox swaps
 * for a symlink between the checks is skipped, never walked. A tree beyond TREE_MAX_ENTRIES or
 * TREE_MAX_DEPTH reads as Infinity (over every storage limit).
 */
export async function treeBytes(dir: string): Promise<number> {
  let total = 0;
  let entries = 0;
  const stack: [string, number][] = [[dir, 0]];
  while (stack.length) {
    const [d, depth] = stack.pop()!;
    if (depth > TREE_MAX_DEPTH) return Infinity;
    try {
      const before = await lstat(d);
      if (!before.isDirectory()) continue;
      const handle = await opendir(d);
      try {
        const after = await lstat(d);
        if (!after.isDirectory() || after.dev !== before.dev || after.ino !== before.ino) continue;
        for await (const ent of handle) {
          if (++entries > TREE_MAX_ENTRIES) return Infinity;
          const p = join(d, ent.name);
          try {
            const st = await lstat(p);
            if (st.isDirectory()) stack.push([p, depth + 1]);
            else total += st.size;
          } catch {
            // removed meanwhile
          }
        }
      } finally {
        // `for await` closes the handle when it completes; close it on the early paths.
        await handle.close().catch(() => {});
      }
    } catch {
      // removed meanwhile
    }
  }
  return total;
}

/**
 * Sprint 23B: on every reload of the access view, cancel the builds of accounts it no longer
 * authorizes (deny wins, the Session Host's rule). One line with the count only.
 */
export function revokeBuildsOnReload(
  service: BuildService,
  access: AccessView,
  log: (line: string) => void = (l) => void process.stderr.write(`${l}\n`),
): () => void {
  return access.onReload((view) => {
    const n = service.revokeUnauthorized((p, tag) => isAuthorized(view, p, tag as EmailTag | null));
    if (n > 0) {
      try {
        log(JSON.stringify({ event: 'builds_revoked', builds: n }));
      } catch {
        // logging never changes the outcome
      }
    }
  });
}
