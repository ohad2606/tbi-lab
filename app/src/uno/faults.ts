/**
 * Uno fault codes (stable identifiers, never user text) and their message keys. A code this
 * version does not know maps to `uno.fault.unknown`; the UI shows the code beside it, in LTR.
 */
import type { MessageKey } from '../i18n/messages.en.js';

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
] as const;

export type UnoFaultCode = (typeof KNOWN_FAULTS)[number];

export function faultKey(code: string): MessageKey {
  return (
    (KNOWN_FAULTS as readonly string[]).includes(code) ? `uno.fault.${code}` : 'uno.fault.unknown'
  ) as MessageKey;
}
