/**
 * BETA-G1: owner alerts for the intake's own global caps (TBI_SIGNUP_NOTIFY=summary). Real intake
 * and limits, temp dirs under the private TMPDIR, fake clock, fake Telegram; no network.
 */
import { chmodSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sign } from '../signup/hmac.js';
import { startIntake, type RunningIntake } from '../signup/intake-server.js';
import type { FetchLike } from '../signup/notify.js';
import { parseQuiet } from '../signup/quietHours.js';
import { PendingStore, StoreError } from '../signup/store.js';
import { CapLatch, NOTIFY_STATE_FILE, SEND_RETRY_MS } from '../signup/summaryNotify.js';

const MIN = 60_000;
const H = 3_600_000;
/** 12:00 and 23:30 in Israel (UTC+2) on 2026-11-23. */
const NOON = Date.parse('2026-11-23T10:00:00Z');
const NIGHT = Date.parse('2026-11-23T21:30:00Z');
const MORNING = Date.parse('2026-11-24T06:00:00Z');

const TEXT = {
  web: 'the web sign-up global limit was reached',
  full: 'the web sign-up store is full',
  verify: 'the global email verification limit was reached',
  resend: 'the global verification resend limit was reached',
  signed: 'the signed sign-up global limit was reached',
  signedFull: 'the sign-up store is full',
} as const;
type Cap = keyof typeof TEXT;
const CAPS = Object.keys(TEXT) as Cap[];

const roots: string[] = [];
const running: RunningIntake[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const r of running.splice(0)) await r.close();
  for (const d of roots.splice(0)) rmSync(d, { recursive: true, force: true });
});

