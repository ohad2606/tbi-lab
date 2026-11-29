/**
 * Offline unit test of the BETA-G2 queue load harness's run guard: it refuses every instance that is
 * not staging, and refuses (does not skip) a half-configured opt-in. No service, no lock, no network.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../../runtime/plans/config.ts';
import { DEFAULT_SIM_HOUSEKEEPING_MS } from '../../runtime/plans/hostboot.ts';
import { defaultConfig } from '../../runtime/host/config.ts';
import {
  g2Decision,
  g2Fail,
  g2FailedReport,
  g2Judge,
  g2FreeUsers,
  g2Report,
  g2ReportWriter,
  g2ThenAlways,
  pollUntil,
  G2_FREE_LIVE,
  G2_PAID_DRILL,
  g2ServerOrder,
  G2_PAUSE_PROBE,
  G2_PAUSE_REMOVAL_MS,
  G2_QUEUED,
} from '../../runtime/tests/g2-guard.ts';

const locked = () => true;
const unlocked = () => false;
const ok = {
  TBI_G2_DEPLOYED: 'tbi-s8',
  TBI_ALLOW_SERVICE_MUTATION: 'tbi-s8',
  TBI_G2_PREVIEW_USERS: 'p1,p2',
};

describe('g2-deployed guard', () => {
  it('is off (file excluded) without the opt-in', () => {
    expect(g2Decision({}, locked)).toEqual({ kind: 'off' });
    expect(g2Decision({ TBI_ALLOW_SERVICE_MUTATION: 'tbi-s8' }, locked)).toEqual({ kind: 'off' });
  });

  it.each(['tbi', 'tbi-prod', 'alpha', 'tbi-s8x', 'tbi-s88', 'TBI-S8'])(
    'refuses instance %s even with every other condition met',
    (instance) => {
      const d = g2Decision(
        { ...ok, TBI_G2_DEPLOYED: instance, TBI_ALLOW_SERVICE_MUTATION: `${instance},tbi-s8` },
        locked,
      );
      expect(d.kind).toBe('refused');
    },
  );

  it('refuses when the mutation opt-in does not name staging', () => {
    for (const m of [undefined, '', 'tbi', 'tbi-s88'])
      expect(g2Decision({ ...ok, TBI_ALLOW_SERVICE_MUTATION: m }, locked).kind).toBe('refused');
  });

  it('refuses without the pipeline lock', () => {
    expect(g2Decision(ok, unlocked).kind).toBe('refused');
  });

  it('refuses (fails, not skips) a missing or wrong preview identity list', () => {
    for (const p of [undefined, '', 'p1', 'p1,p2,p3'])
      expect(g2Decision({ ...ok, TBI_G2_PREVIEW_USERS: p }, locked).kind).toBe('refused');
  });

  it('refuses a heavy workload', () => {
    expect(g2Decision({ ...ok, TBI_C5_WORKLOAD: 'sonar' }, locked).kind).toBe('refused');
  });

  it('refuses (fails, not skips) when CI is set, even empty', () => {
    for (const CI of ['true', '1', ''])
      expect(g2Decision({ ...ok, CI }, locked).kind).toBe('refused');
    expect(g2Decision({ CI: 'true' }, locked).kind).toBe('off');
  });

  it('refuses a drain budget that is not a bounded positive number of seconds', () => {
    for (const TBI_G2_SECONDS of ['', 'x', '0', '-1', '3601'])
      expect(g2Decision({ ...ok, TBI_G2_SECONDS }, locked).kind).toBe('refused');
    expect(g2Decision({ ...ok, TBI_G2_SECONDS: '900' }, locked).kind).toBe('run');
  });

  it('runs only on staging with gate, lock and two preview identities', () => {
    expect(g2Decision({ ...ok, TBI_C5_WORKLOAD: 'gpio' }, locked)).toEqual({
      kind: 'run',
      instance: 'tbi-s8',
      previewUsers: ['p1', 'p2'],
      payingUsers: [],
    });
  });

  it('takes an optional list of extra paying identities; a repeated one is refused', () => {
    const d = g2Decision({ ...ok, TBI_G2_EXTRA_PAYING_USERS: ' p3, p4,' }, locked);
    expect(d).toMatchObject({ kind: 'run', payingUsers: ['p3', 'p4'] });
    for (const TBI_G2_EXTRA_PAYING_USERS of ['p3,p3', 'p3,p1'])
      expect(g2Decision({ ...ok, TBI_G2_EXTRA_PAYING_USERS }, locked).kind).toBe('refused');
  });
});

/** the further measurements of a run that passed */
const passedRun = {
  buildsFailed: 0,
  buildsLost: 0,
  minLiveDuringBuilds: 6,
  idleEndMs: 300_100,
  idleRunRoundTripMs: 40,
  idlePromotionMs: 900,
  queueFullAccepted: 10,
  queueFullStatus: 429,
  abandonMs: 31_000,
  abandonRoundTripMs: 40,
  queueTimeoutMs: 600_500,
  queueTimeoutStatus: 429,
  sampleCount: 500,
  oomKills: 0,
  kernelOomLines: 0,
  deleteFailures: 0,
  leftoverLive: 0,
  leftoverWaiting: 0,
  leftoverMetered: 0,
  leftoverUnits: 0,
  leftoverDirs: 0,
  journalSessions: 30,
  journalBad: 0,
  journalUnparsable: 0,
  secretLeaks: 0,
  leaseMaxUnreadMs: 10_000,
};

