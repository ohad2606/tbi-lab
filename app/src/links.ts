/**
 * Phase 8 S4 part 1: account-free links. A teacher shares `#example=<id>` (a built-in example) or
 * `#p=<data>` (a whole small project). Everything here is pure and local: no network, no storage.
 *
 * Security (ops PRE-BUILD, R1-R4, R10):
 * - R1: only two exact fragment grammars are accepted; anything else is ignored (`#admin`, `#diag3d`).
 * - R3: strict base64url, then a BOUNDED raw-deflate decode (the stream is read in chunks and
 *   cancelled once the cap is crossed), strict UTF-8; every failure is one code, never a throw.
 * - R4: <= 16 KiB of fragment accepted, <= 8 KiB of URL generated, <= 256 KiB decompressed.
 * - R10: nothing here logs the fragment, the decoded text or a name; errors carry codes only.
 * The decoded text goes to the one package validator (`parsePackage`), never to a second parser.
 */
import {
  createPackage,
  parsePackage,
  type ImportError,
  type ProjectDocument,
} from '@tbi-lab/domain';

export const LINK_MAX_FRAGMENT = 16384;
export const LINK_MAX_URL = 8192;
export const LINK_MAX_DECODED = 256 * 1024;
/** F2: 3 x the largest built-in example (31 parts, 58 wires); a unit test recomputes it from the catalog. */
export const LINK_MAX_COMPONENTS = 93;
export const LINK_MAX_WIRES = 174;
export const NAME_SHOWN_MAX = 60;

/**
 * F1: a shared name is untrusted. For display (and for the stored copy's name): drop C0/C1 controls,
 * newlines and bidi controls, then cap at 60 characters with an ellipsis. Callers isolate it AFTER.
 */
export function displayName(name: string): string {
  const cleaned = name
    .slice(0, 1024) // bound the work on a huge name
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const chars = Array.from(cleaned);
  const out =
    chars.length > NAME_SHOWN_MAX ? chars.slice(0, NAME_SHOWN_MAX).join('') + '…' : cleaned;
  return out === '' ? '…' : out;
}

const EXAMPLE_RE = /^#example=([a-z0-9-]{1,64})$/;
const PROJECT_RE = /^#p=([A-Za-z0-9_-]{1,16384})$/;

export type Link =
  { kind: 'example'; id: string } | { kind: 'project'; data: string } | { kind: 'damaged' }; // it starts like ours (#p= / #example=) but fails the grammar

/** R1: the link in a location hash (a prefix-match that fails the grammar is `damaged`), or null (anything else is not ours and is left alone). */
export function parseFragment(hash: string): Link | null {
  const e = EXAMPLE_RE.exec(hash);
  if (e) return { kind: 'example', id: e[1]! };
  const p = PROJECT_RE.exec(hash);
  if (p) return { kind: 'project', data: p[1]! };
  return /^#(?:p|example)=/.test(hash) ? { kind: 'damaged' } : null; // anything else is not ours
}

/** Strict base64url without padding; null for any other character or an impossible length. */
export function decodeBase64Url(s: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) return null;
  const std = s.replace(/-/g, '+').replace(/_/g, '/');
  try {
    const bin = atob(std + '='.repeat((4 - (std.length % 4)) % 4));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

export function encodeBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export class LinkError extends Error {
  constructor(readonly code: 'bad_data' | 'too_large') {
    super(code);
  }
}

/**
 * Raw-deflate decode with a hard cap. Reads chunk by chunk and cancels the stream as soon as more
 * than `cap` bytes came out (a decompression bomb costs at most one extra chunk). `onRead` is for tests.
 */
export async function inflateBounded(
  bytes: Uint8Array,
  cap: number,
  onRead?: (total: number) => void,
): Promise<Uint8Array> {
  const reader = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
    .getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      onRead?.(total);
      if (total > cap) {
        void reader.cancel().catch(() => undefined);
        throw new LinkError('too_large');
      }
      chunks.push(value);
    }
  } catch (e) {
    if (e instanceof LinkError) throw e;
    throw new LinkError('bad_data'); // truncated, trailing garbage, not deflate
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

export type LinkTextResult =
  { ok: true; text: string } | { ok: false; code: 'damaged' | 'too_large' };

/** base64url text -> package text. Never throws. */
export async function decodeLinkText(data: string): Promise<LinkTextResult> {
  if (data.length === 0 || data.length > LINK_MAX_FRAGMENT) return { ok: false, code: 'damaged' };
  const packed = decodeBase64Url(data);
  if (!packed) return { ok: false, code: 'damaged' };
  try {
    const raw = await inflateBounded(packed, LINK_MAX_DECODED);
    return { ok: true, text: new TextDecoder('utf-8', { fatal: true }).decode(raw) };
  } catch (e) {
    return {
      ok: false,
      code: e instanceof LinkError && e.code === 'too_large' ? 'too_large' : 'damaged',
    };
  }
}

export type LinkProjectResult =
  { ok: true; doc: ProjectDocument } | { ok: false; error: ImportError | 'damaged' };

/** The whole `#p=` pipeline: decode, then the one package validator. Never throws. */
export async function resolveProjectLink(data: string): Promise<LinkProjectResult> {
  const text = await decodeLinkText(data);
  if (!text.ok) {
    return text.code === 'too_large'
      ? { ok: false, error: { code: 'too_large' } }
      : { ok: false, error: 'damaged' };
  }
  try {
    const parsed = parsePackage(text.text, LINK_MAX_DECODED);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    const d = parsed.doc;
    if (d.components.length > LINK_MAX_COMPONENTS || d.layout.wires.length > LINK_MAX_WIRES) {
      return { ok: false, error: { code: 'too_large' } };
    }
    return { ok: true, doc: d };
  } catch {
    return { ok: false, error: 'damaged' }; // e.g. pathological nesting: a refusal, not a crash
  }
}

/** Compact package text -> deflate-raw -> base64url. */
export async function encodeLinkData(text: string): Promise<string> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return encodeBase64Url(new Uint8Array(await new Response(stream).arrayBuffer()));
}

export type BuiltLink = { ok: true; url: string } | { ok: false; reason: 'too_long' | 'failed' };

/** R7: `origin + pathname` plus the fragment; refused above 8 KiB (the file export is the way then). */
export async function buildProjectLink(
  doc: ProjectDocument,
  where: { origin: string; pathname: string },
  meta: { appVersion: string; exportedAt: string },
): Promise<BuiltLink> {
  try {
    const text = JSON.stringify(createPackage(doc, meta));
    const url = `${where.origin}${where.pathname}#p=${await encodeLinkData(text)}`;
    return url.length > LINK_MAX_URL ? { ok: false, reason: 'too_long' } : { ok: true, url };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** R6: drop the consumed fragment (keeps path and query). */
export function clearFragment(loc: Location = location, hist: History = history): void {
  hist.replaceState(null, '', loc.pathname + loc.search);
}