async function up(o: { start?: number; notify?: boolean; root?: string } = {}) {
  let root = o.root;
  if (!root) {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'tbi-cap-')));
    chmodSync(root, 0o700);
    roots.push(root);
    writeFileSync(join(root, 'h'), 's'.repeat(40), { mode: 0o600 });
    writeFileSync(join(root, 't'), `123456:${'A'.repeat(30)}`, { mode: 0o600 });
  }
  const clock = { t: o.start ?? NOON, fail: false };
  const texts: string[] = [];
  const logs: string[] = [];
  const fetch: FetchLike = async (_u, i) => {
    if (clock.fail) return { ok: false, status: 500 };
    texts.push((JSON.parse(i.body) as { text: string }).text);
    return { ok: true, status: 200 };
  };
  const r = await startIntake(
    {
      ...(o.notify === false ? {} : { notify: 'summary' as const }),
      dir: join(root, 'p'),
      hmacFile: join(root, 'h'),
      tokenFile: join(root, 't'),
      chatId: '1',
      adminLink: 'https://admin.example.com/',
      host: '127.0.0.1',
      port: 0,
      sourceHeader: 'x-forwarded-for',
      quiet: parseQuiet('23:00-08:00'),
      web: { origins: ['https://site.example.com'] },
      verify: true,
    },
    { fetch, log: (l) => logs.push(l), now: () => clock.t },
  );
  running.push(r);
  let seq = 0;
  const src = () => `198.51.100.${++seq}`;
  const formToken = (s: string) => {
    const f = r.intake.issueWebToken(s);
    if (f.status !== 200) throw new Error(`token ${f.status}`);
    return f.token;
  };
  const json = (x: unknown) => Buffer.from(JSON.stringify(x));
  const web = async (s: string) => {
    const token = formToken(s);
    const body = {
      name: 'Tester',
      email: `tester${++seq}@example.com`,
      role: 'Student',
      lang: 'en',
      consent: true,
      heardFrom: 'friend',
      token,
      website: '',
    };
    clock.t += 4000; // past the minimum fill time; set back afterwards
    const out = await r.intake.submitWeb(s, json(body));
    clock.t -= 4000;
    return out;
  };
  const verify = (s: string) => {
    const exp = Math.floor(clock.t / 1000) + 3600;
    const token = `v1.${'0'.repeat(26)}.1.${exp}.${'a'.repeat(22)}.${'b'.repeat(43)}`;
    return r.intake.submitVerify(s, json({ token }));
  };
  const resend = async (s: string) => {
    const token = formToken(s);
    clock.t += 4000;
    const out = await r.intake.submitResend(
      s,
      json({ email: 'nobody@example.com', token, website: '' }),
    );
    clock.t -= 4000;
    return out;
  };
  /** The signed route (Apps Script forwarder): a correctly signed post, or junk. */
  const signed = (s: string, good = true) => {
    const body = json({
      name: 'Tester',
      email: `tester${++seq}@example.com`,
      role: 'Student',
      lang: 'en',
      consent: true,
    });
    const timestamp = Math.floor(clock.t / 1000);
    const nonce = `nonce-${String(++seq).padStart(20, '0')}`;
    const signature = sign(Buffer.from((good ? 's' : 'x').repeat(40)), timestamp, nonce, body);
    return r.intake.submit(
      s,
      {
        'x-tbi-timestamp': String(timestamp),
        'x-tbi-nonce': nonce,
        'x-tbi-signature': signature,
      },
      body,
    );
  };
  /** Drives one condition until it is hit (twice more, to show it alerts once). */
  const hit: Record<Cap, () => Promise<void>> = {
    web: async () => {
      let refused = 0;
      for (let i = 0; i < 210 && refused < 3; i++) if ((await web(src())).status === 429) refused++;
      expect(refused).toBe(3);
    },
    full: async () => {
      const spy = vi
        .spyOn(PendingStore.prototype, 'createIfNew')
        .mockRejectedValue(new StoreError('full'));
      for (let i = 0; i < 3; i++) expect((await web(src())).status).toBe(503);
      spy.mockRestore();
    },
    verify: async () => {
      let refused = 0;
      for (let i = 0; i < 310 && refused < 3; i++)
        if ((await verify(src())).status === 429) refused++;
      expect(refused).toBe(3);
    },
    resend: async () => {
      let refused = 0;
      for (let i = 0; i < 110 && refused < 3; i++)
        if ((await resend(src())).status === 429) refused++;
      expect(refused).toBe(3);
    },
    signed: async () => {
      let refused = 0;
      for (let i = 0; i < 210 && refused < 3; i++)
        if ((await signed(src())).status === 429) refused++;
      expect(refused).toBe(3);
    },
    signedFull: async () => {
      const spy = vi
        .spyOn(PendingStore.prototype, 'createIfNew')
        .mockRejectedValue(new StoreError('full'));
      for (let i = 0; i < 3; i++) expect((await signed(src())).status).toBe(503);
      spy.mockRestore();
    },
  };
  /** A pass at time `t`; returns the cap alerts sent so far. */
  const tick = async (t = clock.t) => {
    clock.t = t;
    await r.intake.settled();
    await r.summary?.tick();
    return alerts();
  };
  const alerts = () => texts.filter((x) => Object.values(TEXT).some((c) => x.includes(c)));
  return { r, root, clock, texts, logs, hit, web, verify, resend, signed, tick, alerts };
}

