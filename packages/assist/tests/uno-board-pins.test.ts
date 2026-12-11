/**
 * PLAN-UNO stream B: a pad rating row of a board other than the classic ESP32 reaches the debugger
 * with the board and its pin labels (D13), so the template explanation never calls the pin an
 * ESP32 GPIO; the ESP32 row's finding and template are unchanged.
 */
import { describe, expect, it } from 'vitest';
import type { RatingWarning } from '@tbi-lab/engine';
import {
  EXPLAIN_CONTRACT,
  type FailureInput,
  buildEngineeringContext,
  diagnose,
  mockExplain,
  templateKey,
  templateParams,
  validateResponse,
} from '../src/index.js';
import { Bench, ledLoop } from '../eval/bench.js';

const UNO = 'board.arduino_uno_r3';
const ESP32 = 'board.esp32_devkitc_wroom32';
const row = (model: string, gpio: number): RatingWarning => ({
  component: 'U1',
  model,
  kind: model === UNO ? 'absolute' : 'unrated',
  code: 'gpio_source_current',
  value: 0.0625,
  limit: 0.04,
  gpio,
});

function driveFinding(model: string, gpio: number) {
  const r = buildEngineeringContext({
    ...ledLoop(5, 0.1, 220).input({ run: true }),
    ratings: [row(model, gpio)],
  });
  if (!r.ok) throw new Error('too large');
  const f = diagnose(r.context).find((x) => x.id === 'gpio.drive_current');
  if (!f) throw new Error('no drive finding');
  return { ctx: r.context, f };
}

const has = (k: string) =>
  ['assist.mock.gpio.drive_current', 'assist.mock.gpio.drive_current.board'].includes(k);
// A renderer that shows the key and its params (the app's translate fills them in).
const render = (key: string, p: Record<string, unknown>) => `${key} pins=${String(p.pins ?? '')}`;

describe('assist: board pins as on the board', () => {
  it('an Uno pad row names the board and D13; its template is the board-neutral variant', () => {
    const { ctx, f } = driveFinding(UNO, 13);
    expect(f.facts).toMatchObject({ board: UNO, pinNames: 'D13', gpio: 13 });
    expect(templateKey(f, has)).toBe('assist.mock.gpio.drive_current.board');
    expect(templateParams(f).pins).toBe('D13');
    // The explanation names D13 and still passes the provider validation (D13 is a known id).
    const body = mockExplain(
      { contract: EXPLAIN_CONTRACT, locale: 'en', findings: [f], context: ctx },
      (_k, p) => `Pin ${String(p.pins)} carries too much current.`,
      has,
    );
    expect(body.explanations[0]!.text).toContain('D13');
    expect(validateResponse(body, { findings: [f], context: ctx }).ok).toBe(true);
  });

  it('A0 is named A0 (the Uno pin 14)', () => {
    const { f } = driveFinding(UNO, 14);
    expect(templateParams(f).pins).toBe('A0');
  });

  it('an ESP32 pad row is unchanged: no board facts, GPIO<n>, the ESP32 template', () => {
    const { f } = driveFinding(ESP32, 2);
    expect(f.facts).not.toHaveProperty('board');
    expect(f.facts).not.toHaveProperty('pinNames');
    expect(templateKey(f, has)).toBe('assist.mock.gpio.drive_current');
    expect(render(templateKey(f, has), templateParams(f))).toBe(
      'assist.mock.gpio.drive_current pins=GPIO2',
    );
  });
});

/**
 * Follow-up (Uno GPIO texts): in a project whose board is the Uno, EVERY finding that names MCU
 * pins carries the board and its pin labels (not only pad rating rows), and a family template has
 * a board-neutral `.board` variant. An ESP32 project's findings are unchanged.
 */
describe('assist: every pin finding of an Uno project names the pins as on the board', () => {
  const sensorError = (gpio: number, pad: string): FailureInput => ({
    kind: 'engine',
    error: {
      code: 'sensor_level_undefined',
      components: ['U2'],
      param: pad,
      detail: { pad, gpio, voltage: 2.4, vil: 1.5, vih: 3 },
    },
  });
  function sensorFinding(board: typeof UNO | typeof ESP32, gpio: number, pad: string) {
    const b = new Bench();
    b.add(board);
    const r = buildEngineeringContext(b.input({ failure: sensorError(gpio, pad) }));
    if (!r.ok) throw new Error('too large');
    const f = diagnose(r.context).find((x) => x.id === 'gpio.sensor_level_undefined');
    if (!f) throw new Error('no sensor finding');
    return f;
  }
  const hasSensor = (k: string) =>
    [
      'assist.mock.gpio.sensor_level_undefined',
      'assist.mock.gpio.sensor_level_undefined.board',
    ].includes(k);

  it('an Uno sensor read names D7 and uses the board-neutral template', () => {
    const f = sensorFinding(UNO, 7, 'D7');
    expect(f.pins).toEqual([7]);
    expect(f.facts).toMatchObject({ board: UNO, pinNames: 'D7' });
    expect(templateKey(f, hasSensor)).toBe('assist.mock.gpio.sensor_level_undefined.board');
    expect(templateParams(f).pins).toBe('D7');
  });

  it('an Uno analog pin is A0', () => {
    expect(templateParams(sensorFinding(UNO, 14, 'A0')).pins).toBe('A0');
  });

  it('an ESP32 sensor read is unchanged: GPIO<n>, the ESP32 template, no board facts', () => {
    const f = sensorFinding(ESP32, 18, 'GPIO18');
    expect(f.facts).not.toHaveProperty('board');
    expect(f.facts).not.toHaveProperty('pinNames');
    expect(templateKey(f, hasSensor)).toBe('assist.mock.gpio.sensor_level_undefined');
    expect(templateParams(f).pins).toBe('GPIO18');
  });

  it('a pad finding without its own template falls back to the family’s .board variant', () => {
    const hasFamily = (k: string) =>
      ['assist.mock.family.gpio_drive', 'assist.mock.family.gpio_drive.board'].includes(k);
    const port = (model: string) => {
      const r = buildEngineeringContext({
        ...ledLoop(5, 0.1, 220).input({ run: true }),
        ratings: [
          {
            component: 'U1',
            model,
            kind: model === UNO ? 'absolute' : 'unrated',
            code: 'gpio_contention',
            value: 0.08,
            limit: 0.04,
            gpio: 13,
            otherGpio: 12,
          },
        ],
      });
      if (!r.ok) throw new Error('too large');
      return diagnose(r.context).find((x) => x.id === 'gpio.contention')!;
    };
    const uno = port(UNO);
    expect(templateKey(uno, hasFamily)).toBe('assist.mock.family.gpio_drive.board');
    expect(templateParams(uno).pins).toBe('D13, D12');
    const esp = port(ESP32);
    expect(templateKey(esp, hasFamily)).toBe('assist.mock.family.gpio_drive');
    expect(templateParams(esp).pins).toBe('GPIO13, GPIO12');
  });
});
