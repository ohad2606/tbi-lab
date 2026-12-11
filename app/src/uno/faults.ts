/**
 * Uno fault codes (stable identifiers, never user text) and their texts. The mapping is generic:
 * any code with a `uno.fault.<code>` message is shown with that text; a code without one (a newer
 * host, a typo) gets the safe generic `uno.fault.unknown` text, and the UI shows the code beside it
 * in LTR. Latin tokens inside the sentences (register, pin and function names) are placeholders that
 * we fill with isolated LTR text, so they keep their order inside a Hebrew sentence.
 */
import { isMessageKey, isolateLtr, type MessageKey, type Params } from '../i18n/i18n.js';

/** Every technical token a fault text may use, already isolated (extra params are ignored). */
export const FAULT_TOKENS: Params = {
  aref: isolateLtr('AREF'),
  spi: isolateLtr('SPI'),
  spiTransfer: isolateLtr('SPI.transfer'),
  icr1: isolateLtr('ICR1'),
  i2c: isolateLtr('I2C'),
  wireBegin: isolateLtr('Wire.begin'),
  wireBeginNoAddress: isolateLtr('Wire.begin()'),
  wdtEnable: isolateLtr('wdt_enable'),
  watchdog: isolateLtr('Watchdog'),
  acsr: isolateLtr('ACSR'),
  pinD6: isolateLtr('D6'),
  pinD7: isolateLtr('D7'),
  pinD13: isolateLtr('D13'),
  led: isolateLtr('LED'),
  maxMa: isolateLtr('40 mA'),
  ohm220: isolateLtr('220 Ω'),
};

/** The codes the Uno host emits today (documentation and tests; the mapping below does not need it). */
export const KNOWN_FAULTS = [
  'worker_timeout',
  'worker_crashed',
  'hex_unavailable',
  'hex_malformed_line',
  'hex_bad_checksum',
  'hex_unsupported_record',
  'hex_out_of_range',
  'hex_missing_eof',
  'hex_empty',
  'unknown_request',
  'mcu_not_loaded',
  'mcu_stopped',
  'mcu_image_too_large',
  'mcu_time_in_past',
  'mcu_unknown_pad',
  'mcu_bad_value',
] as const;

export type UnoFaultCode = (typeof KNOWN_FAULTS)[number];

export function faultKey(code: string): MessageKey {
  const key = `uno.fault.${code}`;
  return code && isMessageKey(key) ? key : 'uno.fault.unknown';
}

/** The text of a fault, for any code (never throws, never empty). */
export function faultText(t: (key: MessageKey, params?: Params) => string, code: string): string {
  return t(faultKey(code), FAULT_TOKENS);
}
