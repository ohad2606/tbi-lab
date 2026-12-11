/**
 * Run guard of the BETA-G2 queue load harness (g2-deployed.runtime.test.ts). Pure decision logic, so
 * the refusal is unit-tested offline (scripts/tests/g2-deployed-guard.test.mjs, normal vitest suite).
 *
 * The harness creates and removes `free-admission.paused` and drives at most 30 identities (Free and
 * 2 preview) against one instance. It may therefore run ONLY against the staging instance, and only with the opt-in naming it
 * in the mutation gate (TBI_ALLOW_SERVICE_MUTATION=tbi-s8) while the pipeline lock is held. Anything
 * else (also any run with CI set) is a refusal, never a skip: a green run that silently did nothing would be a false result.
 *
 *   off      TBI_G2_DEPLOYED is not set: the file is excluded from the run, like the other deployed tests.
 *   refused  the opt-in is set but the run is not allowed or not configured: the test FAILS with `reason`.
 *   run      all conditions hold.
 */
import type { G2A1Report } from './g2-metrics.js';
import { allowedTargets, holdsPipelineLock, MUTATION_ENV } from './mutation-gate.js';

/** The only instance this harness may target. Never the production instance and never DEV-Lab. */
export const G2_STAGING = 'tbi-s8';
export const G2_ENV = 'TBI_G2_DEPLOYED';
export const G2_PREVIEW_ENV = 'TBI_G2_PREVIEW_USERS';
/**
 * Optional: further existing identities mapped to a paying plan (preview) on staging, comma separated.
 * Only the queue_full-at-maxLength drill uses them; without enough of them it is reported `not_run`.
 */
export const G2_PAYING_ENV = 'TBI_G2_EXTRA_PAYING_USERS';
/** Free users 4 (plan cap) + preview 2 = 6 live; 10 more Free queue. */
export const G2_FREE_LIVE = 4;
export const G2_PREVIEW = 2;
/** DEC-31: the idle limit the instance must report, and the allowed error of its end */
export const G2_IDLE_MS = 300_000;
export const G2_IDLE_TOLERANCE_MS = 2000;
/** the longest request round trip a timing verdict may be widened by; above it the verdict fails */
export const G2_MAX_ROUND_TRIP_MS = 10_000;
export const g2RoundTripOk = (ms: number): boolean => ms >= 0 && ms <= G2_MAX_ROUND_TRIP_MS;
/**
 * Idle end of the silent session. The host started its clock between sending `run` and its answer:
 * `msFromAnswer` (from the after-stamp) judges the upper bound, and adding the round trip (from the
 * before-stamp) the lower one.
 */
export const g2IdleOnTime = (msFromAnswer: number, roundTripMs: number): boolean =>
  g2RoundTripOk(roundTripMs) &&
  msFromAnswer + roundTripMs >= G2_IDLE_MS - G2_IDLE_TOLERANCE_MS &&
  msFromAnswer <= G2_IDLE_MS + G2_IDLE_TOLERANCE_MS;
export const G2_QUEUED = 10;
/** the host's session lease (leaseMs in runtime/host/config.ts; not overridden by the deployment) */
export const G2_LEASE_MS = 30_000;
/** Index of the extra Free identity the pause drill uses: neither live nor queued. */
export const G2_PAUSE_PROBE = G2_FREE_LIVE + G2_QUEUED;
export const g2FreeUsers = (run: string): string[] =>
  Array.from({ length: G2_PAUSE_PROBE + 1 }, (_, i) => `g2d-${run}-f${i}`);
/**
 * Deadline for `waiting` = 0 after the pause file is created. Waiters leave only on an admit that
 * reaches the adapter or on its housekeeping pass (docs/plans/BETA-G2-FREE-LIMITS.md section 2:
 * default 5 s, driven by the 250 ms host timer); the rest is slack for the pass and the health read.
 */
export const G2_PAUSE_REMOVAL_MS = 10_000;

