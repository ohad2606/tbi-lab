/**
 * PLAN-UNO Phase 7 S1: the Uno run host (ops PRE-BUILD R10, R11, R12) and the dev flag (R1, R13).
 * A fake Worker stands in for packages/mcu's; the real Worker is covered by the Playwright spec.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { faultKey, KNOWN_FAULTS } from '../src/uno/faults.js';
import { unoDevLoader } from '../src/uno/flag.js';
import { UnoSimulation, type UnoWorkerLike } from '../src/uno/unoSimulation.js';
import { SimulationDispatcher } from '../src/sim/dispatch.js';
import { en } from '../src/i18n/messages.en.js';
import { he } from '../src/i18n/messages.he.js';

class FakeWorker implements UnoWorkerLike {
  onmessage: UnoWorkerLike['onmessage'] = null;
  onerror: UnoWorkerLike['onerror'] = null;
  sent: { type: string }[] = [];
  terminated = false;
  postMessage(m: { type: string }) {
    this.sent.push(m);
  }
  terminate() {
    this.terminated = true;
  }
  say(m: unknown) {
    this.onmessage?.({ data: m as never });
  }
}

function make(opts: { hex?: () => Promise<string> } = {}) {
  const workers: FakeWorker[] = [];
  const sim = new UnoSimulation({
    createWorker: () => {
      const w = new FakeWorker();
      workers.push(w);
      return w;
    },
    loadHex: opts.hex ?? (async () => ':00000001FF'),
  });
  return { sim, workers };
}
const flush = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('Uno host lifecycle (R10)', () => {
  it('runs, blinks on D13 edges, freezes on Stop', async () => {
    const { sim, workers } = make();
    void sim.run();
    await flush();
    expect(sim.view.status).toBe('starting');
    expect(workers[0]!.sent[0]).toMatchObject({ type: 'start', hex: ':00000001FF' });
    workers[0]!.say({ type: 'state', state: 'running', timeNs: 0 });
    expect(sim.view.status).toBe('running');
    workers[0]!.say({ type: 'pad', pad: 'D13', drive: 'output-high', timeNs: 1 });
    expect(sim.view.ledOn).toBe(true);
    sim.stop();
    expect(sim.view.status).toBe('stopped');
    workers[0]!.say({ type: 'pad', pad: 'D13', drive: 'output-low', timeNs: 2 }); // in flight
    expect(sim.view.ledOn).toBe(true); // frozen at its last value
    void sim.run();
    await flush();
    expect(sim.view.ledOn).toBe(false); // Run restarts from off
  });

  it('20 Run/Reset cycles use exactly one Worker', async () => {
    const { sim, workers } = make();
    for (let i = 0; i < 20; i++) {
      void sim.run();
      await flush();
      workers[0]!.say({ type: 'state', state: 'running', timeNs: 0 });
      sim.reset();
      sim.stop();
    }
    expect(workers).toHaveLength(1);
    expect(workers[0]!.terminated).toBe(false);
    sim.dispose();
    expect(workers[0]!.terminated).toBe(true);
  });

  it('terminates the Worker and faults worker_timeout when no state arrives in 5 s', async () => {
    const { sim, workers } = make();
    void sim.run();
    await flush();
    await vi.advanceTimersByTimeAsync(4999);
    expect(sim.view.status).toBe('starting');
    await vi.advanceTimersByTimeAsync(2);
    expect(sim.view).toMatchObject({ status: 'failed', fault: 'worker_timeout' });
    expect(workers[0]!.terminated).toBe(true);
    expect(sim.hasWorker).toBe(false);
    // Run works again, with a fresh Worker.
    void sim.run();
    await flush();
    expect(workers).toHaveLength(2);
  });

  it('a state message cancels the timeout', async () => {
    const { sim, workers } = make();
    void sim.run();
    await flush();
    workers[0]!.say({ type: 'state', state: 'running', timeNs: 0 });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(sim.view.status).toBe('running');
  });

  it('Stop while the hex is still loading means it never starts', async () => {
    let release!: (v: string) => void;
    const { sim, workers } = make({ hex: () => new Promise((r) => (release = r)) });
    void sim.run();
    sim.stop();
    release(':00000001FF');
    await flush();
    expect(workers).toHaveLength(0);
    expect(sim.view.status).toBe('stopped');
  });

  it('dispose terminates the Worker and ignores later messages', async () => {
    const { sim, workers } = make();
    void sim.run();
    await flush();
    sim.dispose();
    expect(workers[0]!.terminated).toBe(true);
    await sim.run();
    expect(workers).toHaveLength(1);
  });
});

describe('failure mapping (R11) and no logging (R12)', () => {
  it('maps a worker fault, a crash and a hex load failure to stable codes, never falling back', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const log = vi.spyOn(console, 'log');
    const err = vi.spyOn(console, 'error');
    const warn = vi.spyOn(console, 'warn');
    {
      const { sim, workers } = make();
      void sim.run();
      await flush();
      workers[0]!.say({ type: 'fault', code: 'hex_bad_checksum', timeNs: 0 });
      expect(sim.view).toMatchObject({ status: 'failed', fault: 'hex_bad_checksum' });
      sim.stop(); // Stop always works
      expect(sim.view.status).toBe('stopped');
    }
    {
      const { sim, workers } = make();
      void sim.run();
      await flush();
      workers[0]!.onerror?.({});
      expect(sim.view).toMatchObject({ status: 'failed', fault: 'worker_crashed' });
      expect(workers[0]!.terminated).toBe(true);
    }
    {
      const { sim, workers } = make({ hex: () => Promise.reject(new Error('boom: :100000')) });
      await sim.run();
      expect(sim.view).toMatchObject({ status: 'failed', fault: 'hex_unavailable' });
      expect(workers).toHaveLength(0);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
    for (const spy of [log, err, warn]) expect(spy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('every fault code has a Hebrew and an English text; unknown codes fall back', () => {
    for (const code of KNOWN_FAULTS) {
      const key = faultKey(code);
      expect(en[key]).toBeTruthy();
      expect(he[key]).toBeTruthy();
    }
    expect(faultKey('something_new')).toBe('uno.fault.unknown');
    expect(he['uno.fault.worker_timeout']).toBeTruthy();
  });

  it('new Uno text never says "Arduino" (DEC-56)', () => {
    for (const [k, v] of [...Object.entries(en), ...Object.entries(he)])
      if (/^uno\.(dev|status|led|controls|reset|announce)|^uno\.fault\.(?!mcu_unsupported)/.test(k))
        expect(v, k).not.toMatch(/arduino/i);
  });
});

describe('flag off is exactly today (R1, R13)', () => {
  it('has no loader unless DEV and VITE_UNO_DEV is exactly "1"', () => {
    expect(unoDevLoader()).toBeNull();
    for (const v of ['0', 'true', ' 1', '']) {
      vi.stubEnv('VITE_UNO_DEV', v);
      expect(unoDevLoader()).toBeNull();
    }
    vi.stubEnv('VITE_UNO_DEV', '1');
    expect(unoDevLoader()).not.toBeNull();
    vi.stubEnv('DEV', false); // a production build: the flag is ignored
    expect(unoDevLoader()).toBeNull();
  });

  it('the dispatcher still takes exactly two hosts', () => {
    expect(SimulationDispatcher.length).toBe(2);
  });

  function sources(dir: string): string[] {
    return readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? sources(p) : /\.tsx?$/.test(n) ? [p] : [];
    });
  }
  const root = join(__dirname, '..', 'src');

  it('VITE_UNO_DEV and the hex are each used at one site; the Worker is a plain module Worker', () => {
    const files = sources(root);
    const flagUses = files.filter((f) => readFileSync(f, 'utf8').includes('VITE_UNO_DEV'));
    expect(flagUses.map((f) => f.slice(root.length))).toEqual(['/uno/flag.ts']);
    const hexUses = files.filter((f) => /\.hex\?raw|blink\.hex/.test(readFileSync(f, 'utf8')));
    expect(hexUses.map((f) => f.slice(root.length))).toEqual(['/uno/devHex.ts']);
    const worker = readFileSync(join(root, 'uno/unoWorkerClient.ts'), 'utf8');
    expect(worker).toMatch(/new Worker\(new URL\('\.\/unoWorker\.ts', import\.meta\.url\)/);
    expect(worker).toMatch(/type: 'module'/);
    expect(worker).not.toMatch(/blob:|data:|createObjectURL/);
    // R6: no relative path into packages/mcu/src; the Worker comes from the export subpath.
    for (const f of files) expect(readFileSync(f, 'utf8'), f).not.toMatch(/packages\/mcu\/src/);
    expect(readFileSync(join(root, 'uno/unoWorker.ts'), 'utf8')).toContain(
      "'@tbi-lab/mcu/uno-worker'",
    );
  });
});

describe('Uno run with the student circuit (S2a)', () => {
  it('a document with an Uno board sends start{hex, circuit}; without one it is the S1 start', async () => {
    const { ledOnD13, UnoDoc } = await import('./uno-circuit-doc.js');
    const { sim, workers } = make();
    void sim.run(ledOnD13().d.doc);
    await flush();
    const sent = workers[0]!.sent[0] as {
      type: string;
      hex: string;
      circuit?: { board: string; pins: unknown[] };
    };
    expect(sent).toMatchObject({ type: 'start', hex: ':00000001FF' });
    expect(sent.circuit).toMatchObject({ board: 'board.arduino_uno_r3' });
    expect(sent.circuit!.pins).toHaveLength(1);
    sim.stop();
    const plain = new UnoDoc();
    plain.add('component.resistor');
    void sim.run(plain.doc);
    await flush();
    expect(workers[0]!.sent.at(-1)).toEqual({ type: 'start', hex: ':00000001FF' });
    sim.stop();
    void sim.run();
    await flush();
    expect(workers[0]!.sent.at(-1)).toEqual({ type: 'start', hex: ':00000001FF' });
  });

  it('a document with two boards fails with a circuit code and never starts a Worker', async () => {
    const { UnoDoc } = await import('./uno-circuit-doc.js');
    const d = new UnoDoc();
    d.add('board.arduino_uno_r3');
    d.add('board.arduino_uno_r3');
    const { sim, workers } = make();
    await sim.run(d.doc);
    expect(sim.view).toMatchObject({ status: 'failed', fault: 'circuit_multiple_boards' });
    expect(workers).toHaveLength(0);
    expect(faultKey('circuit_multiple_boards')).toBe('uno.fault.unknown'); // code shown beside it
  });
});
