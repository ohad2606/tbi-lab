/**
 * Presentation of solved values and simulation diagnostics. Formatting only: the numbers
 * themselves come unchanged from the engine.
 */

import {
  CATALOG,
  ESP32_DEVKITC_BOARD,
  boardDef,
  isBoardId,
  type BoardDef,
  type ProjectDocument,
  type UnitId,
} from '@tbi-lab/domain';
import { RATING_UNIT, type EngineError, type RatingWarning } from '@tbi-lab/engine';
import { toEngineering } from '@tbi-lab/domain';
import {
  catalogText,
  isMessageKey,
  isolateLtr,
  numberFormat,
  translate,
  unitSymbol,
  type LocaleInfo,
  type MessageKey,
} from '../i18n/i18n.js';
import type { SimFailure } from './controller.js';
import { simLimitText } from '../runtime/limits.js';

/** Below this magnitude a solved value is displayed as 0 (display resolution, not physics). */
const DISPLAY_FLOOR = 1e-12;

/** A solved value, four significant digits, engineering prefix, always an LTR run. */
/**
 * A logic pin's datasheet name from its terminal id (L3): a package's `a1` is the datasheet's
 * "1A" (terminal ids start with a letter: the session protocol's identifier rule), `vcc` "VCC".
 */
export function datasheetPinName(terminal: string): string {
  const m = /^([a-z])(\d)$/.exec(terminal);
  return (m ? `${m[2]}${m[1]}` : terminal).toUpperCase();
}

export function formatResult(locale: LocaleInfo, value: number, unit: UnitId): string {
  const v = Math.abs(value) < DISPLAY_FLOOR ? 0 : value;
  const { mantissa, prefix } = toEngineering(v);
  const n = numberFormat(locale.code, { maximumSignificantDigits: 4, useGrouping: false }).format(
    mantissa,
  );
  return `${n} ${prefix}${unitSymbol(locale, unit)}`;
}

/**
 * A solved power, same presentation as `formatResult`. Watts are a derived quantity shown by
 * the product only; they are not a stored engineering unit (UnitId stays unchanged).
 */
export function formatPower(locale: LocaleInfo, watts: number): string {
  return formatDerived(locale, watts, 'unit.watt.symbol');
}

/** A derived quantity (not a stored UnitId), same presentation as `formatResult`. */
function formatDerived(locale: LocaleInfo, value: number, symbol: MessageKey): string {
  const v = Math.abs(value) < DISPLAY_FLOOR ? 0 : value;
  const { mantissa, prefix } = toEngineering(v);
  const n = numberFormat(locale.code, { maximumSignificantDigits: 4, useGrouping: false }).format(
    mantissa,
  );
  return `${n} ${prefix}${translate(locale, symbol)}`;
}

/** A PWM frequency (Sprint 15, R4), from its period: `1 kHz`, `50 Hz`. */
export function formatFrequency(locale: LocaleInfo, hertz: number): string {
  return formatDerived(locale, hertz, 'unit.hertz.symbol');
}

/**
 * A servo pulse width (Sprint 15), reported in microseconds and shown in them as servo pulses are
 * specified (1000-2000 us): `1500 µs`, one decimal at most.
 */
export function formatPulseWidth(locale: LocaleInfo, microseconds: number): string {
  const n = numberFormat(locale.code, { maximumFractionDigits: 1, useGrouping: false }).format(
    microseconds,
  );
  return `${n} µ${translate(locale, 'unit.second.symbol')}`;
}

/** A PWM duty cycle (0..1) as a percentage, locale-formatted: `25 %`. */
export function formatDuty(locale: LocaleInfo, duty: number): string {
  const n = numberFormat(locale.code, { maximumFractionDigits: 1, useGrouping: false }).format(
    duty * 100,
  );
  return `${n} ${translate(locale, 'unit.percent.symbol')}`;
}

/** A shaft angle in degrees (Sprint 15, the servo): `90°`, one decimal at most. */
export function formatAngle(locale: LocaleInfo, degrees: number): string {
  const d = Math.round(degrees * 10) / 10;
  const n = numberFormat(locale.code, { maximumFractionDigits: 1, useGrouping: false }).format(
    d === 0 ? 0 : d, // never "-0°"
  );
  return `${n}${translate(locale, 'unit.degree.symbol')}`;
}