describe('global cap alerts', () => {
  it.each(CAPS)('%s: exactly one fixed-text alert per day, again the next day', async (cap) => {
    const a = await up();
    await a.tick(); // the start-up pass
    await a.hit[cap]();
    expect(await a.tick()).toHaveLength(1);
    expect(a.alerts()[0]).toMatch(
      new RegExp(`^TBI Lab alert \\(2026-11-23\\): ${TEXT[cap]}[a-z ;-]*\\.$`),
    );
    a.clock.t = NOON + 2 * H; // the hourly window has passed: hit again the same day
    await a.hit[cap]();
    expect(await a.tick()).toHaveLength(1);
    a.clock.t = NOON + 24 * H;
    await a.hit[cap]();
    expect(await a.tick()).toHaveLength(2);
    expect(a.alerts()[1]).toContain('(2026-11-24)');
    // No address, IP, id or count of any kind besides the condition day.
    for (const x of a.alerts()) expect(x.replace(/2026-11-2[34]/, '')).not.toMatch(/[\d@]/);
  });

  it('hit at 23:30: nothing in quiet hours, sent at 08:00 with the condition day', async () => {
    const a = await up({ start: NIGHT });
    await a.hit.verify();
    expect(await a.tick()).toEqual([]);
    expect(await a.tick(MORNING - MIN)).toEqual([]);
    expect(await a.tick(MORNING)).toEqual([
      expect.stringContaining(`(2026-11-23): ${TEXT.verify}`),
    ]);
    expect(await a.tick(MORNING + H)).toHaveLength(1);
  });

  it('restart: a stored alert survives, a sent one is not repeated', async () => {
    const a = await up({ start: NIGHT });
    await a.hit.resend();
    await a.tick();
    await a.r.close();
    running.splice(0);
    const b = await up({ start: MORNING, root: a.root });
    expect(await b.tick()).toHaveLength(1);
    await b.r.close();
    running.splice(0);
    const c = await up({ start: MORNING + H, root: a.root });
    expect(await c.tick()).toEqual([]);
    await c.hit.resend(); // a new condition day: one more
    expect(await c.tick()).toHaveLength(1);
  });

  it('a failed send is retried after the existing backoff, once', async () => {
    const a = await up();
    await a.tick();
    await a.hit.full();
    a.clock.fail = true;
    expect(await a.tick()).toEqual([]);
    a.clock.fail = false;
    expect(await a.tick(NOON + SEND_RETRY_MS - 1)).toEqual([]);
    expect(await a.tick(NOON + SEND_RETRY_MS)).toHaveLength(1);
    expect(await a.tick(NOON + 2 * SEND_RETRY_MS)).toHaveLength(1);
    expect(a.logs).toContain('signup: summary send failed (http_500)');
  });

  it('many per-source 429s and other store failures: no alert', async () => {
    const a = await up();
    for (const f of [a.web, a.verify, a.resend]) {
      let refused = 0;
      for (let i = 0; i < 40; i++) {
        try {
          if ((await f('203.0.113.7')).status === 429) refused++;
        } catch {
          refused++; // the form-token route's own per-source limit
        }
      }
      expect(refused).toBeGreaterThan(20);
    }
    vi.spyOn(PendingStore.prototype, 'createIfNew').mockRejectedValue(new StoreError('corrupt'));
    expect((await a.web('203.0.113.8')).status).toBe(503);
    expect(await a.tick()).toEqual([]);
  });

  it('signed route: unsigned floods and the per-source limit never alert', async () => {
    const a = await up();
    for (let i = 0; i < 260; i++)
      expect((await a.signed(`192.0.2.${i % 250}`, false)).status).toBe(401);
    let refused = 0;
    for (let i = 0; i < 60; i++)
      if ((await a.signed('203.0.113.9', false)).status === 429) refused++;
    expect(refused).toBe(30);
    vi.spyOn(PendingStore.prototype, 'createIfNew').mockRejectedValue(new StoreError('corrupt'));
    expect((await a.signed('203.0.113.10')).status).toBe(503);
    expect(await a.tick()).toEqual([]);
  });

  it('a failing alert latch never changes the signed answer', async () => {
    const a = await up();
    vi.spyOn(CapLatch.prototype, 'note').mockImplementation(() => {
      throw new Error('boom_latch');
    });
    await a.hit.signed();
    a.clock.t += 2 * H;
    await a.hit.signedFull();
    expect(a.logs).toContain('signup: cap alert failed (boom_latch)');
  });

  it('a state file written before the signed caps existed is read, not reset', async () => {
    const a = await up();
    const day = '2026-11-23';
    writeFileSync(
      join(a.root, 'p', NOTIFY_STATE_FILE),
      JSON.stringify({
        v: 1,
        sent: { webCap: { day, n: 1 }, summary: { day, n: 1 } },
        done: { webCap: day },
        pending: { webCap: [], webFull: [day] },
        paused: false,
        failures: 0,
        retryAt: 0,
      }),
      { mode: 0o600 },
    );
    expect(await a.tick()).toEqual([expect.stringContaining(TEXT.full)]);
    await a.hit.signedFull();
    expect(await a.tick()).toHaveLength(2);
    expect(a.logs.join('\n')).not.toContain('summary state invalid');
  });

  it('TBI_SIGNUP_NOTIFY unset: nothing is sent for any cap', async () => {
    const a = await up({ notify: false });
    for (const cap of CAPS) {
      a.clock.t += 2 * H; // `full` needs an open web global limit
      await a.hit[cap]();
    }
    await a.tick();
    expect(a.r.summary).toBeNull();
    expect(a.alerts()).toEqual([]);
  });
});
