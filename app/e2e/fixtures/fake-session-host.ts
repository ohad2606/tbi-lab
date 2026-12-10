/**
 * Fake R2 Session Host for ROUTINE browser tests (Sprint 6). No QEMU.
 *
 * Transport and protocol are the REAL ones: requests are served by runtime/host/http.ts (auth,
 * body limits, SSE, Last-Event-ID resume, 400/409 resume validation), with the real EventLog
 * (bounded, resync markers) and the real validators of `tbi-lab.session/1`. The electrical side
 * is the REAL production engine with the MCU pad attachments. Only the MCU is scripted: the two
 * curated S6 firmware behaviours, advanced in 10 ms simulation steps paced by wall time.
 *
 *   PORT (default 7499). Test controls (never part of the product protocol):
 *     POST /__test/drop-streams          close every connection (clients reconnect)
 *     POST /__test/end-all?reason=R      end every live session with R (e.g. lease_expired)
 *     POST /__test/fail-next-create?status=N   answer the next create with HTTP N
 *     POST /__test/queue?steps=3,2,replaced   TBI-018 s3d-5: script the next creates of a queue-capable
 *                                     client: a number = 202 with that place, `replaced` = 409
 *                                     queue_replaced, `timeout` = 429 queue_timeout, `free_paused` | `queue_full` = 429 with that limit; once the script is
 *                                     used up, creates start as usual. Empty/absent steps: queue off
 *     GET  /__test/queue-state           { polls, cancels, ticketHeaders } of the queue script
 *     POST /__test/capacity?n=N          event-log capacity for new sessions
 *     POST /__test/pause?ms=N            stop emitting for N ms (events pile up server-side)
 *     GET  /__test/sessions              live/terminal counts
 *     POST /__test/lifetime?ms=N         maximum lifetime of new sessions once running (as the
 *                                        real host: reported as `lifetimeMs`, then the session
 *                                        ends `lifetime_exceeded`); without ms: unbounded
 *     POST /__test/reset-builds[?capImages=N]  fresh fake build service (empty store, no
 *                                        records); with N, a store of N images that evicts
 *     POST /__test/idle?ms=N&fail=1      K3-3: new sessions report `idleMs` N (without ms: idle
 *                                        off); with fail=1 presence answers HTTP 500. Resets the
 *                                        presence count. The idle END is scripted with
 *                                        /__test/end-all?reason=idle_timeout
 *     GET  /__test/idle-state            { presences } received since the last /__test/idle
 *   Sprint 14 problem reports (the REAL report store, runtime/host/reports.ts, in a private
 *   temporary directory):
 *     POST /__test/reset-reports         delete every stored report; fresh rate windows
 *     GET  /__test/reports               the stored reports (JSON files), oldest first
 *     POST /__test/fail-next-report?status=N   answer the next report with HTTP N (429 with
 *                                        Retry-After: 120)
 *     POST /__test/hold-reports?ms=N     delay every report request by N ms (0: none)
 *   Sprint 23B/23C owner administration: `/admin/...` (the owner check and the reports) is served
 *   by the REAL Session Host routes in `full` mode (access view); the account administration by
 *   the REAL admin service on ADMIN_PORT (default 7496; the preview proxies `/admin-api` there),
 *   with a fake helper (fake-admin.ts). Every other route is unchanged (no access enforcement for
 *   the routine tests).
 *     POST /__test/reset-admin           fresh registry, helper answering
 *     POST /__test/admin-hold?on=1|0     keep requests unanswered (the 202 path), or release them
 *     POST /__test/admin-owner-unrecorded   the owner's Google id not recorded yet
 *     POST /__test/admin-fill?n=30       Phase C: synthetic authorized testers up to n (cap tests)
 *     POST /__test/admin-history?usage=0|1&audit=0|1   admin app: remove (0) or restore (1) the
 *                                        usage history and the audit view (503 tests)
 *     POST /__test/admin-rich            admin app layout tests: 30 testers with long names, usage
 *                                        for all, 300 audit lines (reset-admin restores the seed)
 *     POST /__test/admin-signups?seed=1|0&mailFail=1|0   TBI-022: the REAL sign-up routes' store,
 *                                        emptied, or one synthetic request per status; the fake
 *                                        mail sender fails (1) or succeeds (0) from now on
 *   Sprint 23C feedback-only release: the same host on REPORTS_PORT (default 7497), whose
 *   `/admin` is the REAL reports mode (TBI_ADMIN_MODE=reports: report routes only, the owner
 *   `e2e-owner` from an owner reference file, every account path 404). The :4175 preview
 *   (VITE_ADMIN_UI=reports) proxies there. Reports are the same store as above.
 */
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { chmodSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { EngineSession, interpretDigitalInput, type DigitalLevel } from '@tbi-lab/engine';
import { FIRMWARE_ARTIFACTS } from '@tbi-lab/domain';
import { createHttpServer } from '../../../runtime/host/http.js';
import { STAND_IN, resetFakeBuildService, startFakeBuildService } from './fake-build-service.js';
import type { Principal } from '../../../runtime/identity/principal.js';
import { verifyTicket } from '../../../runtime/identity/ticket.js';
import { E2E_IDENTITY, E2E_TICKET_KEY } from './identity.js';
import { EventLog } from '../../../runtime/host/eventLog.js';
import {
  validateCommand,
  validateCreate,
  type CreateSessionRequest,
  type SessionCommand,
  type SessionState,
} from '../../../runtime/host/protocol.js';
import type { SessionHost } from '../../../runtime/host/host.js';
import { DEFAULT_REPORTS, REPORT_FILE_RE, ReportStore } from '../../../runtime/host/reports.js';
import { ownedTempDir } from './temp-dirs.js';
import { OWNER_SUBJECT, startFakeAdmin } from './fake-admin.js';
import { OwnerReference } from '../../../runtime/host/owner.js';
import { derivePrincipal } from '../../../runtime/identity/principal.js';
import { TEST_PORTS } from '../../../scripts/test-ports.js';

const PORT = Number(process.env.PORT ?? TEST_PORTS.fake);
const STEP_NS = 10_000_000n;
const REF_GPIO_PROOF = FIRMWARE_ARTIFACTS.find((f) => f.id === 'tbi-gpio-proof')!.sha256;
const REF_BANKS = FIRMWARE_ARTIFACTS.find((f) => f.id === 'tbi-banks')!.sha256;
/**
 * Scripted MCU behaviour by artifact identity: the pinned reference images, and (Sprint 7) the
 * fake build service's stand-in images of the same curated sketches.
 */
const SCRIPT: Record<string, 'gpio-proof' | 'blink' | 'banks' | 'logic-quad' | 'logic-override'> = {
  [REF_GPIO_PROOF]: 'gpio-proof',
  [STAND_IN.gpioProof]: 'gpio-proof',
  [REF_BANKS]: 'banks',
  [STAND_IN.banks]: 'banks',
  // L3: the esp32-logic-quad-and sketch (GPIO18 and GPIO19 driven HIGH in setup()).
  [STAND_IN.logicQuad]: 'logic-quad',
  // Sprint 20 example D: LogicOrOverride.ino (GPIO18 toggled every second, GPIO19 read back).
  [STAND_IN.logicOverride]: 'logic-override',
  // Sprint 25: BlinkTwoPins.ino (TbiGpioProof's pattern without the GPIO5 read) and InputEcho.ino
  // (TbiBanks' sweep and GPIO34 echo without the GPIO35/36/39 reads).
  [STAND_IN.blinkTwoPins]: 'blink',
  [STAND_IN.inputEcho]: 'banks',
};

let capacity = 4096;
let failNextCreate: number | null = null;
// TBI-018 s3d-5: scripted queue answers (see /__test/queue); off by default = today's host.
let queueSteps: string[] = [];
let queueOn = false;
const queueState = { polls: 0, cancels: 0, ticketHeaders: [] as string[] };
let pausedUntil = 0;
/** Alpha (Phase D): the maximum lifetime of new sessions (ms), like the real host; null: none. */
let lifetimeMs: number | null = null;
/** K3-3: the idle limit new sessions report (null: off), and the presence POSTs seen. */
let idleMs: number | null = null;
let failPresence = false;
let presences = 0;

class FakeSession {
  readonly id = randomBytes(16).toString('hex');
  readonly token = randomBytes(24).toString('base64url');
  readonly tokenHash = createHash('sha256').update(this.token).digest('hex');
  readonly log = new EventLog(capacity);
  streams = 0;
  /** Sprint 23B: closers of the attached event streams (the real HostSession has them too). */
  readonly streamClosers = new Set<() => void>();
  emailTag: string | null = null;
  lastActivity = performance.now();
  state: SessionState = 'creating';
  reason: string | null = null;
  private simNs = 0n;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lifetimeTimer: ReturnType<typeof setTimeout> | null = null;
  readonly lifetimeMs = lifetimeMs;
  readonly idleMs = idleMs;
  private engine: EngineSession | null = null;
  private inputs = new Map<number, DigitalLevel>();
  private outputs = new Map<number, 0 | 1>();
  private window = new Map<number, { drive: 0 | 1; level: 0 | 1; transitions: number }>();
  private serial = '';
  private lastElectrical = '';
  private queue: SessionCommand[] = [];
  private lastSeq = 0;
  private accepted: number;
  private applied: number;
  private step = 0;

  constructor(
    readonly req: CreateSessionRequest,
    readonly owner: Principal,
  ) {
    this.accepted = this.applied = req.circuit.projectRevision;
    this.emitState();
    if (!SCRIPT[req.artifact.sha256]) {
      this.end('failed', 'artifact_unknown');
      return;
    }
    this.engine = new EngineSession(req.circuit, { pins: req.attachments });
    const first = this.engine.solve();
    if (!first.ok) {
      this.end('failed', 'electrical_error', first.error);
      return;
    }
    this.to('ready');
  }

  private emitState(detail?: unknown) {
    this.log.append({
      type: 'state',
      simNs: null,
      state: this.state,
      ...(this.reason ? { reason: this.reason as never } : {}),
      ...(detail !== undefined ? { detail } : {}),
    });
  }
  private to(s: SessionState) {
    this.state = s;
    this.emitState();
  }
  end(state: 'ended' | 'failed', reason: string, detail?: unknown) {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    if (this.lifetimeTimer) clearTimeout(this.lifetimeTimer);
    this.lifetimeTimer = null;
    if (this.state === 'running') this.to('stopping');
    this.state = state;
    this.reason = reason;
    this.emitState(detail);
  }
  status() {
    return {
      sessionId: this.id,
      state: this.state,
      reason: this.reason,
      simNs: this.simNs.toString(),
      lastEventSeq: this.log.lastSeq,
      createdAt: new Date().toISOString(),
      endedAt: null,
      lifetimeMs: this.lifetimeMs,
      ...(this.idleMs === null ? {} : { idleMs: this.idleMs }),
      runtime: { pid: null, outcome: null },
      revisions: {
        snapshot: this.req.circuit.projectRevision,
        accepted: this.accepted,
        applied: this.applied,
      },
    };
  }
  run(): { ok: true } | { ok: false; error: string } {
    if (this.state !== 'ready') return { ok: false, error: 'not ready' };
    this.to('running');
    this.solveAndInject();
    this.timer = setInterval(() => this.tick(), 10);
    if (this.lifetimeMs !== null)
      this.lifetimeTimer = setTimeout(
        () => this.end('ended', 'lifetime_exceeded'),
        this.lifetimeMs,
      );
    return { ok: true };
  }
  stop() {
    if (this.state === 'ready') return this.end('ended', 'stopped');
    if (this.state === 'running') this.end('ended', 'stopped');
  }
  terminate(reason = 'terminated') {
    if (this.state === 'ended' || this.state === 'failed') return;
    this.end('ended', reason);
  }
  submit(c: SessionCommand) {
    const reject = (reason: string) => {
      this.log.append({
        type: 'command',
        simNs: this.simNs.toString(),
        commandSeq: c.seq,
        result: 'rejected',
        reason: reason as never,
        ...(c.category === 'mirror' ? { projectRevision: c.projectRevision } : {}),
      });
      return {
        accepted: false,
        reason,
        ...(c.category === 'mirror' ? { revisions: this.status().revisions } : {}),
      };
    };
    if (c.seq <= this.lastSeq) return reject('duplicate');
    this.lastSeq = c.seq;
    if (this.state !== 'running' && this.state !== 'ready') return reject('not_running');
    if (!this.req.circuit.components.some((x) => x.id === c.component))
      return reject('unknown_component');
    if (c.category === 'mirror') {
      if (c.projectRevision < this.accepted) return reject('stale_revision');
      if (c.projectRevision === this.accepted) return reject('duplicate_revision');
      this.accepted = c.projectRevision;
    }
    this.queue.push(c);
    return {
      accepted: true,
      ...(c.category === 'mirror' ? { revisions: this.status().revisions } : {}),
    };
  }

  // ---- scripted MCU + real engine --------------------------------------------------------
  private drive(gpio: number, level: 0 | 1) {
    if (this.outputs.get(gpio) === level) return;
    this.outputs.set(gpio, level);
    const w = this.window.get(gpio);
    this.window.set(gpio, { drive: 1, level, transitions: (w?.transitions ?? 0) + 1 });
    if (this.req.attachments.some((a) => a.gpio === gpio)) {
      this.engine!.setPinMode(gpio, level ? 'output-high' : 'output-low');
      this.solveAndInject();
    }
  }
  private solveAndInject() {
    const out = this.engine!.solve();
    if (!out.ok) return this.end('failed', 'electrical_error', out.error);
    for (const p of out.pins ?? []) {
      if (this.outputs.has(p.gpio)) continue;
      const next = interpretDigitalInput(p.voltage, this.inputs.get(p.gpio) ?? 0);
      if (this.inputs.get(p.gpio) !== next) this.inputs.set(p.gpio, next);
    }
    this.latest = out;
  }
  private latest: ReturnType<EngineSession['solve']> | null = null;
  private firmware() {
    const t = Number(this.simNs / 1_000_000n); // ms
    const script = SCRIPT[this.req.artifact.sha256];
    if (script === 'gpio-proof' || script === 'blink') {
      if (this.step === 0) this.serial += 'TBI-ARDUINO-READY\r\n';
      const phase = t % 800;
      if (phase === 0) this.drive(2, 1);
      if (phase === 200) this.drive(18, 1);
      if (phase === 400) this.drive(2, 0);
      if (phase === 600) {
        this.drive(18, 0);
      }
      if (phase === 790)
        this.serial += script === 'blink' ? 'BLINK\r\n' : `IN=${this.inputs.get(5) ?? 0}\r\n`;
    } else if (SCRIPT[this.req.artifact.sha256] === 'logic-quad') {
      // The sketch's setup(): GPIO18 and GPIO19 outputs, both HIGH; loop() only waits.
      if (this.step === 0) {
        this.drive(18, 1);
        this.drive(19, 1);
        this.serial += '1A=1 1B=1: D1 on; hold the button to light D2\r\n';
      }
    } else if (SCRIPT[this.req.artifact.sha256] === 'logic-override') {
      // The sketch: setup() makes GPIO18 an output (GPIO19 stays an input); loop() toggles GPIO18,
      // reads GPIO19 at once and prints it, then waits one second.
      if (t % 1000 === 0) {
        const a = ((t / 1000) % 2 === 0 ? 1 : 0) as 0 | 1;
        this.drive(18, a);
        const y = this.inputs.get(19) ?? 0;
        this.serial += `A=${a} Y=${y}${!a && y ? ' (switch override)' : ''}\r\n`;
      }
    } else {
      if (this.step === 0) this.serial += 'TBI-BANKS-READY\r\nTBI-BANKS-SWEEP-DONE\r\n';
      if (this.step === 0) this.drive(4, 0);
      const v34 = (this.inputs.get(34) ?? 0) as 0 | 1;
      if (this.outputs.get(4) !== v34) {
        this.drive(4, v34);
        this.serial += `ECHO34=${v34}\r\n`;
      }
    }
  }
  private tick() {
    if (Date.now() < pausedUntil) return;
    if (this.state !== 'running') return;
    this.simNs += STEP_NS;
    for (const c of this.queue.splice(0)) {
      const ack = (result: 'applied' | 'rejected') =>
        this.log.append({
          type: 'command',
          simNs: this.simNs.toString(),
          commandSeq: c.seq,
          result,
          ...(c.category === 'mirror' ? { projectRevision: c.projectRevision } : {}),
        });
      if (c.category === 'mirror') {
        const err = this.engine!.applyControl(c.component, c.control, c.projectRevision);
        if (err) {
          ack('rejected');
          return this.end('failed', 'mirror_failed');
        }
        this.applied = c.projectRevision;
      } else if (this.engine!.setMomentary(c.component, c.action === 'press')) {
        ack('rejected');
        continue;
      }
      ack('applied');
      this.solveAndInject();
    }
    this.firmware();
    this.step++;
    // Publish the window: gpio, then the operating point if it changed, then serial.
    const t = this.simNs.toString();
    if (this.window.size) {
      const changes = [...this.window.entries()]
        .sort(([a], [b]) => a - b)
        .map(([gpio, s]) => ({ gpio, ...s }));
      this.window.clear();
      this.log.append({ type: 'gpio', simNs: t, changes });
    }
    if (this.latest) {
      const json = JSON.stringify(this.latest);
      if (json !== this.lastElectrical) {
        this.lastElectrical = json;
        this.log.append({ type: 'electrical', simNs: t, outcome: this.latest });
      }
    }
    if (this.serial) {
      this.log.append({
        type: 'serial',
        simNs: t,
        data: Buffer.from(this.serial).toString('base64'),
      });
      this.serial = '';
    }
  }
}

const sessions = new Map<string, FakeSession>();
const host = {
  config: { maxRequestBytes: 1024 * 1024 },
  // Like the real host (Sprint 8): a valid run ticket for this principal and artifact, and the
  // session belongs to that principal.
  create(body: unknown, principal: Principal) {
    if (failNextCreate) {
      const status = failNextCreate;
      failNextCreate = null;
      return { ok: false, status, error: 'injected' };
    }
    const v = validateCreate(body);
    if (!v.ok) return { ok: false, status: 400, error: v.error };
    const ticket = verifyTicket(E2E_TICKET_KEY, v.value.ticket);
    if (!ticket || ticket.principal !== principal || ticket.sha256 !== v.value.artifact.sha256)
      return { ok: false, status: 403, error: 'ticket invalid' };
    const s = new FakeSession(v.value, principal);
    sessions.set(s.id, s);
    return { ok: true, value: { session: s } };
  },
  // TBI-018 s3d-2: `POST /sessions` awaits `admitCreate`. Like the real host without an enabled
  // sim adapter (the e2e configuration has none), it is exactly `create`.
  get queueEnabled() {
    return queueOn;
  },
  async admitCreate(
    body: unknown,
    principal: Principal,
    _tag?: unknown,
    opts: { queueCapable?: boolean; ticket?: string | null } = {},
  ) {
    const step = queueOn && opts.queueCapable ? queueSteps.shift() : undefined;
    if (step === undefined) return this.create(body, principal);
    queueState.polls++;
    queueState.ticketHeaders.push(opts.ticket ?? '');
    const limit = (code: string, params = {}) => ({
      code,
      messageKey: `limit.sim.${code}`,
      params,
    });
    if (step === 'replaced')
      return {
        ok: false,
        status: 409,
        error: 'queue_replaced',
        sim: { kind: 'limit', status: 409, limit: limit('queue_replaced') },
      };
    if (step === 'free_paused' || step === 'queue_full')
      return {
        ok: false,
        status: 429,
        error: step,
        sim: { kind: 'limit', status: 429, limit: limit(step) },
      };
    if (step === 'timeout')
      return {
        ok: false,
        status: 429,
        error: 'queue_timeout',
        sim: { kind: 'limit', status: 429, limit: limit('queue_timeout') },
      };
    const position = Number(step);
    return {
      ok: false,
      status: 202,
      error: 'queued',
      sim: {
        kind: 'queued',
        ticket: 'AAAAAAAAAAAAAAAAAAAAAA',
        position,
        pollAfterS: 1,
        limit: limit('queue', { n: position }),
      },
    };
  },
  async cancelQueued() {
    queueState.cancels++;
  },
  get(id: string, token: string | null, principal: Principal) {
    const s = sessions.get(id);
    if (!s || token === null || s.owner !== principal)
      return { ok: false, status: 404, error: 'no such session' };
    const given = createHash('sha256').update(token).digest();
    const want = Buffer.from(s.tokenHash, 'hex');
    if (given.length !== want.length || !timingSafeEqual(given, want))
      return { ok: false, status: 404, error: 'no such session' };
    s.lastActivity = performance.now();
    return { ok: true, value: s };
  },
  command(s: FakeSession, body: unknown) {
    const v = validateCommand(body);
    if (!v.ok) return { ok: false, status: 400, error: v.error };
    return { ok: true, value: s.submit(v.value) };
  },
  presence() {
    presences++;
    if (failPresence) throw new Error('injected');
  },
  async terminate(s: FakeSession) {
    s.terminate();
  },
  // Sprint 23B: live sessions vs the ceiling, for the owner's administration.
  capacity() {
    let live = 0;
    for (const s of sessions.values()) if (s.state !== 'ended' && s.state !== 'failed') live++;
    return { live, max: 6 };
  },
  health() {
    const out: Record<string, number> = {};
    for (const s of sessions.values()) out[s.state] = (out[s.state] ?? 0) + 1;
    return out;
  },
  // Sprint 14: a problem report is associated only with the reporter's own session.
  statusFor(id: string, principal: Principal) {
    const s = sessions.get(id);
    return s && s.owner === principal ? s.status() : null;
  },
};

// Sprint 14: problem reports go to the real store; a reset gives fresh rate windows.
const reportsDir = join(ownedTempDir('tbi-e2e-reports-'), 'reports');
let reportStore = new ReportStore({ ...DEFAULT_REPORTS, dir: reportsDir });
const newInner = () => {
  reportStore = new ReportStore({ ...DEFAULT_REPORTS, dir: reportsDir });
  return createHttpServer(host as unknown as SessionHost, E2E_IDENTITY, reportStore);
};
let inner = newInner();
// Sprint 23B: the owner's administration, on its own server instance (with the access view).
const fakeAdmin = startFakeAdmin(() => host.capacity());
const newAdminInner = () =>
  createHttpServer(host as unknown as SessionHost, E2E_IDENTITY, reportStore, {
    adminMode: 'full',
    access: fakeAdmin.access,
  });
let adminInner = newAdminInner();
// Sprint 23C: the feedback-only mode, owner from a reference file laid out as the operator makes
// it (one principal, mode 0640; owned by this test process instead of root).
const ownerFile = join(ownedTempDir('tbi-e2e-owner-'), 'owner.principal');
writeFileSync(ownerFile, `${derivePrincipal(E2E_IDENTITY, OWNER_SUBJECT)}\n`, { mode: 0o640 });
chmodSync(ownerFile, 0o640);
const ownerRef = new OwnerReference(ownerFile, { uid: process.getuid!(), gid: process.getgid!() });
const newReportsInner = () =>
  createHttpServer(host as unknown as SessionHost, E2E_IDENTITY, reportStore, {
    adminMode: 'reports',
    owner: ownerRef,
  });
let reportsInner = newReportsInner();
let failNextReport: number | null = null;
let holdReportsMs = 0;
const storedReports = () => {
  let names: string[] = [];
  try {
    names = readdirSync(reportsDir).filter((n) => REPORT_FILE_RE.test(n));
  } catch {
    // none yet
  }
  return names
    .map((n) => JSON.parse(readFileSync(join(reportsDir, n), 'utf8')) as { receivedAt: string })
    .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
};

const server = createServer((req: IncomingMessage, res: ServerResponse) => {
  const url = new URL(req.url ?? '/', 'http://fake.invalid');
  if (url.pathname === '/reports' && failNextReport) {
    const status = failNextReport;
    failNextReport = null;
    res.writeHead(status, {
      'content-type': 'application/json',
      ...(status === 429 ? { 'retry-after': '120' } : {}),
    });
    res.end(JSON.stringify({ error: 'injected' }));
    return;
  }
  if (url.pathname === '/reports' && holdReportsMs > 0) {
    setTimeout(() => inner.emit('request', req, res), holdReportsMs);
    return;
  }
  if (url.pathname.startsWith('/admin/')) return adminInner.emit('request', req, res);
  if (!url.pathname.startsWith('/__test/')) return inner.emit('request', req, res);
  const reply = (body: unknown) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  switch (url.pathname) {
    case '/__test/drop-streams':
      reply({ ok: true });
      setTimeout(() => server.closeAllConnections(), 10);
      return;
    case '/__test/end-all':
      for (const s of sessions.values())
        s.terminate(url.searchParams.get('reason') ?? 'terminated');
      return reply({ ok: true });
    case '/__test/queue': {
      const steps = (url.searchParams.get('steps') ?? '').split(',').filter(Boolean);
      queueSteps = steps;
      queueOn = steps.length > 0;
      queueState.polls = 0;
      queueState.cancels = 0;
      queueState.ticketHeaders = [];
      return reply({ ok: true });
    }
    case '/__test/queue-state':
      return reply(queueState);
    case '/__test/fail-next-create':
      failNextCreate = Number(url.searchParams.get('status') ?? 500);
      return reply({ ok: true });
    case '/__test/capacity':
      capacity = Number(url.searchParams.get('n') ?? 4096);
      return reply({ ok: true });
    case '/__test/pause':
      pausedUntil = Date.now() + Number(url.searchParams.get('ms') ?? 0);
      return reply({ ok: true });
    case '/__test/sessions':
      return reply(host.health());
    case '/__test/lifetime':
      lifetimeMs = url.searchParams.has('ms') ? Number(url.searchParams.get('ms')) : null;
      return reply({ ok: true });
    case '/__test/idle':
      idleMs = url.searchParams.has('ms') ? Number(url.searchParams.get('ms')) : null;
      failPresence = url.searchParams.get('fail') === '1';
      presences = 0;
      return reply({ ok: true });
    case '/__test/idle-state':
      return reply({ presences });
    case '/__test/reset-reports':
      rmSync(reportsDir, { recursive: true, force: true });
      inner = newInner();
      adminInner = newAdminInner();
      reportsInner = newReportsInner();
      failNextReport = null;
      holdReportsMs = 0;
      return reply({ ok: true });
    case '/__test/reports':
      return reply(storedReports());
    case '/__test/fail-next-report':
      failNextReport = Number(url.searchParams.get('status') ?? 503);
      return reply({ ok: true });
    case '/__test/hold-reports':
      holdReportsMs = Number(url.searchParams.get('ms') ?? 0);
      return reply({ ok: true });
    case '/__test/reset-admin':
      fakeAdmin.reset();
      adminInner = newAdminInner(); // fresh rate windows
      reportsInner = newReportsInner();
      return reply({ ok: true });
    case '/__test/admin-hold':
      fakeAdmin.hold(url.searchParams.get('on') === '1');
      return reply({ ok: true });
    case '/__test/admin-fill':
      fakeAdmin.fill(Number(url.searchParams.get('n') ?? 30));
      return reply({ ok: true });
    case '/__test/admin-history':
      fakeAdmin.history({
        usage: url.searchParams.get('usage') !== '0',
        audit: url.searchParams.get('audit') !== '0',
      });
      return reply({ ok: true });
    case '/__test/admin-signups':
      void fakeAdmin
        .signups({
          seed: url.searchParams.get('seed') === '1',
          mailFail: url.searchParams.get('mailFail') === '1',
        })
        .then(
          () => reply({ ok: true }),
          () => res.writeHead(500).end(),
        );
      return;
    case '/__test/admin-rich':
      fakeAdmin.rich();
      return reply({ ok: true });
    case '/__test/admin-owner-unrecorded':
      fakeAdmin.ownerUnrecorded();
      return reply({ ok: true });
    case '/__test/reset-builds':
      resetFakeBuildService(
        url.searchParams.has('capImages') ? Number(url.searchParams.get('capImages')) : undefined,
      );
      return reply({ ok: true });
    default:
      res.writeHead(404).end();
  }
});
server.listen(PORT, '127.0.0.1', () => process.stdout.write(`fake session host on ${PORT}\n`));
// Sprint 23C: the dedicated admin service (its gate route /admin-api/*, prefix stripped).
const ADMIN_PORT = Number(process.env.ADMIN_PORT ?? TEST_PORTS.adminService);
createServer((req, res) => fakeAdmin.handle(req, res)).listen(ADMIN_PORT, '127.0.0.1', () =>
  process.stdout.write(`fake admin service on ${ADMIN_PORT}\n`),
);
// Sprint 23C: the feedback-only release's Session Host (its `/admin` in reports mode).
const REPORTS_PORT = Number(process.env.REPORTS_PORT ?? TEST_PORTS.reports);
createServer((req, res) => {
  const path = new URL(req.url ?? '/', 'http://fake.invalid').pathname;
  if (path === '/admin' || path.startsWith('/admin/'))
    return reportsInner.emit('request', req, res);
  server.emit('request', req, res);
}).listen(REPORTS_PORT, '127.0.0.1', () =>
  process.stdout.write(`fake session host (reports mode) on ${REPORTS_PORT}\n`),
);
// Sprint 7: the fake build service beside it (the preview proxies /build there).
const BUILD_PORT = Number(process.env.BUILD_PORT ?? TEST_PORTS.build);
void startFakeBuildService(BUILD_PORT).then(() =>
  process.stdout.write(`fake build service on ${BUILD_PORT}\n`),
);
