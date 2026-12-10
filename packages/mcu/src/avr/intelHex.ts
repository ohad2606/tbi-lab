/** Intel HEX -> flash image. A corrupt or unexpected file is refused: it must never run. */

export type HexErrorCode =
  | 'hex_malformed_line'
  | 'hex_bad_checksum'
  | 'hex_unsupported_record'
  | 'hex_out_of_range'
  | 'hex_missing_eof'
  | 'hex_empty';

export class HexError extends Error {
  constructor(
    readonly code: HexErrorCode,
    readonly line: number,
  ) {
    super(`${code} (line ${line})`);
    this.name = 'HexError';
  }
}

/**
 * Parse an Intel HEX text into `flashBytes` bytes (unwritten bytes are 0xFF, as erased flash).
 * Only data (00) and end-of-file (01) records are accepted: that is all `arduino-cli` emits for
 * an ATmega328P (32 KB, 16-bit addresses).
 */
export function parseIntelHex(text: string, flashBytes: number): Uint8Array {
  const image = new Uint8Array(flashBytes).fill(0xff);
  let written = 0;
  let sawEof = false;
  const lines = text.split(/\r?\n/);
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n]!.trim();
    if (line === '') continue;
    if (sawEof || !/^:([0-9a-fA-F]{2}){5,}$/.test(line))
      throw new HexError('hex_malformed_line', n + 1);
    const bytes: number[] = [];
    for (let i = 1; i < line.length; i += 2) bytes.push(parseInt(line.slice(i, i + 2), 16));
    const length = bytes[0]!;
    if (bytes.length !== length + 5) throw new HexError('hex_malformed_line', n + 1);
    if (bytes.reduce((sum, b) => (sum + b) & 0xff, 0) !== 0)
      throw new HexError('hex_bad_checksum', n + 1);
    const address = (bytes[1]! << 8) | bytes[2]!;
    const type = bytes[3]!;
    if (type === 1) sawEof = true;
    else if (type !== 0) throw new HexError('hex_unsupported_record', n + 1);
    else {
      if (address + length > flashBytes) throw new HexError('hex_out_of_range', n + 1);
      image.set(bytes.slice(4, 4 + length), address);
      written += length;
    }
  }
  if (!sawEof) throw new HexError('hex_missing_eof', lines.length);
  if (written === 0) throw new HexError('hex_empty', lines.length);
  return image;
}