describe('g2-deployed drill helpers', () => {
  const clock = () => {
    let t = 0;
    return { now: () => t, sleep: async (ms) => void (t += ms) };
  };
  const zero = (v) => v === 0;

  it('has a Free identity for every index the drill uses (live, queued, pause probe)', () => {
    const free = g2FreeUsers('r1');
    expect(G2_PAUSE_PROBE).toBe(G2_FREE_LIVE + G2_QUEUED); // outside the live and queued slices
    expect(free[G2_PAUSE_PROBE]).toBeDefined();
    expect(new Set(free).size).toBe(G2_PAUSE_PROBE + 1);
  });

  it('removal bound exceeds a housekeeping interval and ends before a waiter can vanish', () => {
    const host = defaultConfig({ qemu: '', artifactsDir: '', ticketKey: Buffer.alloc(32) });
    expect(G2_PAUSE_REMOVAL_MS).toBeGreaterThan(DEFAULT_SIM_HOUSEKEEPING_MS + host.housekeepingMs);
    expect(G2_PAUSE_REMOVAL_MS).toBeLessThan(DEFAULT_CONFIG.queue.vanishMs);
  });

  it('poll returns on the first match, fails at the deadline, rejects a late match', async () => {
    const c = clock();
    const late = await pollUntil(async () => (c.now() >= 5250 ? 0 : 9), zero, 10_000, c);
    expect(late).toEqual({ ok: true, value: 0, atMs: 5500 });
    const never = await pollUntil(async () => 9, zero, 6700, c);
    expect(never).toEqual({ ok: false, value: 9, atMs: 6700 });
    const slow = async () => (await c.sleep(2000), 0);
    expect((await pollUntil(slow, zero, 7000, c)).ok).toBe(false);
  });

  it('failed report is marked FAILED, drops unlisted fields and fakes no maximum', () => {
    const progress = {
      instance: 'tbi-s8',
      phase: 'pause',
      seconds: 40,
      admitted: [201],
      builds: [{ user: 'secret-user', sha: 'x', status: 200, ms: 5 }],
      promotedPositions: [1],
      samples: [{ freeLive: 4, hostLive: 6 }],
      token: 'secret-token',
    };
    const report = g2FailedReport(progress);
    expect(report).toMatchObject({ result: 'FAILED', failedPhase: 'pause', maxHostLive: 6 });
    expect(report.builds).toEqual([{ status: 200, ms: 5 }]);
    expect(JSON.stringify(report)).not.toContain('secret');
    expect(g2FailedReport({ ...progress, samples: [] }).maxFreeLive).toBeNull();
  });

  it('every report lists what was not covered; PASSED needs the build counts', () => {
    const p = {
      instance: 'tbi-s8',
      phase: 'clean-up',
      seconds: 1,
      admitted: [],
      builds: [],
      promotedPositions: [],
      samples: [],
      metrics: {
        buildsSucceeded: 0,
        buildsRefused: 2,
        idleStreamEnded: 1,
        heldStreamOpenMs: 400_000,
        heldStreamOk: 1,
        ...passedRun,
      },
      flags: ['dec32'],
    };
    const passed = g2Report(p, 'PASSED');
    expect(passed).toMatchObject({
      result: 'PASSED',
      metrics: { buildsSucceeded: 0, buildsRefused: 2, idleStreamEnded: 1 },
      flags: ['dec32'],
      queueFullAtMaxLength: 'not_run',
      notCovered: [G2_PAID_DRILL],
    });
    expect(g2FailedReport(p).notCovered).toEqual([G2_PAID_DRILL]);
    const covered = g2Report({ ...p, paidDrill: 'passed' }, 'PASSED');
    expect([covered.queueFullAtMaxLength, covered.notCovered]).toEqual(['passed', []]);
    expect(g2FailedReport({ ...p, paidDrill: 'started' })).toMatchObject({
      queueFullAtMaxLength: 'failed',
      notCovered: [G2_PAID_DRILL],
    });
    for (const heldStreamOk of [0, undefined])
      expect(() => g2Report({ ...p, metrics: { ...p.metrics, heldStreamOk } }, 'PASSED')).toThrow(
        'held event stream',
      );
    for (const o of [{ failures: ['leftovers'] }, { paidDrill: 'started' }])
      expect(() => g2Report({ ...p, ...o }, 'PASSED')).toThrow('recorded failure');
    expect(() => g2Report({ ...p, metrics: {} }, 'PASSED')).toThrow('build counts');
    for (const o of [
      { idleStreamEnded: 0 },
      { idleStreamEnded: undefined },
      { heldStreamOpenMs: NaN },
      { heldStreamOpenMs: Infinity },
      { heldStreamOpenMs: 0 },
      { heldStreamOpenMs: 302_000 }, // the idle limit plus its tolerance: not past it yet
    ])
      expect(() => g2Report({ ...p, metrics: { ...p.metrics, ...o } }, 'PASSED')).toThrow(
        'open event stream',
      );
    const codes = ['load_above_2x_cpus', 'sampler_blind'];
    expect(g2FailedReport({ ...p, failures: codes }).failures).toEqual(codes);
  });

  const passing = {
    instance: 'tbi-s8',
    phase: 'clean-up',
    seconds: 1,
    admitted: [],
    builds: [],
    promotedPositions: [],
    samples: [],
    metrics: {
      ...passedRun,
      buildsSucceeded: 2,
      buildsRefused: 0,
      idleStreamEnded: 1,
      heldStreamOpenMs: 400_000,
      heldStreamOk: 1,
    },
  };

  it.each(Object.keys(passedRun))('PASSED is refused when %s was not measured', (name) => {
    expect(g2Report(passing, 'PASSED').result).toBe('PASSED');
    for (const value of [undefined, NaN]) {
      const p = { ...passing, metrics: { ...passing.metrics, [name]: value } };
      expect(() => g2Report(p, 'PASSED')).toThrow(`PASSED needs ${name}`);
      expect(g2FailedReport(p).result).toBe('FAILED');
    }
  });

  it.each([
    ['buildsFailed', 1],
    ['buildsLost', 1],
    ['minLiveDuringBuilds', 5],
    ['idleEndMs', 297_000],
    ['idleEndMs', 303_000],
    ['idleRunRoundTripMs', 10_001],
    ['idleRunRoundTripMs', -1],
    ['queueFullStatus', 201],
    ['queueTimeoutStatus', 202],
    ['sampleCount', 0],
    ['oomKills', 1],
    ['kernelOomLines', 1],
    ['deleteFailures', 1],
    ['leftoverLive', 1],
    ['leftoverWaiting', 1],
    ['leftoverMetered', 1],
    ['leftoverUnits', 1],
    ['leftoverDirs', 1],
    ['journalSessions', 0],
    ['journalBad', 1],
    ['journalUnparsable', 1],
    ['secretLeaks', 1],
  ])('PASSED is refused when %s is %s, whatever the failure list says', (name, value) => {
    const p = { ...passing, metrics: { ...passing.metrics, [name]: value } };
    expect(() => g2Report(p, 'PASSED')).toThrow(`PASSED needs ${name}`);
  });

  it('PASSED widens the idle lower bound by the measured round trip only', () => {
    const at = (idleEndMs) => ({
      ...passing,
      metrics: { ...passing.metrics, idleEndMs, idleRunRoundTripMs: 3000 },
    });
    expect(g2Report(at(295_000), 'PASSED').result).toBe('PASSED');
    expect(() => g2Report(at(294_999), 'PASSED')).toThrow('PASSED needs idleEndMs');
    expect(() => g2Report(at(302_001), 'PASSED')).toThrow('PASSED needs idleEndMs');
  });

  it('PASSED is refused after an auto-stop', () => {
    expect(() => g2Report({ ...passing, autostop: 'mem' }, 'PASSED')).toThrow('auto-stop');
    expect(g2FailedReport({ ...passing, autostop: 'mem' }).reason).toBe('autostop:mem');
  });

  it('a PASSED report that throws still leaves a FAILED one, never a PASSED one', () => {
    const p = {
      instance: 'tbi-s8',
      phase: 'clean-up',
      seconds: 1,
      admitted: [],
      builds: [],
      promotedPositions: [],
      samples: [],
      metrics: {}, // no build counts: PASSED cannot be built
    };
    const written = [];
    const write = g2ReportWriter(p, (result, report) => written.push([result, report.result]));
    expect(() => write('PASSED')).toThrow('build counts');
    // Written by the writer itself, before any test hook runs.
    expect(written).toEqual([['FAILED', 'FAILED']]);
    write('FAILED'); // the test hook afterwards: no second report
    write('PASSED');
    expect(written).toEqual([['FAILED', 'FAILED']]);
  });

  /** a run at its end: clean-up done, nothing wrong unless `o` says so */
  const atEnd = (o = {}, metrics = {}) => ({
    ...passing,
    phase: 'clean-up',
    failures: [],
    ...o,
    metrics: { ...passing.metrics, ...metrics },
  });
  const finish = (p, record) => {
    const written = [];
    const write = g2ReportWriter(p, (result, report) => {
      record?.(result);
      written.push(report);
    });
    let error;
    try {
      write('PASSED');
    } catch (e) {
      error = e.message;
    }
    return { written, error };
  };

  it('a refused PASSED names every missing and refused metric, in phase verdict', () => {
    const p = atEnd({}, { buildsRefused: undefined, idlePromotionMs: NaN, journalBad: 2 });
    const { written, error } = finish(p);
    expect(error).toBe('g2 report: PASSED needs the build counts');
    expect(written).toHaveLength(1);
    expect(written[0]).toMatchObject({ result: 'FAILED', failedPhase: 'verdict' });
    expect(written[0].passRefusal).toEqual({
      codes: ['metrics_missing', 'metrics_refused'],
      missing: ['idlePromotionMs', 'buildsRefused'],
      refused: ['journalBad'],
    });
  });

  it.each([
    ['idleStreamEnded', 0],
    ['heldStreamOpenMs', 1000],
    ['heldStreamOk', 0],
  ])('a refused stream verdict %s is named', (name, value) => {
    const { written } = finish(atEnd({}, { [name]: value }));
    expect(written[0].passRefusal).toEqual({
      codes: ['metrics_refused'],
      missing: [],
      refused: [name],
    });
  });

  it('judging a clean run adds no refusal, and PASSED carries none', () => {
    const p = atEnd();
    g2Judge(p);
    expect(p.phase).toBe('verdict');
    const { written, error } = finish(p);
    expect(error).toBeUndefined();
    expect(written[0].result).toBe('PASSED');
    expect(written[0]).not.toHaveProperty('passRefusal');
    expect(written[0]).not.toHaveProperty('failedPhase');
  });

  it('a real clean-up failure is still reported as clean-up', () => {
    const p = atEnd({}, { leftoverUnits: 1 });
    g2Fail(p, 'leftovers');
    g2Judge(p);
    expect(g2FailedReport(p)).toMatchObject({
      failedPhase: 'clean-up',
      failures: ['leftovers'],
      passRefusal: { codes: ['metrics_refused', 'run_failures'], refused: ['leftoverUnits'] },
    });
  });

  it('an earlier failure keeps its phase, also when clean-up fails afterwards', () => {
    const p = atEnd({ phase: 'builds-under-load' });
    g2Fail(p, 'build_lost_or_failed');
    p.phase = 'idle';
    g2Fail(p, 'held_session_ended');
    p.phase = 'clean-up';
    g2Fail(p, 'delete_failed');
    g2Judge(p);
    expect(g2FailedReport(p)).toMatchObject({
      failedPhase: 'builds-under-load',
      failures: ['build_lost_or_failed', 'held_session_ended', 'delete_failed'],
      passRefusal: { codes: ['run_failures'], missing: [], refused: [] },
    });
  });

  it.each(['sampler_blind', 'sample_gap', 'mem_below_400'])(
    '%s recorded while cleaning up is not a clean-up failure',
    (code) => {
      const p = atEnd();
      g2Fail(p, code);
      g2Judge(p);
      expect(g2FailedReport(p).failedPhase).toBe('verdict');
    },
  );

  it('an auto-stop and an unfinished paid drill have their own codes', () => {
    const p = atEnd({ autostop: 'manual', paidDrill: 'started' });
    g2Judge(p);
    expect(g2FailedReport(p)).toMatchObject({
      failedPhase: 'verdict',
      reason: 'autostop:manual',
      passRefusal: { codes: ['unfinished_drill', 'autostop'] },
    });
  });

  it('a PASSED report that cannot be written says so, without the error text', () => {
    const { written, error } = finish(atEnd(), (result) => {
      if (result === 'PASSED') throw new Error('EACCES /home/hunter2 token');
    });
    expect(error).toContain('EACCES');
    expect(written).toHaveLength(1);
    expect(written[0]).toMatchObject({
      failedPhase: 'verdict',
      passRefusal: { codes: ['report_write_failed'], missing: [], refused: [] },
    });
    expect(JSON.stringify(written[0])).not.toMatch(/EACCES|hunter2/);
  });

  it('a run that threw in a drill keeps that phase and claims no verdict', () => {
    const report = g2FailedReport(atEnd({ phase: 'idle' }, { idleEndMs: undefined }));
    expect(report.failedPhase).toBe('idle');
    expect(report).not.toHaveProperty('passRefusal');
  });

  it('the refusal in a report holds only fixed codes and metric names', () => {
    const passRefusal = {
      codes: ['metrics_missing', '/home/hunter2'],
      missing: ['idleEndMs', 'a@hunter2.example'],
      refused: ['hunter2-token'],
      error: 'hunter2',
    };
    const report = g2FailedReport(atEnd({ passRefusal }));
    expect(report.passRefusal).toEqual({
      codes: ['metrics_missing'],
      missing: ['idleEndMs'],
      refused: [],
    });
    expect(JSON.stringify(report)).not.toContain('hunter2');
  });

  it('a report that could not be recorded does not count as written', () => {
    const p = { phase: 'idle', admitted: [], builds: [], promotedPositions: [], samples: [] };
    const written = [];
    let broken = true;
    const write = g2ReportWriter(p, (result) => {
      if (broken) throw new Error('disk');
      written.push(result);
    });
    expect(() => write('FAILED')).toThrow('disk');
    broken = false;
    write('FAILED');
    write('FAILED');
    expect(written).toEqual(['FAILED']);
  });

  it('report keeps only allowlisted numbers and codes', () => {
    const report = g2FailedReport({
      instance: 'tbi-s8',
      phase: 'idle',
      seconds: 1,
      admitted: [],
      builds: [],
      promotedPositions: [],
      samples: [],
      autostop: 'mem',
      metrics: { minMemAvailableMiB: 250, idleEndMs: NaN, secretTicket: 1, journalBad: 'secret' },
      flags: ['dec32', 'secret-flag'],
      failures: ['mem_below_400', '/home/secret'],
    });
    expect(report).toMatchObject({
      reason: 'autostop:mem',
      metrics: { minMemAvailableMiB: 250 },
      flags: ['dec32'],
      failures: ['mem_below_400'],
    });
    expect(Object.keys(report.metrics)).toEqual(['minMemAvailableMiB']);
    expect(JSON.stringify(report)).not.toContain('secret');
  });
});