type RatingLike = Pick<RatingWarning, 'component' | 'code' | 'value' | 'limit'> &
  Partial<Pick<RatingWarning, 'gpio' | 'otherGpio' | 'channel' | 'kind' | 'unreliable' | 'model'>>;

/**
 * The board a pad row is about, when it is not the classic ESP32 (PLAN-UNO stream B): the engine
 * names a pad row's board type in `model`. Null for the ESP32 and for rows without a board.
 */
export function otherBoard(model: string | undefined): BoardDef | null {
  return model !== undefined && isBoardId(model) && model !== ESP32_DEVKITC_BOARD.id
    ? boardDef(model)
    : null;
}

/**
 * The project's board when it is not the classic ESP32 (PLAN-UNO stream B: the Uno), from the
 * document's components. Null for an ESP32 project and for a project without a board.
 */
export function projectBoard(
  doc: Pick<ProjectDocument, 'components'> | null | undefined,
): BoardDef | null {
  return otherBoard(doc?.components.find((c) => isBoardId(c.type))?.type);
}

/**
 * A pad as the student sees it on the board: the ESP32's `IO<n>` (unchanged), any other board's
 * silkscreen label from its BoardDef (the Uno's `D13`, `A0`).
 */
export function padName(board: BoardDef | null, gpio: number): string {
  if (!board) return `IO${gpio}`;
  return board.pins.find((p) => p.mcuPin === gpio)?.label ?? String(gpio);
}

/**
 * One compact over-stress row: "Current: 62.64 mA (maximum 30 mA)", or for a board pad
 * "IO2 drives HIGH into IO4 driving LOW: 97.4 mA (drive rating 40 mA)". Values and pin names stay
 * LTR technical tokens.
 *
 * PLAN-UNO stream B: a pad row whose limit is a datasheet absolute maximum or a guaranteed
 * (recommended) limit, i.e. `kind` `absolute` / `operating` (a board with per-pin ratings, the
 * Uno), is worded by that kind (`rating.row.<code>.<kind>`), never as the ESP32's "typical drive";
 * the ESP32's pad rows are `unrated` and keep their keys. A port-sum row names its pins.
 */
export function ratingRow(locale: LocaleInfo, w: RatingLike): string {
  const unit = RATING_UNIT[w.code];
  const fmt = (v: number) =>
    unit === 'watt' ? formatPower(locale, v) : formatResult(locale, v, unit);
  const board = otherBoard(w.model);
  const value = w.unreliable
    ? translate(locale, 'rating.value.uncharacterized')
    : isolateLtr(fmt(w.value));
  const limit = isolateLtr(fmt(w.limit));
  if (w.code === 'gpio_port_current' && board && w.channel) {
    const group = /^(IOH|IOL):(.*)$/.exec(w.channel);
    const key = group
      ? `rating.row.gpio_port_current.${group[1] === 'IOH' ? 'source' : 'sink'}`
      : `rating.row.gpio_port_current.${w.channel.toLowerCase()}`;
    if (isMessageKey(key)) {
      const pads = new Set(group ? group[2]!.split(',') : []);
      const pins = board.pins.filter((p) => pads.has(p.mcuPad ?? '')).map((p) => p.label);
      return translate(locale, key, { value, limit, pins: isolateLtr(pins.join(', ')) });
    }
  }
  // Sprint 13 H2: an operating-range row names the limit as the specified operating maximum.
  const kindKey =
    w.gpio !== undefined && (w.kind === 'absolute' || w.kind === 'operating')
      ? `rating.row.${w.code}.${w.kind}`
      : '';
  const operatingKey = `rating.operating.row.${w.code}`;
  const rowKey = isMessageKey(kindKey)
    ? kindKey
    : w.kind !== undefined && w.kind !== 'absolute' && isMessageKey(operatingKey)
      ? operatingKey
      : `rating.row.${w.code}`;
  const row = translate(locale, rowKey as MessageKey, {
    // Sprint 13 P2: an extrapolated pad current is never shown as a value.
    value,
    limit,
    pin: isolateLtr(w.gpio === undefined ? '' : padName(board, w.gpio)),
    other: isolateLtr(w.otherGpio === undefined ? '' : padName(board, w.otherGpio)),
  });
  if (!w.channel) return row;
  // A part's element (an RGB channel, a relay coil): named by its result label.
  const key = `sim.part.current.${w.channel}`;
  const channel = isMessageKey(key) ? translate(locale, key) : w.channel;
  return translate(locale, 'rating.channel', { channel, row });
}

