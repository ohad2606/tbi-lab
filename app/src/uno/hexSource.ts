/**
 * Where a program's Intel HEX comes from (PLAN-UNO Phase 7 S4). Three kinds exist in the design
 * (PHASE7-UNO-IN-APP.md section 4): a repo `fixture` (dev only), a prebuilt `example` and a `build`
 * from the student's code. Only `fixture` is live; `example` and `build` answer a typed "not
 * available" until the owner decisions behind S5 (DEC-53, DEC-64) are made. Nothing here reads the
 * network, and this module imports no hex file: the dev-only fixture source lives in devHex.ts, which
 * only the flagged dev chunk reaches, so a public build carries none of them.
 */
export type HexKind = 'fixture' | 'example' | 'build';

export interface HexRef {
  readonly kind: HexKind;
  readonly id: string;
}

export type HexResult =
  | { readonly ok: true; readonly kind: HexKind; readonly hex: string }
  | { readonly ok: false; readonly kind: HexKind; readonly reason: 'not_available' };

export interface HexSource {
  readonly kind: HexKind;
  load(id: string): Promise<HexResult>;
}

/** The kinds that cannot be served yet: a typed answer, never a fetch. */
export function unavailableHexSource(kind: HexKind): HexSource {
  return { kind, load: () => Promise.resolve({ ok: false, kind, reason: 'not_available' }) };
}

/** The sources of one app: the given ones, and "not available" for every other kind. */
export function hexSources(live: readonly HexSource[]): Record<HexKind, HexSource> {
  const by = new Map(live.map((s) => [s.kind, s]));
  return {
    fixture: by.get('fixture') ?? unavailableHexSource('fixture'),
    example: by.get('example') ?? unavailableHexSource('example'),
    build: by.get('build') ?? unavailableHexSource('build'),
  };
}

/** One lookup; a source that throws is also "not available" (the run then shows hex_unavailable). */
export async function loadHex(
  sources: Record<HexKind, HexSource>,
  ref: HexRef,
): Promise<HexResult> {
  try {
    return await sources[ref.kind].load(ref.id);
  } catch {
    return { ok: false, kind: ref.kind, reason: 'not_available' };
  }
}

/** For `UnoSimulationDeps.loadHex`: the hex text, or a rejection (= the `hex_unavailable` fault). */
export async function hexTextOrReject(
  sources: Record<HexKind, HexSource>,
  ref: HexRef,
): Promise<string> {
  const r = await loadHex(sources, ref);
  if (!r.ok) throw new Error(`hex ${r.kind}: ${r.reason}`);
  return r.hex;
}
