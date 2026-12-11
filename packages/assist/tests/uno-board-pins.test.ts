/**
 * PLAN-UNO stream B: a pad rating row of a board other than the classic ESP32 reaches the debugger
 * with the board and its pin labels (D13), so the template explanation never calls the pin an
 * ESP32 GPIO; the ESP32 row's finding and template are unchanged.
 */
import { describe, expect, it } from 'vitest';
import type { RatingWarning } from '@tbi-lab/engine';
import {
  EXPLAIN_CONTRACT,
  buildEngineeringContext,
  diagnose,
  mockExplain,
  templateKey,
  templateParams,
  validateResponse,
} from '../src/index.js';
import { ledLoop } from '../eval/bench.js';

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