/** Warnings grouped by component, in first-seen order: one summary per part, rows below. */
export function groupByComponent<T extends { component: string }>(warnings: T[]): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const w of warnings) groups.set(w.component, [...(groups.get(w.component) ?? []), w]);
  return [...groups];
}

const list = (ids: string[] | undefined) => isolateLtr((ids ?? []).join(', '));

/** The localized explanation for a failed run. Error codes are the language-neutral truth. */
export function simFailureMessage(
  locale: LocaleInfo,
  failure: SimFailure,
  doc: ProjectDocument | null,
): string {
  const t = (key: MessageKey, params?: Record<string, string>) => translate(locale, key, params);
  if (failure.kind === 'worker') return t(`sim.error.${failure.code}`);
  if (failure.kind === 'mcu') {
    return t(`sim.error.${failure.code}`, {
      components: list(failure.components),
      pins: list((failure.pins ?? []).map((p) => `GPIO${p}`)),
      features: (failure.features ?? []).map((f) => featureName(locale, f)).join(', '),
    });
  }
  if (failure.kind === 'runtime') {
    const limit = failure.limit ? simLimitText(locale, failure.limit) : null;
    // K3-3: session_idle always carries its limit (`sim.limit.session_idle`).
    const code = failure.code === 'session_idle' ? 'session_lost' : failure.code;
    return limit ?? t(`sim.error.runtime.${code}`);
  }
  // `U gpio-interrupt`: level, NMI, SDIO or wake-up; every GPIO interrupt on an older Runtime.
  if (failure.kind === 'unmodelled' && failure.facility === 'interrupt')
    return t('sim.error.unmodelled.interrupt', {
      edges: isolateLtr('RISING, FALLING, CHANGE'),
      mpyEdges: isolateLtr('IRQ_RISING, IRQ_FALLING'),
    });
  if (failure.kind === 'unmodelled')
    return t('sim.error.unmodelled', { feature: featureName(locale, failure.facility) });
  if (failure.kind === 'pwm') {
    const pins = (g: number[] | undefined) => list((g ?? []).map((p) => `GPIO${p}`));
    return t(`sim.error.pwm.${failure.code}`, {
      pins: pins(failure.gpios),
      components: list(failure.components),
      inputs: pins(failure.inputs),
      why: failure.why ? t(`sim.pwm.why.${failure.why}` as MessageKey) : '',
    });
  }
  return engineErrorMessage(locale, failure.error, doc);
}

/**
 * A structured explanation for errors that are a known unsupported configuration rather than a
 * solver failure: a short title, the explanation, and what to do. Others have only a body.
 */
export function engineErrorParts(
  locale: LocaleInfo,
  error: EngineError,
  doc: ProjectDocument | null,
): { title?: string; body: string; hint?: string } {
  if (error.code === 'psu_parallel') {
    const supplies = new Intl.ListFormat(locale.code, { type: 'conjunction' }).format(
      (error.components ?? []).map((id) => isolateLtr(id)),
    );
    return {
      title: translate(locale, 'sim.error.psu_parallel.title'),
      body: translate(locale, 'sim.error.psu_parallel', { supplies }),
      hint: translate(locale, 'sim.error.psu_parallel.hint'),
    };
  }
  return { body: engineErrorMessage(locale, error, doc) };
}