const realClock = {
  now: () => performance.now(),
  sleep: (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
};

/** Poll until `done(value)` is read no later than `deadlineAt` (clock ms), else ok = false. */
export async function pollUntil<T>(
  read: () => Promise<T>,
  done: (value: T) => boolean,
  deadlineAt: number,
  clock = realClock,
  intervalMs = 500,
): Promise<{ ok: boolean; value: T; atMs: number }> {
  for (;;) {
    const value = await read();
    const atMs = clock.now();
    const ok = done(value) && atMs <= deadlineAt;
    if (ok || atMs >= deadlineAt) return { ok, value, atMs };
    await clock.sleep(Math.min(intervalMs, deadlineAt - atMs));
  }
}

/**
 * Queue positions in the order the Session Host started them. The client-side arrival order of the
 * 201 answers is not the queue order: under load a later answer can overtake an earlier one. The
 * host admits one request at a time and stamps `createdAt` (millisecond wall clock) when it builds
 * the session, so a position that waited behind another may not carry an earlier stamp. Equal stamps
 * cannot be ordered and are not counted. A missing or unreadable stamp is an error, never a pass.
 */
export function g2ServerOrder(
  promoted: readonly { position: number; createdAt: unknown }[],
): number[] {
  return promoted
    .map(({ position, createdAt }) => {
      const at = typeof createdAt === 'string' ? Date.parse(createdAt) : NaN;
      if (!Number.isFinite(at))
        throw new Error(`g2: no readable createdAt for queue position ${position}`);
      return { position, at };
    })
    .sort((a, b) => a.at - b.at || a.position - b.position)
    .map((p) => p.position);
}

export interface G2Progress {
  instance: string;
  phase: string;
  seconds: number;
  admitted: number[];
  builds: { status: number; ms: number }[];
  promotedPositions: number[];
  /** the same positions in the order the Session Host created the sessions (`createdAt`) */
  promotedServerPositions?: number[];
  samples: { freeLive: number; hostLive: number }[];
  /** what stopped the run (auto-stop, manual stop file or signal) */
  autostop?: string;
  metrics?: Record<string, number>;
  flags?: string[];
  failures?: string[];
  /** phase of the first failure code recorded before clean-up */
  failurePhase?: string;
  /** why the end of the run did not give PASSED */
  passRefusal?: G2PassRefusal;
  /** the paid queue_full drill: `started` in a report means it did not pass; absent = not run */
  paidDrill?: 'started' | 'passed';
  /** Capacity A1 measurements (TBI_G2_A1=1 only): numbers and fixed codes, no session ids */
  a1?: G2A1Report;
}

/** The only measured values a report may carry: numbers under these names. */
export const G2_METRICS = [
  'headPromotionGapS', 'idleMs', 'idleEndMs', 'idlePromotionMs', 'queueFullAccepted',
  'queueFullStatus', 'abandonMs', 'queueTimeoutMs', 'queueTimeoutStatus', 'build1WaitMs',
  'build2WaitMs', 'buildsSucceeded', 'buildsRefused', 'buildsFailed', 'buildsLost',
  'minLiveDuringBuilds', 'heldEndedEarly', 'sampleCount', 'sampleFailures', 'lastSamplerExit',
  'minMemAvailableMiB', 'maxLoad1', 'nproc', 'maxUnitMemoryRatio', 'hostPeakBytes',
  'buildPeakBytes', 'oomKills', 'kernelOomLines', 'maxQemuUnits', 'journalSessions',
  'journalBad', 'journalUnparsable', 'secretLeaks', 'leftoverLive', 'leftoverWaiting',
  'leftoverMetered', 'leftoverUnits', 'leftoverDirs', 'otherUnits', 'otherDirs',
  'unconfirmedCreates', 'unresolvedBuilds', 'deleteFailures', 'maxUnitCurrentRatio',
  'maxSampleGapMs', 'lockUnknown', 'idleStreamEnded', 'heldStreamOpenMs', 'heldStreamOk',
  'queueFullPaidNeeded', 'queueFullPaidGiven', 'queueFullPaidAccepted', 'queueFullPaidStatus',
  'idleRunRoundTripMs', 'abandonRoundTripMs', 'leaseReadFailures', 'leaseMaxUnreadMs',
  'leaseExpiredEnds', 'sessionsVanished', 'endDeleteFailures',
] as const; // prettier-ignore
export const G2_FLAGS = ['dec32'] as const;
export const G2_FAILURES = [
  'mem_below_400',
  'queue_full_refused',
  'build_lost_or_failed',
  'builds_not_under_6_live',
  'held_session_ended',
  'leftovers',
  'leftover_check_failed',
  'delete_failed',
  'pause_file_not_removed',
  'journal_counts',
  'journal_unreadable',
  'secret_in_journal',
  'load_above_2x_cpus',
  'sampler_blind',
  'sample_gap',
  'round_trip_too_long',
  'cleanup_threw',
  'lease_unproven',
  'lease_expired_end',
  'session_vanished',
  'end_delete_failed',
] as const;
export type G2Failure = (typeof G2_FAILURES)[number];
/** the failure codes that say clean-up (or its G7 counts) failed */
const G2_CLEANUP_FAILURES: readonly string[] = [
  'leftovers',
  'leftover_check_failed',
  'delete_failed',
  'pause_file_not_removed',
  'journal_counts',
  'journal_unreadable',
  'secret_in_journal',
  'cleanup_threw',
] satisfies G2Failure[];

/** Record a failure code, and where the first one outside clean-up happened. */
export function g2Fail(p: G2Progress, f: G2Failure): void {
  (p.failures ??= []).push(f);
  if (p.phase !== 'clean-up') p.failurePhase ??= p.phase;
}

export const G2_REFUSAL_CODES = [
  'metrics_missing',
  'metrics_refused',
  'run_failures',
  'unfinished_drill',
  'autostop',
  'report_write_failed',
] as const;
/** Fixed codes and metric names only: never error text or a value. */
export interface G2PassRefusal {
  codes: (typeof G2_REFUSAL_CODES)[number][];
  /** metrics a PASSED report needs that were not measured (absent or not finite) */
  missing: string[];
  /** metrics measured with a value a passed run cannot have */
  refused: string[];
}

/**
 * The drill only a run with enough extra paying identities covers: Free stops at maxFree < maxLength,
 * and the two preview identities hold seats. Listed as `notCovered` unless the run passed it.
 */
export const G2_PAID_DRILL = 'queue_full at maxLength with paid waiters';

type G2Metric = (typeof G2_METRICS)[number];
const none = (v: number) => v === 0;
const measured = () => true;
/**
 * What a PASSED report must also show, whatever the failure list says: each measurement present
 * (finite) and holding the value of a passed run. The harness asserts or records these itself; a
 * step that was skipped or lost its failure code must not pass silently.
 */
const G2_PASS_NEEDS: [G2Metric, (v: number, m: NonNullable<G2Progress['metrics']>) => boolean][] = [
  ['buildsFailed', none],
  ['buildsLost', none],
  ['minLiveDuringBuilds', (v) => v >= G2_FREE_LIVE + G2_PREVIEW],
  // an absent or refused round trip widens nothing, and is refused by its own line
  ['idleEndMs', (v, { idleRunRoundTripMs: rt = 0 }) => g2IdleOnTime(v, g2RoundTripOk(rt) ? rt : 0)],
  ['idleRunRoundTripMs', g2RoundTripOk],
  ['idlePromotionMs', measured],
  ['queueFullAccepted', measured],
  ['queueFullStatus', (v) => v === 429],
  ['abandonMs', measured],
  // the abandon bound is judged on it: without it the verdict is unproven
  ['abandonRoundTripMs', g2RoundTripOk],
  ['queueTimeoutMs', measured],
  ['queueTimeoutStatus', (v) => v === 429],
  ['sampleCount', (v) => v > 0],
  ['oomKills', none],
  ['kernelOomLines', none],
  ['deleteFailures', none],
  ['leftoverLive', none],
  ['leftoverWaiting', none],
  ['leftoverMetered', none],
  ['leftoverUnits', none],
  ['leftoverDirs', none],
  ['journalSessions', (v) => v > 0],
  ['journalBad', none],
  ['journalUnparsable', none],
  ['secretLeaks', none],
  // single failed reads are harmless; a gap of a whole lease means a session may have lapsed unseen
  ['leaseMaxUnreadMs', (v) => v < G2_LEASE_MS],
];

/** PASSED needs these first; each group has its own error text. Without a check: presence only. */
const G2_PASS_FIRST: [string, [G2Metric, ((v: number) => boolean)?][]][] = [
  ['needs the build counts', [['buildsSucceeded'], ['buildsRefused']]],
  [
    'needs the open event stream idle drill',
    [
      ['idleStreamEnded', (v) => v === 1],
      ['heldStreamOpenMs', (v) => v > G2_IDLE_MS + G2_IDLE_TOLERANCE_MS],
    ],
  ],
  // the duration alone says nothing: the stream must also have been found open and alive
  ['needs the held event stream verdict', [['heldStreamOk', (v) => v === 1]]],
];

/** Everything that forbids PASSED (undefined = nothing); `error` names the first reason. */
function g2PassProblem(p: G2Progress): { error: string; refusal: G2PassRefusal } | undefined {
  const refusal: G2PassRefusal = { codes: [], missing: [], refused: [] };
  const errors: string[] = [];
  const need = (name: G2Metric, holds: (typeof G2_PASS_NEEDS)[number][1], error: string) => {
    const v = p.metrics?.[name];
    const missing = v === undefined || !Number.isFinite(v);
    if (!missing && holds(v, p.metrics!)) return;
    (missing ? refusal.missing : refusal.refused).push(name);
    errors.push(error);
  };
  for (const [what, needs] of G2_PASS_FIRST)
    for (const [name, holds = measured] of needs) need(name, holds, what);
  if (p.failures?.length) refusal.codes.push('run_failures');
  if (p.paidDrill === 'started') refusal.codes.push('unfinished_drill');
  if (refusal.codes.length) errors.push('with a recorded failure or an unfinished drill');
  if (p.autostop) {
    refusal.codes.push('autostop');
    errors.push('after an auto-stop');
  }
  for (const [name, holds] of G2_PASS_NEEDS) need(name, holds, `needs ${name}`);
  if (refusal.missing.length) refusal.codes.push('metrics_missing');
  if (refusal.refused.length) refusal.codes.push('metrics_refused');
  const first = errors[0];
  if (first === undefined) return undefined;
  refusal.codes = G2_REFUSAL_CODES.filter((c) => refusal.codes.includes(c));
  return { error: `g2 report: PASSED ${first}`, refusal };
}

/**
 * The end of a run, after clean-up: the phase to report is where the first failure was recorded,
 * else `clean-up` if clean-up itself recorded one, else `verdict`. Never decides PASSED: g2Report does.
 */
export function g2Judge(p: G2Progress): void {
  const refusal = g2PassProblem(p)?.refusal;
  if (refusal) p.passRefusal = refusal;
  const cleanUp = p.failures?.some((f) => G2_CLEANUP_FAILURES.includes(f));
  p.phase = p.failurePhase ?? (cleanUp ? 'clean-up' : 'verdict');
}

/** Report of a run: listed fields only, so no principal, token, ticket or session id gets in. */
export function g2Report(p: G2Progress, result: 'PASSED' | 'FAILED') {
  const max = (k: 'freeLive' | 'hostLive') =>
    p.samples.length ? Math.max(...p.samples.map((s) => s[k])) : null;
  const problem = result === 'PASSED' ? g2PassProblem(p) : undefined;
  if (problem) throw new Error(problem.error);
  const why = result === 'FAILED' ? p.passRefusal : undefined;
  const names = (list: string[]) => G2_METRICS.filter((k) => list.includes(k));
  const paid = p.paidDrill === 'started' ? 'failed' : (p.paidDrill ?? 'not_run');
  return {
    result,
    instance: p.instance,
    ...(result === 'FAILED' ? { failedPhase: p.phase } : {}),
    ...(p.autostop ? { reason: `autostop:${p.autostop}` } : {}),
    ...(why
      ? {
          passRefusal: {
            codes: G2_REFUSAL_CODES.filter((c) => why.codes.includes(c)),
            missing: names(why.missing),
            refused: names(why.refused),
          },
        }
      : {}),
    metrics: Object.fromEntries(
      G2_METRICS.filter((k) => Number.isFinite(p.metrics?.[k])).map((k) => [k, p.metrics![k]]),
    ),
    flags: G2_FLAGS.filter((f) => p.flags?.includes(f)),
    failures: G2_FAILURES.filter((f) => p.failures?.includes(f)),
    queueFullAtMaxLength: paid,
    notCovered: paid === 'passed' ? [] : [G2_PAID_DRILL],
    seconds: p.seconds,
    admitted: [...p.admitted],
    builds: p.builds.map(({ status, ms }) => ({ status, ms })),
    promotedPositions: [...p.promotedPositions],
    ...(p.promotedServerPositions
      ? { promotedServerPositions: [...p.promotedServerPositions] }
      : {}),
    ...(p.a1 ? { a1: p.a1 } : {}),
    maxFreeLive: max('freeLive'),
    maxHostLive: max('hostLive'),
  };
}
export const g2FailedReport = (p: G2Progress) => g2Report(p, 'FAILED');

/**
 * Writes one report per run. A report counts as written only once `record` returned. A PASSED report
 * that cannot be built or written leaves a FAILED one, and the error is still thrown.
 */
export function g2ReportWriter(
  p: G2Progress,
  record: (result: 'PASSED' | 'FAILED', report: ReturnType<typeof g2Report>) => void,
) {
  let written = false;
  const write = (result: 'PASSED' | 'FAILED'): void => {
    if (written) return;
    try {
      record(result, g2Report(p, result));
      written = true;
    } catch (e) {
      if (result === 'PASSED') {
        g2Judge(p);
        // nothing forbids PASSED: building or recording the report failed
        p.passRefusal ??= { codes: ['report_write_failed'], missing: [], refused: [] };
        write('FAILED');
      }
      throw e;
    }
  };
  return write;
}

export type G2Decision =
  | { kind: 'off' }
  | { kind: 'refused'; reason: string }
  | { kind: 'run'; instance: string; previewUsers: string[]; payingUsers: string[] };

export function g2Decision(
  env: NodeJS.ProcessEnv = process.env,
  holdsLock: () => boolean = () => holdsPipelineLock(),
): G2Decision {
  const instance = (env[G2_ENV] ?? '').trim();
  if (instance === '') return { kind: 'off' };
  if (env.CI !== undefined)
    return { kind: 'refused', reason: 'CI is set: this harness never runs unattended' };
  const drain = env.TBI_G2_SECONDS;
  if (drain !== undefined && !(/^\d+$/.test(drain) && Number(drain) > 0 && Number(drain) <= 3600))
    return { kind: 'refused', reason: 'TBI_G2_SECONDS must be 1..3600 or unset' };
  // a typo must not silently run without the measurements
  if (![undefined, '', '0', '1'].includes(env.TBI_G2_A1))
    return { kind: 'refused', reason: 'TBI_G2_A1 must be 1, 0 or unset' };
  if (instance !== G2_STAGING)
    return {
      kind: 'refused',
      reason: `${G2_ENV}=${instance}: this harness runs only against ${G2_STAGING} (never production or DEV-Lab)`,
    };
  if (!allowedTargets(env).includes(instance))
    return { kind: 'refused', reason: `${MUTATION_ENV} must name ${instance} (mutation gate)` };
  if (!holdsLock())
    return {
      kind: 'refused',
      reason: 'the pipeline lock is not held (deploy/ops/pipeline-lock.mjs check)',
    };
  const list = (name: string) =>
    (env[name] ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  const previewUsers = list(G2_PREVIEW_ENV);
  if (previewUsers.length !== G2_PREVIEW)
    return {
      kind: 'refused',
      reason: `${G2_PREVIEW_ENV} must list exactly ${G2_PREVIEW} identities mapped to the preview plan on ${instance} (got ${previewUsers.length})`,
    };
  if (env.TBI_C5_WORKLOAD !== undefined && env.TBI_C5_WORKLOAD !== 'gpio')
    return { kind: 'refused', reason: 'TBI_C5_WORKLOAD must be gpio (light workload) or unset' };
  const payingUsers = list(G2_PAYING_ENV);
  // a repeated identity cannot wait twice, and a preview one already holds a seat
  if (new Set([...previewUsers, ...payingUsers]).size !== previewUsers.length + payingUsers.length)
    return {
      kind: 'refused',
      reason: `${G2_PREVIEW_ENV} and ${G2_PAYING_ENV} must not repeat an identity`,
    };
  return { kind: 'run', instance, previewUsers, payingUsers };
}

/**
 * Runs `step`, then `always`, also when `step` rejects (the rejection is passed on): a clean-up
 * that throws must not leave the run without its FAILED report, which then says `cleanup_threw`.
 */
export async function g2ThenAlways(
  p: G2Progress,
  step: () => Promise<void>,
  always: () => void,
): Promise<void> {
  try {
    await step();
  } catch (e) {
    g2Fail(p, 'cleanup_threw');
    throw e;
  } finally {
    always();
  }
}