describe('the abandon bound needs the round trip it was judged with', () => {
  const run = (abandonRoundTripMs) => ({
    instance: 'tbi-s8',
    phase: 'verdict',
    seconds: 1,
    admitted: [],
    builds: [],
    promotedPositions: [],
    samples: [],
    metrics: {
      ...passedRun,
      buildsSucceeded: 2,
      buildsRefused: 0,
      idleStreamEnded: 1,
      heldStreamOpenMs: 400_000,
      heldStreamOk: 1,
      abandonRoundTripMs,
    },
    failures: [],
  });
  it('passes with it', () => expect(g2Report(run(40), 'PASSED').result).toBe('PASSED'));
  it.each([
    [undefined, 'metrics_missing', 'missing'],
    [NaN, 'metrics_missing', 'missing'],
    [-1, 'metrics_refused', 'refused'],
    [10_001, 'metrics_refused', 'refused'],
  ])('refuses PASSED with a round trip of %s (%s)', (value, code, list) => {
    const p = run(value);
    expect(() => g2Report(p, 'PASSED')).toThrow('needs abandonRoundTripMs');
    g2Judge(p);
    expect(p.passRefusal.codes).toEqual([code]);
    expect(p.passRefusal[list]).toEqual(['abandonRoundTripMs']);
  });
});