export function engineErrorMessage(
  locale: LocaleInfo,
  error: EngineError,
  doc: ProjectDocument | null,
): string {
  const t = (key: MessageKey, params?: Record<string, string>) => translate(locale, key, params);
  const components = list(error.components);
  switch (error.code) {
    case 'floating_circuit':
      return error.outputOffSupplies?.length
        ? t('sim.error.floating_output_off', {
            components,
            supplies: list(error.outputOffSupplies),
          })
        : t('sim.error.floating_circuit', { components });
    case 'invalid_parameter': {
      const c = doc?.components.find((x) => x.id === error.components?.[0]);
      const def = c ? CATALOG[c.type].params.find((p) => p.key === error.param) : undefined;
      const param = def ? catalogText(locale, def.labelKey) : (error.param ?? '');
      // Sprint 25: a value outside the part's standard table (the PTV09A's 1-2-5 resistances).
      const d = error.detail as { reason?: string; value?: number; values?: number[] } | undefined;
      if (d?.reason === 'not_standard' && def?.kind === 'quantity')
        return t('sim.error.invalid_parameter.not_standard', {
          components,
          param,
          value: isolateLtr(formatResult(locale, d.value ?? 0, def.unit)),
          values: (d.values ?? [])
            .map((v) => isolateLtr(formatResult(locale, v, def.unit)))
            .join(', '),
        });
      return t('sim.error.invalid_parameter', { components, param });
    }
    case 'circuit_too_large': {
      const d = (error.detail ?? {}) as { limit?: number; actual?: number };
      return t('sim.error.circuit_too_large', {
        limit: String(d.limit ?? ''),
        actual: String(d.actual ?? ''),
      });
    }
    // Sprint 25: I2C phases no simulated part can answer honestly (the run stops).
    case 'i2c_clock_exceeded': {
      const d = (error.detail ?? {}) as { hz?: number; max?: number };
      const hz = (v: number | undefined) =>
        typeof v === 'number'
          ? isolateLtr(
              `${new Intl.NumberFormat(locale.code, { maximumFractionDigits: 1 }).format(v / 1000)} kHz`,
            )
          : '';
      return t('sim.error.i2c_clock_exceeded', { components, hz: hz(d.hz), max: hz(d.max) });
    }
    // Sprint 25 closure: a sensor response that would leave a read input between the thresholds.
    case 'sensor_level_undefined': {
      const d = (error.detail ?? {}) as {
        /** The Uno bench names the pad by its silkscreen label (D7, A0); the ESP32 host by GPIO. */
        pad?: string;
        gpio?: number;
        voltage?: number;
        vil?: number;
        vih?: number;
      };
      const V = (v: number | undefined) =>
        typeof v === 'number' ? formatResult(locale, v, 'volt') : '';
      return t('sim.error.sensor_level_undefined', {
        components,
        pins: isolateLtr(typeof d.pad === 'string' ? d.pad : `GPIO${d.gpio ?? ''}`),
        voltage: isolateLtr(V(d.voltage)),
        vil: isolateLtr(`V_IL ${V(d.vil)}`),
        vih: isolateLtr(`V_IH ${V(d.vih)}`),
      });
    }
    case 'i2c_read_unsupported':
      return t('sim.error.i2c_read_unsupported', { components });
    // Sprint 25: the firmware read an ESP32 input with no defensible level (Runtime v5).
    case 'gpio_input_undefined': {
      const d = (error.detail ?? {}) as {
        inputs?: { gpio: number; cause: string; voltage?: number }[];
        vil?: number;
        vih?: number;
        watchAll?: boolean;
      };
      const V = (v: number | undefined) =>
        typeof v === 'number' ? formatResult(locale, v, 'volt') : '';
      // Sprint 25 closure: one sentence per cause (and per voltage in the band), each naming only
      // its own pins; never the first pin's cause for all of them.
      const groups = new Map<string, { gpio: number; cause: string; voltage?: number }[]>();
      for (const i of d.inputs ?? []) {
        // Unresolved reads: every non-band pin shares the one "could not tell" sentence.
        const cause = d.watchAll && i.cause !== 'between_thresholds' ? 'unresolved' : i.cause;
        const g = `${cause}|${i.cause === 'between_thresholds' ? (i.voltage ?? '') : ''}`;
        groups.set(g, [...(groups.get(g) ?? []), i]);
      }
      if (!groups.size) groups.set('floating|', []);
      return [...groups.values()]
        .map((inputs) => {
          const first = inputs[0];
          // Review H2: when the program's reads could not be told, it is not known that it read
          // this pin.
          const key =
            d.watchAll && first?.cause !== 'between_thresholds'
              ? 'sim.error.gpio_input_undefined.unresolved'
              : `sim.error.gpio_input_undefined.${first?.cause ?? 'floating'}`;
          return t(isMessageKey(key) ? key : 'sim.error.gpio_input_undefined.floating', {
            pins: isolateLtr(inputs.map((i) => `GPIO${i.gpio}`).join(', ')),
            voltage: isolateLtr(V(first?.voltage)),
            vil: isolateLtr(`V_IL ${V(d.vil)}`),
            vih: isolateLtr(`V_IH ${V(d.vih)}`),
          });
        })
        .join(' ');
    }
    // Sprint 22 review 3: a constant-voltage supply the circuit would push current back into.
    case 'psu_sinking': {
      const v = (error.detail as { value?: number } | undefined)?.value;
      return t('sim.error.psu_sinking', {
        components,
        current: typeof v === 'number' ? formatResult(locale, v, 'ampere') : '',
      });
    }
    case 'psu_parallel': {
      const p = engineErrorParts(locale, error, doc);
      return [p.title, p.body, p.hint].join(' ');
    }
    // Sprint 19B (logic L1): the pin, supply and load the refusal is about, in the message.
    // Sprint 21 adds the four guarantee-bound refusals (the last four labels).
    case 'logic_input_floating':
    case 'logic_supply_missing':
    case 'logic_supply_uncharacterized':
    case 'logic_output_uncharacterized':
    case 'logic_feedback_unsupported':
    case 'logic_unknown_state':
    case 'logic_unpowered_uncharacterized':
    case 'logic_input_undefined':
    case 'logic_input_out_of_range':
    case 'logic_supply_undriven':
    case 'logic_supply_current_uncharacterized':
    case 'logic_input_leakage_uncharacterized':
    case 'logic_input_not_guaranteed':
    case 'logic_supply_not_guaranteed':
    case 'logic_bound_not_established':
    case 'logic_mcu_input_not_guaranteed':
    case 'logic_mcu_output_uncharacterized':
    case 'logic_mcu_pull_uncharacterized': {
      const d = (error.detail ?? {}) as {
        vcc?: number;
        value?: number;
        limit?: number;
        part?: string;
        vih?: number;
        vil?: number;
        pads?: number[];
        worst?: number;
        causes?: string[];
        condition?: string;
        range?: [number, number];
        iiVcc?: [number, number];
        level?: string;
        reason?: string;
        role?: string;
        reverse?: boolean;
        check?: string;
        forcedV?: number;
        board?: string;
        padVoh?: number;
      };
      const V = (v: number | undefined) =>
        typeof v === 'number' ? formatResult(locale, v, 'volt') : '';
      // PLAN-UNO stream B: a board other than the ESP32 (engine `detail.board`) names its pins
      // as on the board (D2, A0) and is worded by its `.board` variant, never as an ESP32 GPIO.
      const board = otherBoard(d.board);
      const gpioName = (g: number) => (board ? padName(board, g) : `GPIO${g}`);
      const pin = error.param?.startsWith('gpio')
        ? isolateLtr(gpioName(Number(error.param.slice(4))))
        : isolateLtr(datasheetPinName(error.param ?? ''));
      // L3: a device whose datasheet rows differ from the single gates' words them itself
      // (`sim.error.<code>.<part>`), never with another device's figures.
      // Sprint 20: an input held only by ESP32 pads in input mode names them first.
      // Sprint 21: an ESP32 output whose guaranteed V_OH does not reach the gate's V_IH, and a
      // supply's current limit, have their own wording.
      const own =
        error.code === 'logic_input_floating' && d.pads?.length
          ? d.pads.length > 1
            ? 'sim.error.logic_input_floating.mcu_inputs'
            : 'sim.error.logic_input_floating.mcu_input'
          : (error.code === 'logic_input_undefined' && d.pads?.length) ||
              // Review item 14: the ESP32-HIGH wording only for a HIGH input.
              (error.code === 'logic_input_not_guaranteed' &&
                d.level === 'high' &&
                d.causes?.includes('esp32_voh'))
            ? `sim.error.${error.code}.mcu_high`
            : error.code === 'logic_mcu_input_not_guaranteed' &&
                (d.level === 'undefined' || d.level === 'low')
              ? `sim.error.logic_mcu_input_not_guaranteed.${d.level}`
              : error.code === 'logic_mcu_pull_uncharacterized' && d.role === 'reads'
                ? 'sim.error.logic_mcu_pull_uncharacterized.reads'
                : error.code === 'logic_output_uncharacterized' && typeof d.forcedV === 'number'
                  ? 'sim.error.logic_output_uncharacterized.forced'
                  : error.code === 'logic_output_uncharacterized' && d.reverse
                    ? 'sim.error.logic_output_uncharacterized.reverse'
                    : error.code === 'logic_supply_not_guaranteed' &&
                        (error.param === 'limit' || error.param === 'sink')
                      ? `sim.error.logic_supply_not_guaranteed.${error.param}`
                      : error.code === 'logic_supply_current_uncharacterized' &&
                          d.condition === 'loaded'
                        ? 'sim.error.logic_supply_current_uncharacterized.loaded'
                        : error.code === 'logic_input_leakage_uncharacterized' &&
                            d.check === 'limit'
                          ? 'sim.error.logic_input_leakage_uncharacterized.limit'
                          : error.code === 'logic_supply_current_uncharacterized' &&
                              d.check === 'limit'
                            ? `sim.error.logic_supply_current_uncharacterized.${
                                error.param && error.param !== 'vcc' ? 'limit_input' : 'limit'
                              }${d.part === 'SN74LVC08A' || d.part === 'SN74LVC1G86' ? `.${d.part.toLowerCase()}` : ''}`
                            : `sim.error.${error.code}.${(d.part ?? '').toLowerCase()}`;
      const why = `sim.bound.notEstablished.${d.reason ?? ''}`;
      const causes = (d.causes ?? [])
        .map((c) => `sim.bound.cause.${c}`)
        .filter(isMessageKey)
        .map((k) => t(k));
      const reason = `sim.bound.reason.${d.condition ?? ''}`;
      const range = (r: [number, number] | undefined) =>
        r ? isolateLtr(r[0] === r[1] ? `V_CC = ${V(r[0])}` : `${V(r[0])} – ${V(r[1])}`) : '';
      const base: MessageKey = isMessageKey(own) ? own : `sim.error.${error.code}`;
      const boardKey = `${base}.board`;
      return t(board && isMessageKey(boardKey) ? boardKey : base, {
        components,
        pin,
        pads: list((d.pads ?? []).map(gpioName)),
        voh: typeof d.padVoh === 'number' ? isolateLtr(`V_OH ≥ ${V(d.padVoh)}`) : '',
        // Each label with its value as ONE LTR run (never reordered or mirrored in RTL).
        vih: typeof d.vih === 'number' ? isolateLtr(`V_IH ${V(d.vih)}`) : '',
        vil: typeof d.vil === 'number' ? isolateLtr(`V_IL ${V(d.vil)}`) : '',
        vccEq: typeof d.vcc === 'number' ? isolateLtr(`V_CC = ${V(d.vcc)}`) : '',
        supply: V(d.vcc),
        current: typeof d.value === 'number' ? formatResult(locale, d.value, 'ampere') : '',
        limit: typeof d.limit === 'number' ? formatResult(locale, d.limit, 'ampere') : '',
        // L3: an input voltage the refusal is about.
        voltage:
          typeof d.value === 'number' &&
          (error.code === 'logic_input_undefined' ||
            error.code === 'logic_input_out_of_range' ||
            error.code === 'logic_input_not_guaranteed' ||
            error.code === 'logic_mcu_input_not_guaranteed')
            ? formatResult(locale, d.value, 'volt')
            : '',
        // Sprint 21: the bounds' worst value, causes, the row and the comparison.
        worst: V(d.worst),
        forced: V(d.forcedV),
        causes: new Intl.ListFormat(locale.code, { type: 'conjunction' }).format(causes),
        reason: isMessageKey(reason) ? t(reason) : isMessageKey(why) ? t(why) : '',
        range: range(d.range),
        iiVcc: range(d.iiVcc),
        level: d.level === 'high' ? 'HIGH' : d.level === 'low' ? 'LOW' : '',
        cmp:
          d.level === 'high' && typeof d.vih === 'number'
            ? t('sim.bound.cmp.high', { th: isolateLtr(`V_IH ${V(d.vih)}`) })
            : d.level === 'low' && typeof d.vil === 'number'
              ? t('sim.bound.cmp.low', { th: isolateLtr(`V_IL ${V(d.vil)}`) })
              : '',
      });
    }
    default:
      return t(`sim.error.${error.code}`, { components });
  }
}

/** Localized name of a firmware feature the simulator does not model (build feature report). */
export function featureName(locale: LocaleInfo, feature: string): string {
  if (feature.startsWith('library:'))
    return translate(locale, 'build.feature.library', { name: isolateLtr(feature.slice(8)) });
  const key = `build.feature.${feature}`;
  return isMessageKey(key) ? translate(locale, key) : isolateLtr(feature);
}
