/**
 * PLAN-UNO Phase 3 slice 2 (ops R1/R2): the Intel HEX a Uno build publishes, checked by the
 * service before it enters the store. The file comes out of the build sandbox, so it is
 * untrusted: only a small, plain, well-formed HEX of data records that fits the board's program
 * flash is accepted, and its decoded bytes must not carry a host path (a sketch's `__FILE__` or
 * `assert` text expands to the path the compiler saw; in the sandbox that is `/job/...`, never a
 * server directory).
 */

/** Largest HEX file accepted (a full 32 KiB Uno program is about 90 KiB of HEX text). */
export const HEX_MAX_FILE_BYTES = 128 * 1024;

/** Host path prefixes no published program may contain (the service adds its work root). */
export const HOST_PATH_PREFIXES: readonly string[] = ['/home/', '/srv/', '/root/', '/var/lib/'];

export interface HexRule {
  /** Program flash available to a sketch (bytes); every data byte lies below it. */
  flashBytes: number;
  /** The program size arduino-cli reported; the data records hold exactly this many bytes. */
  programBytes?: number;
  /** Byte strings the decoded program must not contain (host paths). */
  forbidden: readonly string[];
}

/** Why `b` is not an acceptable program HEX, or null when it is. */
export function hexIssue(b: Buffer, rule: HexRule): string | null {
  if (b.length === 0 || b.length > HEX_MAX_FILE_BYTES) return 'size';
  for (const c of b) if (c !== 0x0a && c !== 0x0d && (c < 0x20 || c > 0x7e)) return 'not ascii';
  const flash = Buffer.alloc(rule.flashBytes, 0xff);
  const seen = new Uint8Array(rule.flashBytes);
  let dataBytes = 0;
  let ended = false;
  for (const raw of b.toString('ascii').split('\n')) {
    const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    if (line === '') continue;
    if (ended) return 'record after end of file';
    if (!/^:(?:[0-9A-Fa-f]{2}){5,}$/.test(line)) return 'malformed record';
    const rec = Buffer.from(line.slice(1), 'hex');
    const n = rec[0]!;
    if (rec.length !== n + 5) return 'record length';
    let sum = 0;
    for (const x of rec) sum = (sum + x) & 0xff;
    if (sum !== 0) return 'checksum';
    const addr = rec.readUInt16BE(1);
    const type = rec[3]!;
    if (type === 0x01) {
      if (n !== 0 || addr !== 0) return 'malformed end of file';
      ended = true;
      continue;
    }
    if (type !== 0x00) return `record type ${type}`;
    if (addr + n > rule.flashBytes) return 'beyond program flash';
    for (let i = 0; i < n; i++) {
      if (seen[addr + i]) return 'overlapping data';
      seen[addr + i] = 1;
      flash[addr + i] = rec[4 + i]!;
    }
    dataBytes += n;
  }
  if (!ended) return 'no end of file';
  if (rule.programBytes !== undefined && dataBytes !== rule.programBytes) return 'size mismatch';
  for (const p of rule.forbidden)
    if (p && flash.includes(Buffer.from(p, 'utf8'))) return 'host path';
  return null;
}