describe('the bail path writes its report whatever clean-up does', () => {
  const progress = () => ({ phase: 'idle', samples: [], builds: [], admitted: [] });
  it('writes after a clean-up that succeeds, in that order and with no code', async () => {
    const log = [];
    const p = progress();
    await g2ThenAlways(
      p,
      async () => void log.push('clean-up'),
      () => log.push('report'),
    );
    expect(log).toEqual(['clean-up', 'report']);
    expect(p.failures).toBeUndefined();
  });
  it('still writes when clean-up rejects, with cleanup_threw already recorded', async () => {
    const log = [];
    const p = progress();
    await expect(
      g2ThenAlways(
        p,
        async () => {
          throw new Error('clean-up broke');
        },
        () => log.push([...p.failures]),
      ),
    ).rejects.toThrow('clean-up broke');
    expect(log).toEqual([['cleanup_threw']]);
  });
  it('cleanup_threw is a listed report code and a clean-up failure', () => {
    const p = { ...progress(), promotedPositions: [], phase: 'clean-up' };
    g2Fail(p, 'cleanup_threw');
    expect(g2FailedReport(p).failures).toEqual(['cleanup_threw']);
    expect(p.failurePhase).toBeUndefined();
    p.phase = 'verdict';
    g2Judge(p);
    expect(p.phase).toBe('clean-up');
  });
});

describe('queue order is judged by the server, not by answer arrival', () => {
  const at = (ms) => new Date(Date.UTC(2026, 0, 1, 0, 0, 0, ms)).toISOString();
  const run = (list) =>
    g2ServerOrder(list.map(([position, ms]) => ({ position, createdAt: at(ms) })));
  it('answers that overtook each other are still FIFO when the host started them in order', () => {
    // arrival order 1, 3, 2 with server stamps in queue order
    expect(
      run([
        [1, 10],
        [3, 190],
        [2, 80],
      ]),
    ).toEqual([1, 2, 3]);
  });
  it('a host that started a later position first is reported, whatever the arrival order', () => {
    expect(
      run([
        [1, 10],
        [2, 200],
        [3, 90],
      ]),
    ).toEqual([1, 3, 2]);
  });
  it('equal stamps cannot be ordered and are not counted', () => {
    expect(
      run([
        [2, 50],
        [1, 50],
        [3, 60],
      ]),
    ).toEqual([1, 2, 3]);
  });
  it.each([undefined, null, '', 'soon', 5])('fails on the stamp %s, never passes', (createdAt) => {
    expect(() => g2ServerOrder([{ position: 4, createdAt }])).toThrow('queue position 4');
  });
});

describe('install.sh staging has no default runtime', () => {
  // text checks only: this script changes a real instance and is never executed by a test
  const text = readFileSync(new URL('../../deploy/dev-lab/s8/install.sh', import.meta.url), 'utf8');
  it('takes the staging runtime from TBI_S8_RUNTIME alone', () => {
    expect(text).toContain('    RUNTIME="${TBI_S8_RUNTIME:-}"\n');
    expect(text).not.toContain('qemu-current');
  });
  it('refuses an install without it before anything is changed, and still allows uninstall', () => {
    const refusal = text.indexOf('if [[ -z "$RUNTIME" && "$uninstall" != "--uninstall" ]]; then');
    expect(refusal).toBeGreaterThan(0);
    expect(refusal).toBeLessThan(text.indexOf('sudo '));
  });
});

describe('hidden session losses block PASSED', () => {
  const p = (o) => ({
    instance: 'tbi-s8',
    phase: 'verdict',
    seconds: 1,
    admitted: [],
    builds: [],
    promotedPositions: [],
    samples: [],
    metrics: {
      ...passedRun,
      buildsSucceeded: 2,
      buildsRefused: 0,
      idleStreamEnded: 1,
      heldStreamOpenMs: 400_000,
      heldStreamOk: 1,
      ...o,
    },
  });
  it('failed lease reads are reported; PASSED while the lease stayed proven', () => {
    const report = g2Report(p({ leaseReadFailures: 3 }), 'PASSED');
    expect(report.metrics).toMatchObject({ leaseReadFailures: 3, leaseMaxUnreadMs: 10_000 });
  });
  it('an unread gap of the whole lease refuses PASSED', () => {
    expect(() => g2Report(p({ leaseMaxUnreadMs: 30_000 }), 'PASSED')).toThrow(
      'needs leaseMaxUnreadMs',
    );
  });
  it.each(['lease_unproven', 'lease_expired_end', 'session_vanished', 'end_delete_failed'])(
    '%s is a listed failure that refuses PASSED',
    (code) => {
      const run = p();
      g2Fail(run, code);
      expect(() => g2Report(run, 'PASSED')).toThrow('recorded failure');
      expect(g2FailedReport(run).failures).toEqual([code]);
    },
  );
  it('their counts are reportable metrics', () => {
    const o = { leaseExpiredEnds: 1, sessionsVanished: 1, endDeleteFailures: 1 };
    expect(g2FailedReport(p(o)).metrics).toMatchObject(o);
  });
});
