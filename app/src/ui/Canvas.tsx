/**
 * The schematic canvas: inline SVG in the DOM (roadmap §7.1), one <g> per component, wires
 * as polylines, a single viewBox camera. The canvas is a technical LTR space under every
 * locale: it is rendered inside dir="ltr" and nothing in it is mirrored.
 *
 * All editing goes through pure domain operations; this component only turns pointer and
 * keyboard input into those operations and renders the resulting document.
 */

import type { MutableRef } from 'preact/hooks';
import { boundsOf, drawnBoxes, fitCamera, overlayBoxes } from './fitCamera.js';
import { PanButtons, SHORT_VIEW_PX } from './PanButtons.js';
import { FOCUS_MARGIN, revealDelta, type Box } from './revealDelta.js';
import { placementCamera } from './placementCamera.js';
import { placeReserve } from './placeReserve.js';
import { ScrollNote } from './scrollNote.js';
import { placeSpot } from '../geometry/placeSpot.js';
import { panCamera } from './viewPan.js';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  CATALOG,
  GRID,
  addComponent,
  addWire,
  deleteSelection,
  emptySelection,
  moveWireSegment,
  ESP32_DEVKITC_WROOM32,
  UNO_HEADER_PADS,
  boardPinPosition,
  boardTerminalId,
  autoRoute,
  autoRouteVertices,
  contacts,
  endPosition,
  routeObstacles,
  rotatePoint,
  snap,
  snapPoint,
  terminalPosition,
  wireCrossingsReport,
  sameNodeBranchesReport,
  wireRoute,
  type ComponentInstance,
  type Quantity,
  type ComponentTypeId,
  type Point,
  type Wire,
  type ProjectDocument,
  type Rotation,
  type Selection,
  type WireTarget,
} from '@tbi-lab/domain';
import {
  catalogText,
  formatQuantity,
  isMessageKey,
  isolateLtr,
  type LocaleInfo,
  type MessageKey,
} from '../i18n/i18n.js';
import type { ComponentResult } from '@tbi-lab/engine';
import { formatAngle, formatResult } from '../sim/format.js';
import { useAppState, useStore, useT } from './context.js';
import { unoPinName } from './boardPinNames.js';
import { checksFor } from './checks.js';
import {
  MATRIX_COLS,
  MATRIX_ROWS,
  RGB_CHANNELS,
  SERVO_REST_DEG,
  SYMBOLS,
  UNO_LEDS,
  lcdView,
  rgbTriangle,
  servoAngle,
  type SymbolState,
} from './symbols.js';
import { bodyOverlaps } from '../geometry/overlap.js';
import {
  distanceCells,
  pinsOf,
  reduceWireKeyboard,
  stepWireSelection,
  wirePosition,
  wireBracketStep,
  routeMiddle,
  repickIsStale,
  repickSwallowsKey,
  type WireKbAction,
  type CandidateTarget,
  type WireKbEvent,
  type WireKbState,
} from './wireKeyboard.js';
import {
  componentBox,
  componentBoxes,
  movePreview,
  moveRouted,
  rotateRouted,
  routingLimited,
  routeConflicts,
} from './routing.js';
import { RGB_LOOKS, ledLook } from '../views/ledLooks.js';
import { resolveWireColors } from '../views/wireColors.js';
import { pressControl, toggleControl } from './controls.js';
import { hitRadii, type HitBox } from './hitRadius.js';
import { partSelectionState, toggledStateKey } from './partState.js';
import type { GpioLevel } from '../runtime/view.js';
import { warningsFor } from '../sim/ratings.js';
import {
  probeAnchor,
  probeTargetName,
  readProbe,
  type Probe,
  type ProbeInput,
  sameTarget,
} from './probes.js';
import { pickedSegment, type SegmentPick } from './segments.js';
import { removalMessage } from './removal.js';
import { connectionChange } from './connectionChange.js';
import { placementBlockWithBoard } from '../state/boardChange.js';
import {
  isSelected,
  multiSelectKey,
  selectEverything,
  selectionCountMessage,
  toggleItem,
} from './multiSelect.js';

export interface CanvasApi {
  placeAtCenter(type: ComponentTypeId): void;
  /** Pans so that a point of the drawing is visible (nothing while the view is hidden). */
  reveal(at: Point): void;
  /** Empties the live region: a list changed the selection, so the old text is no longer true. */
  clearStatus(): void;
}

interface Props {
  placing: ComponentTypeId | null;
  onPlacingDone(): void;
  apiRef: MutableRef<CanvasApi | null>;
  /** Probe tool active: clicks pin observational readouts instead of editing. */
  probeMode: boolean;
  onProbeModeChange(on: boolean): void;
  probes: Probe[];
  onProbe(input: ProbeInput): void;
  segmentPick: SegmentPick | null;
  /** Several-selection (BETA-G3) is on. */
  severalOn: boolean;
  onSeveralChange(on: boolean): void;
}

interface Camera {
  x: number;
  y: number;
  scale: number;
}

type Hit =
  | { kind: 'component'; id: string }
  | { kind: 'terminal'; component: string; terminal: string }
  | { kind: 'wire'; id: string }
  | { kind: 'junction'; id: string }
  | { kind: 'actuator'; id: string }
  | { kind: 'empty' };

type Mode =
  | { kind: 'idle' }
  | { kind: 'press'; client: Point; world: Point; wire?: string; remove?: Hit }
  | { kind: 'drag'; world: Point; delta: Point }
  /** Dragging one straight segment of a single selected wire (Sprint 5). */
  | { kind: 'segment'; wire: string; segment: number; world: Point; delta: Point }
  | { kind: 'rubber'; start: Point; current: Point; additive: boolean }
  | { kind: 'pan'; client: Point; camera: Camera }
  | {
      kind: 'wiring';
      from: WireTarget;
      fromPos: Point;
      vertices: Point[];
      cursor: Point;
      pressClient: Point | null;
    }
  /** A push button held with the pointer (transient runtime input). */
  | { kind: 'button'; id: string };

const MIN_SCALE = 0.25;
const MAX_SCALE = 4;
const DRAG_THRESHOLD_PX = 4;
/** World units kept clear around the keyboard wiring candidate. */
const KB_TARGET_MARGIN = 40;
/** World units a pin's hit target and a part's focus ring reach beyond the part's box. */
const FIT_REACH = 10;
/** How long after a project's opening fit its example probes may still arrive. */
const PROBES_ARRIVE_MS = 1000;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function hitOf(target: EventTarget | null): Hit {
  const el = (target as Element | null)?.closest?.('[data-hit]') as HTMLElement | SVGElement | null;
  const d = el?.dataset;
  if (!d) return { kind: 'empty' };
  switch (d.hit) {
    case 'component':
      return { kind: 'component', id: d.id! };
    case 'terminal':
      return { kind: 'terminal', component: d.component!, terminal: d.terminal! };
    case 'wire':
      return { kind: 'wire', id: d.id! };
    case 'junction':
      return { kind: 'junction', id: d.id! };
    case 'actuator':
      return { kind: 'actuator', id: d.id! };
    default:
      return { kind: 'empty' };
  }
}

const windowSize = () => `${window.innerWidth}x${window.innerHeight}`;

/** Nearest grid point on a wire's drawn route to `p`. */
/**
 * Radius of a wire bridge in schematic units: at least ~5 screen pixels at any zoom, and always
 * between 6 and 9 units, i.e. under half the 20-unit grid pitch, so two hops on one segment or a
 * hop and a parallel wire can never touch.
 */
export function hopRadius(scale: number): number {
  return Math.min(9, Math.max(6, 5 / scale));
}

/**
 * The drawn path of a wire: its orthogonal route, with a semicircular hop in a vertical segment
 * wherever it crosses another wire unconnected. The hop bulges toward +x, whichever way the
 * segment runs.
 */
function wirePath(route: Point[], hops: Point[] | undefined, r: number): string {
  let d = `M${route[0]!.x} ${route[0]!.y}`;
  for (let i = 0; i < route.length - 1; i++) {
    const a = route[i]!;
    const b = route[i + 1]!;
    if (hops && a.x === b.x) {
      const down = b.y > a.y;
      const here = hops
        .filter((h) => h.x === a.x && h.y > Math.min(a.y, b.y) && h.y < Math.max(a.y, b.y))
        .sort((p, q) => (down ? p.y - q.y : q.y - p.y));
      for (const h of here) {
        const y1 = down ? h.y - r : h.y + r;
        const y2 = down ? h.y + r : h.y - r;
        d += ` L${a.x} ${y1} A${r} ${r} 0 0 ${down ? 1 : 0} ${a.x} ${y2}`;
      }
    }
    d += ` L${b.x} ${b.y}`;
  }
  return d;
}

/** Just the hop arc at a crossing (drawn again on top, over a casing). */
function hopArc(c: Point, r: number): string {
  return `M${c.x} ${c.y - r} A${r} ${r} 0 0 1 ${c.x} ${c.y + r}`;
}

/** Index of the route segment nearest to `p`. */
function nearestSegment(route: Point[], p: Point): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < route.length - 1; i++) {
    const a = route[i]!;
    const b = route[i + 1]!;
    const q = {
      x: clamp(p.x, Math.min(a.x, b.x), Math.max(a.x, b.x)),
      y: clamp(p.y, Math.min(a.y, b.y), Math.max(a.y, b.y)),
    };
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

function pointOnRoute(route: Point[], p: Point): Point {
  let best = route[0]!;
  let bestD = Infinity;
  for (let i = 0; i < route.length - 1; i++) {
    const a = route[i]!;
    const b = route[i + 1]!;
    const q =
      a.y === b.y
        ? { x: clamp(snap(p.x), Math.min(a.x, b.x), Math.max(a.x, b.x)), y: a.y }
        : { x: a.x, y: clamp(snap(p.y), Math.min(a.y, b.y), Math.max(a.y, b.y)) };
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d < bestD) {
      bestD = d;
      best = q;
    }
  }
  return best;
}

const points = (ps: Point[]) => ps.map((p) => `${p.x},${p.y}`).join(' ');

export function Canvas({
  placing,
  onPlacingDone,
  apiRef,
  probeMode,
  onProbeModeChange,
  probes,
  onProbe,
  segmentPick,
  severalOn,
  onSeveralChange: setSeveralOn,
}: Props) {
  const state = useAppState();
  const store = useStore();
  const t = useT();
  const doc = state.doc!;
  const readOnly = !!state.readOnly;
  const simActive = state.sim.status === 'running' || state.sim.status === 'starting';
  const simRunning = state.sim.status === 'running';
  const pressed = new Set(state.sim.status === 'running' ? state.sim.pressed : []);
  const outcome = state.sim.status === 'running' ? state.sim.outcome : null;
  const selection = state.selection;

  const svgRef = useRef<SVGSVGElement>(null);
  // 0 until the element is measured; the first fit waits for the real size.
  // `win` is the browser window's size, so that a window resize is seen even when the element's
  // own size stays.
  const [size, setSize] = useState({ w: 0, h: 0, win: '' });
  const [camera, setCamera] = useState<Camera>({ x: -400, y: -300, scale: 1 });
  const [mode, setMode] = useState<Mode>({ kind: 'idle' });
  // Keyboard wiring (A11Y-002): pin mode / candidate cycling, and the text the live region reads.
  const [kb, setKb] = useState<WireKbState>({ mode: 'idle' });
  const [kbMessage, setKbMessage] = useState('');
  const kbRaf = useRef(0);
  const kbFlip = useRef(false);
  // Live region: clear, then set on the next frame (plus an alternating trailing nbsp), so an
  // identical consecutive message is still announced. Empty text clears and cancels a pending set.
  const kbAnnounce = (text: string) => {
    cancelAnimationFrame(kbRaf.current);
    setKbMessage('');
    if (!text) return;
    kbFlip.current = !kbFlip.current;
    kbRaf.current = requestAnimationFrame(() =>
      setKbMessage(text + (kbFlip.current ? '\u00A0' : '')),
    );
  };
  const kbReset = () => {
    setKb((s) => (s.mode === 'idle' ? s : { mode: 'idle' }));
    kbAnnounce('');
  };
  const [cursor, setCursor] = useState<Point | null>(null);
  // Sprint 13 OS-10: the placement preview says whether a click here would be accepted (the
  // OS-04 overlap rule the edit applies); evaluated once per grid point, not per pointer event.
  const ghostValid = useMemo(() => {
    if (!placing || !cursor || !doc) return true;
    const r = addComponent(doc, placing, cursor);
    return r.ok && bodyOverlaps(r.doc, new Set([r.id])).length === 0;
  }, [doc, placing, cursor?.x, cursor?.y]);
  const spaceHeld = useRef(false);
  const heldByKey = useRef<string | null>(null);
  const heldKey = useRef('');
  const pointerDown = useRef(false);
  const fitted = useRef<string | null>(null);
  // The browser window's size at the last size change of the visible drawing.
  const seenWindow = useRef('');
  // Counts window resizes during keyboard wiring: what the user follows is revealed again.
  const [kbResized, setKbResized] = useState(0);
  // The camera the last "Fit" chose, moved along by automatic reveals: while it is still in place,
  // the user has not panned or zoomed.
  const fitChoice = useRef<Camera | null>(null);
  const openedAt = useRef(0);
  // Obstacles for routing a NEW wire: existing wire segments, terminals and junctions, and the
  // component bodies. The preview and the committed wire use the same route.
  const routeObs = useMemo(() => routeObstacles(doc, componentBoxes(doc)), [doc]);

  // Keep the camera sized to the element.
  useLayoutEffect(() => {
    const svg = svgRef.current!;
    const update = () => {
      const r = svg.getBoundingClientRect();
      setSize({ w: Math.max(1, r.width), h: Math.max(1, r.height), win: windowSize() });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(svg);
    window.addEventListener('resize', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);

  const toWorld = (clientX: number, clientY: number): Point => {
    const r = svgRef.current!.getBoundingClientRect();
    return {
      x: camera.x + (clientX - r.left) / camera.scale,
      y: camera.y + (clientY - r.top) / camera.scale,
    };
  };

  /** What "Fit" must frame: each part (with its pins) and each straight piece of each wire. */
  const contentBoxes = (): Box[] => {
    const grow = (a: Point, b: Point): Box => ({
      left: Math.min(a.x, b.x) - FIT_REACH,
      right: Math.max(a.x, b.x) + FIT_REACH,
      top: Math.min(a.y, b.y) - FIT_REACH,
      bottom: Math.max(a.y, b.y) + FIT_REACH,
    });
    return [
      ...doc.components.map((c) => {
        const box = componentBox(doc, c);
        return grow({ x: box.minX, y: box.minY }, { x: box.maxX, y: box.maxY });
      }),
      ...doc.layout.wires.flatMap((w) => {
        const route = wireRoute(doc, w) ?? [];
        return route.slice(1).map((p, i) => grow(route[i]!, p));
      }),
    ];
  };

  const fit = () => {
    const svg = svgRef.current!;
    const overlay = (name: string) => svg.parentElement!.querySelector(`:scope > .${name}`);
    const content = contentBoxes();
    const next = fitCamera(
      // The labels, as drawn, must stay clear of the overlays too.
      [...content, ...drawnBoxes(svg, '.component > text, .probe-label')],
      size,
      overlayBoxes(svg, [overlay('canvas-controls'), overlay('canvas-hint')]),
      // Room for labels, which sit outside the parts' boxes (upright parts label to the side).
      {
        marginX: 150 - FIT_REACH,
        marginY: 90 - FIT_REACH,
        pad: 16,
        min: MIN_SCALE,
        max: 1.5,
      },
      content.length ? boundsOf(content) : undefined,
    );
    fitChoice.current = next;
    setCamera(next);
  };

  // Fit each opened project once the element has its real size, and again when the browser
  // window changes size, as long as the user has not panned or zoomed since (and is not in
  // mid-interaction). A panel or banner that resizes the view alone never moves the drawing:
  // it would slide away under the pointer.
  useEffect(() => {
    // A hidden view (another tab is shown) has no size; coming back to the same size is no change.
    if (size.w <= 1) return;
    // Recorded even when nothing is fitted, so a later panel resize is not taken for this one.
    const resized = seenWindow.current !== windowSize();
    seenWindow.current = windowSize();
    if (fitted.current === doc.projectId) {
      if (!resized) return;
      if (kb.mode !== 'idle') setKbResized((n) => n + 1);
      if (camera !== fitChoice.current) return;
      if (mode.kind !== 'idle' || kb.mode !== 'idle') return;
    } else openedAt.current = performance.now();
    fitted.current = doc.projectId;
    fit();
  }, [doc.projectId, size.w, size.h, size.win]);

  // An example's probes arrive after the opening fit: their labels belong to it. A probe the
  // user adds later does not move the view.
  const probeIds = probes.map((p) => p.id).join();
  useEffect(() => {
    if (!probeIds || performance.now() - openedAt.current > PROBES_ARRIVE_MS) return;
    if (fitted.current === doc.projectId && camera === fitChoice.current) fit();
  }, [probeIds]);

  const zoomAt = (factor: number, sx = size.w / 2, sy = size.h / 2) => {
    setCamera((c) => {
      const scale = clamp(c.scale * factor, MIN_SCALE, MAX_SCALE);
      const wx = c.x + sx / c.scale;
      const wy = c.y + sy / c.scale;
      return { scale, x: wx - sx / scale, y: wy - sy / scale };
    });
  };

  // Moves focus to the new part on the next frame, but only if the student has not moved focus
  // since (a quick Tab or Enter on the next palette item would otherwise be stolen and land on the
  // part instead: the focus is theirs, WCAG 3.2.1). When the palette button that had focus was
  // re-rendered, removed or disabled by the placement itself (a board placed once is no longer on
  // offer), focus would fall to <body> (WCAG 2.4.3): it goes to the part, or, if the part is not
  // there, to the first available palette item.
  const focusComponent = (id: string) => {
    const from = document.activeElement as HTMLElement | null;
    requestAnimationFrame(() => {
      const now = document.activeElement;
      // Still where it was, or dropped to <body>: the part takes it. Anywhere else: the student moved on.
      if (now !== from && now && now !== document.body) return;
      const part = svgRef.current?.querySelector(
        `[data-hit="component"][data-id="${id}"]`,
      ) as SVGElement | null;
      if (part) part.focus();
      else if (!now || now === document.body)
        document.querySelector<HTMLElement>('.palette button:not(:disabled)')?.focus();
    });
  };

  const place = (type: ComponentTypeId, at: Point) => {
    // The palette offers only what this project's board runtime can simulate (Sprint 10); an
    // armed placement never bypasses that after the project changed.
    if (placementBlockWithBoard(doc, type)) return null;
    const r = addComponent(doc, type, at);
    if (r.ok) store.apply(r, { ...emptySelection(), components: [r.id] });
    return r.ok ? r.id : null;
  };

  /** Pan once, from world boxes only: the new part and, where they fit, the existing parts stay in view. */
  const panToPlaced = (type: ComponentTypeId, at: Point) => {
    const r = addComponent(doc, type, at);
    if (!r.ok || size.w <= 0) return;
    const added = r.doc.components.find((c) => c.id === r.id);
    if (!added) return;
    const others = doc.components.map((c) => componentBox(doc, c));
    // Real sizes, rounded up to 8 px (placeReserve): follows text size and a wrapped hint.
    const wrap = svgRef.current?.parentElement;
    const wr = wrap?.getBoundingClientRect();
    const cr = wrap?.querySelector(':scope > .canvas-controls')?.getBoundingClientRect();
    const reserve = placeReserve({
      rootPx: parseFloat(getComputedStyle(document.documentElement).fontSize) || 16,
      controls:
        wr && cr
          ? { left: cr.left - wr.left, right: cr.right - wr.left, bottom: cr.bottom - wr.top }
          : null,
      viewW: size.w,
      hintH: wrap?.querySelector(':scope > .canvas-hint')?.getBoundingClientRect().height ?? 0,
      short: size.h < SHORT_VIEW_PX,
    });
    setCamera((c) => {
      const next = placementCamera(
        c,
        size,
        componentBox(r.doc, added),
        others,
        reserve,
        FOCUS_MARGIN,
      );
      if (next !== c && c === fitChoice.current) fitChoice.current = next;
      return next;
    });
  };

  apiRef.current = {
    clearStatus() {
      // While wiring from the keyboard, the status is the current instruction: it stays.
      if (kb.mode === 'idle') kbAnnounce('');
    },
    reveal(at) {
      // After the render: the hint (which the point must stay clear of) follows the selection.
      requestAnimationFrame(() => {
        if (svgRef.current?.getBoundingClientRect().width) revealPoint(at);
      });
    },
    placeAtCenter(type) {
      if (readOnly) return;
      const center = snapPoint({
        x: camera.x + size.w / camera.scale / 2,
        y: camera.y + size.h / camera.scale / 2,
      });
      // Sprint 13 OS-04 + UNO-REL: the nearest place to the centre where the new part overlaps
      // nothing and touches no other part's terminal.
      const at = placeSpot(doc, type, center);
      const id = place(type, at);
      if (id) {
        panToPlaced(type, at);
        focusComponent(id);
      }
    },
  };

  // Another project in the same view: the status and keyboard wiring belonged to the last one.
  useLayoutEffect(kbReset, [doc.projectId]);

  // "Probe mode off" is no longer true once the mode is on again.
  useLayoutEffect(() => {
    if (probeMode && kb.mode === 'idle') kbAnnounce('');
  }, [probeMode]);

  // Cancel an in-progress interaction if the tool changes underneath it.
  useEffect(() => {
    if (placing) setMode({ kind: 'idle' });
  }, [placing]);

  // ---------------------------------------------------------------------------------------------
  // Pointer input

  // Several-selection (WCAG 2.1.1): while on, moving focus keeps the selection, and Enter or a
  // click adds a part or takes it out. Off in read-only projects, as pointer selection is.
  // The Editor holds the state: the Wires and Junctions lists end it too.
  const several = severalOn && !readOnly;
  const countText = (sel: Selection) => {
    const said = selectionCountMessage(sel);
    return t(said.key, said.params);
  };
  const changeSelection = (next: Selection, turnOn = false) => {
    store.select(next);
    if (turnOn) setSeveralOn(true);
    kbAnnounce(turnOn ? t('multi.on', { selected: countText(next) }) : countText(next));
  };
  /** Returns true when the key built the selection. */
  const onMultiKey = (e: KeyboardEvent): boolean => {
    if (readOnly || placing || kb.mode !== 'idle' || mode.kind !== 'idle') return false;
    const action = multiSelectKey(e, several);
    if (action === 'all') {
      e.preventDefault();
      changeSelection(selectEverything(doc), !several);
      return true;
    }
    const part = (e.target as Element | null)?.closest?.(
      '[data-hit="component"]',
    ) as SVGElement | null;
    if (action !== 'toggle' || probeMode || !part?.dataset.id) return false;
    e.preventDefault();
    // The first press only keeps the focused part (focus selected it already): never removes.
    if (!e.repeat)
      changeSelection(
        toggleItem(store.state.selection, 'components', part.dataset.id, !several),
        !several,
      );
    return true;
  };

  const toggleOrSelect = (hit: Hit, additive: boolean) => {
    const key =
      hit.kind === 'component' ? 'components' : hit.kind === 'wire' ? 'wires' : 'junctions';
    const id = (hit as { id: string }).id;
    const already = selection[key].includes(id);
    if (additive) {
      const next = toggleItem(selection, key, id);
      if (several) changeSelection(next);
      else store.select(next);
    } else if (!already) {
      store.select({ ...emptySelection(), [key]: [id] });
    }
  };

  const finishWire = (m: Extract<Mode, { kind: 'wiring' }>, hit: Hit, world: Point): boolean => {
    let to: WireTarget | null = null;
    if (hit.kind === 'terminal')
      to = { kind: 'terminal', component: hit.component, terminal: hit.terminal };
    else if (hit.kind === 'junction') to = { kind: 'junction', junction: hit.id };
    else if (hit.kind === 'wire') {
      const w = doc.layout.wires.find((x) => x.id === hit.id);
      const route = w && wireRoute(doc, w);
      if (route) to = { kind: 'wire', wire: hit.id, at: pointOnRoute(route, world) };
    }
    if (!to) return false;
    const end = to.kind === 'wire' ? to.at : endPosition(doc, to);
    if (!end) return false;
    // Wire routing integrity: the new wire is AUTOMATIC. The points the user clicked are its
    // waypoints (kept as constraints); the router's corners are its current route, recomputed
    // canonically after every layout change (store `routeLayout`).
    const vertices = autoRouteVertices([m.fromPos, ...m.vertices, end], routeObs);
    store.apply(addWire(doc, m.from, to, vertices, { waypoints: m.vertices }), emptySelection());
    setMode({ kind: 'idle' });
    return true;
  };

  /** The probe a hit stands for: one rule for the pointer and the keyboard. */
  const probeAt = (hit: ReturnType<typeof hitOf>, world: Point): ProbeInput | undefined => {
    if (hit.kind === 'terminal')
      return { kind: 'terminal', component: hit.component, terminal: hit.terminal };
    if (hit.kind === 'component' || hit.kind === 'actuator')
      return { kind: 'current', component: hit.id };
    if (hit.kind !== 'wire') return undefined;
    const w = doc.layout.wires.find((x) => x.id === hit.id);
    const end = w && [w.from, w.to].find((x) => x.kind === 'terminal');
    const net =
      end?.kind === 'terminal'
        ? doc.connections.find((c) => c.component === end.component && c.terminal === end.terminal)
            ?.net
        : undefined;
    const route = w && wireRoute(doc, w);
    return net && route ? { kind: 'net', net, at: pointOnRoute(route, world) } : undefined;
  };

  const onPointerDown = (e: PointerEvent) => {
    const svg = svgRef.current!;
    const world = toWorld(e.clientX, e.clientY);
    const hit = hitOf(e.target);
    pointerDown.current = true;
    kbReset();
    if (e.button === 1 || (e.button === 0 && spaceHeld.current)) {
      svg.setPointerCapture(e.pointerId);
      setMode({ kind: 'pan', client: { x: e.clientX, y: e.clientY }, camera });
      e.preventDefault();
      return;
    }
    if (e.button !== 0 || readOnly) return;
    svg.focus({ preventScroll: true });

    if (probeMode) {
      // Observation only: a probe never edits the project or the circuit.
      const input = probeAt(hit, world);
      if (input) onProbe(input);
      return;
    }
    if (hit.kind === 'actuator') {
      const c = doc.components.find((x) => x.id === hit.id);
      const toggle = c && CATALOG[c.type].toggleParam;
      if (c && toggle) {
        // PERSISTENT edit (controls.ts, the action the 3D view uses too): the browser document
        // first (revision, autosave, undo); while running it is mirrored to the session.
        toggleControl(store, doc, c.id, { select: !several });
        return;
      }
      if (c?.type === 'component.push_button' && simRunning) {
        // TRANSIENT runtime input: held while the pointer is down, never persisted.
        svg.setPointerCapture(e.pointerId);
        pressControl(store, c.id, true);
        setMode({ kind: 'button', id: c.id });
        return;
      }
      toggleOrSelect({ kind: 'component', id: hit.id }, e.shiftKey || several);
      return;
    }
    if (placing && simActive) {
      onPlacingDone(); // the palette is disabled while running; nothing is placed
      return;
    }
    if (placing) {
      place(placing, world);
      onPlacingDone();
      return;
    }
    if (mode.kind === 'wiring') {
      if (!finishWire(mode, hit, world)) {
        setMode({ ...mode, vertices: [...mode.vertices, snapPoint(world)], pressClient: null });
      }
      return;
    }
    if (hit.kind === 'terminal' && simActive) {
      // While running, wiring is structural and not allowed: a terminal selects its part.
      toggleOrSelect({ kind: 'component', id: hit.component }, e.shiftKey || several);
      return;
    }
    if (hit.kind === 'terminal' && !simActive) {
      const fromPos = terminalPosition(doc, hit.component, hit.terminal)!;
      svg.setPointerCapture(e.pointerId);
      setMode({
        kind: 'wiring',
        from: { kind: 'terminal', component: hit.component, terminal: hit.terminal },
        fromPos,
        vertices: [],
        cursor: fromPos,
        pressClient: { x: e.clientX, y: e.clientY },
      });
      return;
    }
    if (hit.kind === 'empty') {
      const additive = e.shiftKey || several;
      if (!additive) store.select(emptySelection());
      svg.setPointerCapture(e.pointerId);
      setMode({ kind: 'rubber', start: world, current: world, additive });
      return;
    }
    // Several-selection: a click on a selected item takes it out, on release (a drag moves).
    const remove =
      several &&
      !e.shiftKey &&
      (hit.kind === 'component' || hit.kind === 'wire' || hit.kind === 'junction') &&
      isSelected(selection, `${hit.kind}s`, hit.id);
    toggleOrSelect(hit, e.shiftKey || (several && !remove));
    svg.setPointerCapture(e.pointerId);
    setMode({
      kind: 'press',
      client: { x: e.clientX, y: e.clientY },
      world,
      ...(hit.kind === 'wire' && !e.shiftKey ? { wire: hit.id } : {}),
      ...(remove ? { remove: hit } : {}),
    });
  };

  const onPointerMove = (e: PointerEvent) => {
    const world = toWorld(e.clientX, e.clientY);
    setCursor(snapPoint(world));
    switch (mode.kind) {
      case 'pan':
        setCamera({
          ...mode.camera,
          x: mode.camera.x - (e.clientX - mode.client.x) / mode.camera.scale,
          y: mode.camera.y - (e.clientY - mode.client.y) / mode.camera.scale,
        });
        break;
      case 'press':
        if (Math.hypot(e.clientX - mode.client.x, e.clientY - mode.client.y) > DRAG_THRESHOLD_PX) {
          // A press on a wire that is the only thing selected drags that wire's segment;
          // anything else moves the selection as before.
          const route = mode.wire
            ? wireRoute(
                doc,
                doc.layout.wires.find((w) => w.id === mode.wire)!,
              )
            : undefined;
          const onlyThisWire =
            !!mode.wire &&
            selection.components.length === 0 &&
            selection.junctions.length === 0 &&
            selection.wires.length === 1 &&
            selection.wires[0] === mode.wire;
          if (route && onlyThisWire) {
            setMode({
              kind: 'segment',
              wire: mode.wire!,
              segment: nearestSegment(route, mode.world),
              world: mode.world,
              delta: snapPoint({ x: world.x - mode.world.x, y: world.y - mode.world.y }),
            });
            break;
          }
          setMode({
            kind: 'drag',
            world: mode.world,
            delta: snapPoint({ x: world.x - mode.world.x, y: world.y - mode.world.y }),
          });
        }
        break;
      case 'drag':
      case 'segment':
        setMode({
          ...mode,
          delta: snapPoint({ x: world.x - mode.world.x, y: world.y - mode.world.y }),
        });
        break;
      case 'rubber':
        setMode({ ...mode, current: world });
        break;
      case 'wiring':
        setMode({ ...mode, cursor: snapPoint(world) });
        break;
    }
  };

  /** Release a held push button on every way a press can end (up, cancel, capture lost). */
  const releaseButton = () => {
    if (mode.kind !== 'button') return;
    pressControl(store, mode.id, false);
    setMode({ kind: 'idle' });
  };

  const onPointerUp = (e: PointerEvent) => {
    pointerDown.current = false;
    const world = toWorld(e.clientX, e.clientY);
    switch (mode.kind) {
      case 'button':
        releaseButton();
        break;
      case 'pan':
        setMode({ kind: 'idle' });
        break;
      case 'press':
        if (mode.remove) toggleOrSelect(mode.remove, true);
        setMode({ kind: 'idle' });
        break;
      case 'drag':
        if (mode.delta.x || mode.delta.y) store.apply(moveRouted(doc, selection, mode.delta));
        setMode({ kind: 'idle' });
        break;
      case 'segment':
        if (mode.delta.x || mode.delta.y) {
          const r = moveWireSegment(doc, mode.wire, mode.segment, mode.delta);
          // A drag along the segment's own axis changes nothing: no edit, no revision.
          if (r.ok && JSON.stringify(r.doc.layout.wires) !== JSON.stringify(doc.layout.wires)) {
            store.apply(r, selection);
          }
        }
        setMode({ kind: 'idle' });
        break;
      case 'rubber': {
        const x0 = Math.min(mode.start.x, mode.current.x);
        const x1 = Math.max(mode.start.x, mode.current.x);
        const y0 = Math.min(mode.start.y, mode.current.y);
        const y1 = Math.max(mode.start.y, mode.current.y);
        const inside = (p: Point) => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
        const picked: Selection = {
          components: doc.components
            .map((c) => c.id)
            .filter((id) => inside(doc.layout.components[id]!)),
          junctions: doc.layout.junctions.filter(inside).map((j) => j.id),
          wires: doc.layout.wires
            .filter((w) => (wireRoute(doc, w) ?? []).every(inside))
            .map((w) => w.id),
        };
        const base = mode.additive ? selection : emptySelection();
        const merge = (a: string[], b: string[]) => [...new Set([...a, ...b])];
        const boxed: Selection = {
          components: merge(base.components, picked.components),
          wires: merge(base.wires, picked.wires),
          junctions: merge(base.junctions, picked.junctions),
        };
        if (several) changeSelection(boxed);
        else store.select(boxed);
        setMode({ kind: 'idle' });
        break;
      }
      case 'wiring':
        // Drag-to-wire: releasing over a target after moving completes the wire.
        if (
          mode.pressClient &&
          Math.hypot(e.clientX - mode.pressClient.x, e.clientY - mode.pressClient.y) >
            DRAG_THRESHOLD_PX
        ) {
          const target = document.elementFromPoint(e.clientX, e.clientY);
          if (!finishWire(mode, hitOf(target), world)) setMode({ ...mode, pressClient: null });
        } else if (mode.pressClient) {
          setMode({ ...mode, pressClient: null });
        }
        break;
    }
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const r = svgRef.current!.getBoundingClientRect();
    zoomAt(Math.pow(1.0015, -e.deltaY), e.clientX - r.left, e.clientY - r.top);
  };

  // ---------------------------------------------------------------------------------------------
  // Keyboard input (layout-independent: physical key codes for letter shortcuts)

  /** The switch component that has keyboard focus, if any. */
  const focusedSwitch = (e: KeyboardEvent) => {
    const el = (e.target as Element | null)?.closest?.(
      '[data-hit="component"]',
    ) as SVGElement | null;
    const c = el ? doc.components.find((x) => x.id === el.dataset.id) : undefined;
    return c && (c.type === 'component.push_button' || CATALOG[c.type].toggleParam) ? c : undefined;
  };

  // ---------------------------------------------------------------------------------------------
  // Keyboard wiring (A11Y-002). Same domain edit as the pointer (addWire), no new electrics.

  const pinName = (p: { component: string; terminal: string }) => {
    const c = doc.components.find((x) => x.id === p.component);
    const def = c ? CATALOG[c.type].terminals.find((x) => x.id === p.terminal) : undefined;
    const name = def ? catalogText(state.locale, def.labelKey) : p.terminal;
    return `${isolateLtr(p.component)} ${name}`;
  };
  const pinLabel = (p: { component: string; terminal: string }) => {
    const c = doc.components.find((x) => x.id === p.component);
    const def = c ? CATALOG[c.type].terminals.find((x) => x.id === p.terminal) : undefined;
    const n = endCounts.get(`${p.component}\u0000${p.terminal}`) ?? 0;
    const params = {
      component: isolateLtr(p.component),
      // The Uno names its pins in full (UNO-ARTWORK-SPEC section 2); every other part by its pin label.
      pin:
        c?.type === 'board.arduino_uno_r3'
          ? unoPinName(state.locale, p.terminal)
          : def
            ? catalogText(state.locale, def.labelKey)
            : p.terminal,
      n,
    };
    const base = c?.type === 'board.arduino_uno_r3' ? 'unoboard.pinLabel' : 'kbwire.pinLabel';
    return t(
      n === 0 ? `${base}.free` : n === 1 ? `${base}.connectedOne` : `${base}.connected`,
      params,
    );
  };
  const wireEndName = (end: Wire['from']) =>
    end.kind === 'terminal'
      ? pinName(end)
      : t('kbwire.endJunction', { id: isolateLtr(end.junction) });
  /** Slice 5: a candidate / done target, which may be a junction or a point on a wire. */
  const targetName = (to: CandidateTarget) => {
    if (to.kind === 'terminal') return pinName(to);
    if (to.kind === 'junction') return t('kbwire.target.junction', { id: isolateLtr(to.junction) });
    const w = doc.layout.wires.find((x) => x.id === to.wire);
    return t('kbwire.target.wire', {
      n: wirePosition(doc, to.wire),
      from: w ? wireEndName(w.from) : '',
      to: w ? wireEndName(w.to) : '',
    });
  };
  /** Selects the next/previous wire (wrapping) and announces it with both endpoints. */
  const kbSelectWire = (delta: 1 | -1) => {
    const cur =
      selection.wires.length === 1 && !selection.components.length && !selection.junctions.length
        ? selection.wires[0]
        : undefined;
    const step = stepWireSelection(doc, cur, delta);
    if (!step) {
      kbAnnounce(t('kbwire.noWires'));
      return;
    }
    const w = doc.layout.wires.find((x) => x.id === step.id)!;
    store.select({ ...emptySelection(), wires: [step.id] });
    // Stepping replaces the selection, so several-selection ends, and says so.
    if (several) setSeveralOn(false);
    // Brought into view after the render: the hint changes with the selection.
    const route = wireRoute(doc, w);
    if (route) requestAnimationFrame(() => revealPoint(routeMiddle(route)));
    // Probe mode: Enter probes the selected wire, so the focus ring must not stay on a part.
    const focused = document.activeElement;
    if (probeMode && focused?.closest('[data-hit="component"], [data-hit="junction"]'))
      svgRef.current?.focus({ preventScroll: true });
    const said = t('kbwire.wireSelected', {
      n: step.n,
      total: step.total,
      from: wireEndName(w.from),
      to: wireEndName(w.to),
      // The Delete/Escape hint is wrong when nothing can be deleted.
      hint: readOnly
        ? ''
        : t('kbwire.wireSelected.hint', {
            delete: isolateLtr('Delete'),
            escape: isolateLtr('Escape'),
            key: isolateLtr('E'),
          }),
    });
    kbAnnounce(several ? t('multi.offThen', { said }) : said);
  };
  const kbText = (ev: WireKbEvent): string => {
    switch (ev.kind) {
      case 'pins':
        return t(probeMode ? 'probe.kb.pins' : 'kbwire.pins', {
          component: isolateLtr(ev.pin.component),
          count: ev.count,
          pin: pinName(ev.pin),
        });
      case 'pin':
        return pinLabel(ev.pin);
      case 'start':
        return t('kbwire.start', { pin: pinName(ev.pin) });
      case 'candidate':
        return t('kbwire.candidate', {
          pin: targetName(ev.candidate.target),
          n: ev.n,
          total: ev.total,
          distance: distanceCells(ev.candidate.distance),
          hint: ev.candidate.hint ? t(`kbwire.hint.${ev.candidate.hint}`) : '',
        });
      // A wire made or reconnected is said once, by the connection announcer.
      case 'done':
      case 'repickDone':
        return '';
      case 'cancel':
        return t('kbwire.cancel');
      case 'refused':
        return t('kbwire.refused', {
          reason: t(
            ev.reason === 'same_endpoint' ||
              ev.reason === 'wire_unchanged' ||
              ev.reason === 'duplicate_wire'
              ? `kbwire.reason.${ev.reason}`
              : 'kbwire.reason.other',
          ),
        });
      case 'running':
        return t('kbwire.running');
      case 'noTargets':
        return t('kbwire.noTargets', { pin: pinName(ev.pin) });
      case 'repickEnds':
        return t('kbwire.repick.ends', {
          n: wirePosition(doc, ev.wire),
          from: wireEndName(ev.from),
          to: wireEndName(ev.to),
          k1: isolateLtr('1'),
          k2: isolateLtr('2'),
          tab: isolateLtr('Tab'),
          enter: isolateLtr('Enter'),
          escape: isolateLtr('Escape'),
        });
      case 'repickSide':
        return t('kbwire.repick.end', {
          k: isolateLtr(ev.side === 'from' ? '1' : '2'),
          end: wireEndName(ev.end),
          enter: isolateLtr('Enter'),
        });
      case 'repickStart':
        return t('kbwire.repick.start', {
          k: isolateLtr(ev.side === 'from' ? '1' : '2'),
          end: wireEndName(ev.end),
          tab: isolateLtr('Tab'),
          enter: isolateLtr('Enter'),
          escape: isolateLtr('Escape'),
        });
      case 'repickNoTargets':
        return t('kbwire.repick.noTargets', { k: isolateLtr(ev.side === 'from' ? '1' : '2') });
      case 'repickCancel':
        return t('kbwire.repick.cancel', { n: wirePosition(doc, ev.wire) });
    }
  };
  const kbDispatch = (action: WireKbAction) => {
    const r = reduceWireKeyboard(kb, action, {
      doc,
      // Choosing a pin to probe is observation only, so it works while running.
      running: simActive && !probeMode,
      route: (a, b) => ({ vertices: autoRouteVertices([a, b], routeObs) }),
    });
    if (r.doc)
      store.apply(
        { ok: true, doc: r.doc },
        // A re-picked wire stays selected (same id), so E can be pressed again.
        r.event?.kind === 'repickDone'
          ? { ...emptySelection(), wires: [r.event.wire] }
          : emptySelection(),
        r.event?.kind === 'repickDone' ? { movedWire: r.event.wire } : {},
      );
    setKb(r.state);
    if (r.event) kbAnnounce(kbText(r.event));
    return r;
  };
  const kbFocusComponent = (id: string) => {
    const el = svgRef.current?.querySelector(`[data-hit="component"][data-id="${id}"]`);
    (el as SVGElement | null)?.focus({ preventScroll: true });
  };

  /** Re-pick (slice 4): keys while choosing the end / the new target. Focus stays on the canvas. */
  const onRepickKey = (e: KeyboardEvent): boolean => {
    if (e.key === 'Escape') {
      e.preventDefault();
      kbDispatch({ type: 'cancel' });
      return true;
    }
    if (repickSwallowsKey(e)) {
      e.preventDefault();
      return true;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    const next =
      e.key === 'ArrowDown' || e.key === 'ArrowRight' || (e.key === 'Tab' && !e.shiftKey);
    const prev = e.key === 'ArrowUp' || e.key === 'ArrowLeft' || (e.key === 'Tab' && e.shiftKey);
    // Tab is trapped on purpose while choosing (Escape always leaves).
    if (kb.mode === 'ends') {
      if (next || prev) kbDispatch({ type: 'repickToggle' });
      else if (e.key === '1') kbDispatch({ type: 'repickChoose', side: 'from' });
      else if (e.key === '2') kbDispatch({ type: 'repickChoose', side: 'to' });
      else if (e.key === 'Enter') kbDispatch({ type: 'repickChoose' });
      else if (e.key !== ' ') return false;
    } else if (next || prev) kbDispatch({ type: 'cycle', delta: next ? 1 : -1 });
    else if (e.key === 'Enter') kbDispatch({ type: 'commit' });
    else if (e.key !== ' ') return false;
    e.preventDefault();
    return true;
  };

  /** Probe mode: Enter / Space place what a click would, on the pin, wire or part. */
  const onProbeKey = (e: KeyboardEvent): boolean => {
    if (!probeMode || readOnly || (e.key !== 'Enter' && e.key !== ' ')) return false;
    if (e.ctrlKey || e.metaKey || e.altKey || (kb.mode !== 'idle' && kb.mode !== 'pins'))
      return false;
    let input: ProbeInput | undefined;
    const pin = kb.mode === 'pins' ? pinsOf(doc, kb.component)[kb.index] : undefined;
    const wire =
      selection.wires.length === 1 && !selection.components.length && !selection.junctions.length
        ? doc.layout.wires.find((x) => x.id === selection.wires[0])
        : undefined;
    const part = (e.target as Element | null)?.closest?.(
      '[data-hit="component"]',
    ) as SVGElement | null;
    if (pin) input = { kind: 'terminal', component: pin.component, terminal: pin.terminal };
    else if (wire) {
      // The keyboard has no click point: the pin goes on the middle segment of the wire.
      const route = wireRoute(doc, wire);
      if (route)
        input = probeAt(
          { kind: 'wire', id: wire.id } as ReturnType<typeof hitOf>,
          routeMiddle(route),
        );
    } else if (part?.dataset.id) input = { kind: 'current', component: part.dataset.id };
    else return false;
    e.preventDefault();
    if (e.repeat) return true;
    if (!input) {
      kbAnnounce(t('probe.kb.noNet'));
      return true;
    }
    const added = input;
    const name = probeTargetName({ ...added, id: '' } as Probe);
    const exists = probes.some((p) => sameTarget(p, added));
    if (!exists) onProbe(added);
    kbAnnounce(
      t(exists ? 'probe.kb.exists' : 'probe.kb.added', {
        probe: isolateLtr(`${added.kind === 'current' ? 'I' : 'V'}(${name})`),
      }),
    );
    return true;
  };

  /** Returns true when the key was consumed by keyboard wiring. */
  const onKbKey = (e: KeyboardEvent): boolean => {
    if (kb.mode === 'ends' || kb.mode === 'repick') return onRepickKey(e);
    if (kb.mode === 'idle') {
      if (e.code === 'KeyE' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && !readOnly) {
        const only =
          selection.wires.length === 1 &&
          !selection.components.length &&
          !selection.junctions.length
            ? selection.wires[0]
            : undefined;
        e.preventDefault();
        if (!only) {
          kbAnnounce(
            t('kbwire.repick.noWire', {
              prev: isolateLtr('['),
              next: isolateLtr(']'),
              key: isolateLtr('E'),
            }),
          );
          return true;
        }
        if (simActive) kbAnnounce(t('kbwire.running'));
        else kbDispatch({ type: 'repickStart', wire: only });
        return true;
      }
      if (e.code !== 'KeyW' || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || readOnly)
        return false;
      const el = (e.target as Element | null)?.closest?.(
        '[data-hit="component"]',
      ) as SVGElement | null;
      if (!el?.dataset.id) return false;
      e.preventDefault();
      if (simActive && !probeMode) {
        kbAnnounce(t('kbwire.running'));
        return true;
      }
      kbDispatch({ type: 'enterPins', component: el.dataset.id });
      return true;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      const wasWiring = kb.mode === 'wiring';
      const component = kb.mode === 'wiring' ? kb.from.component : kb.component;
      if (wasWiring) kbDispatch({ type: 'cancel' });
      else setKb({ mode: 'idle' });
      kbFocusComponent(component);
      return true;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    const next =
      e.key === 'ArrowDown' || e.key === 'ArrowRight' || (e.key === 'Tab' && !e.shiftKey);
    const prev = e.key === 'ArrowUp' || e.key === 'ArrowLeft' || (e.key === 'Tab' && e.shiftKey);
    if (kb.mode === 'pins') {
      if (e.key === 'Tab') {
        setKb({ mode: 'idle' }); // Tab leaves pin mode and moves focus natively
        return false;
      }
      if (next || prev) {
        e.preventDefault();
        kbDispatch({ type: 'movePin', delta: next ? 1 : -1 });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        kbDispatch({ type: 'start' });
      } else if (e.key === ' ') e.preventDefault();
      else return false;
      return true;
    }
    // wiring: Tab is trapped on purpose while a target is being chosen (Escape always leaves).
    if (next || prev) {
      e.preventDefault();
      kbDispatch({ type: 'cycle', delta: next ? 1 : -1 });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      kbDispatch({ type: 'commit' });
    } else if (e.key === ' ') e.preventDefault();
    else return false;
    return true;
  };

  /** Pans so that `item` (screen pixels) is inside the view and clear of its overlays. */
  const reveal = (item: Box) => {
    const wrap = svgRef.current?.parentElement;
    if (!wrap || size.w <= 0) return;
    const rectOf = (selector: string) => wrap.querySelector(selector)?.getBoundingClientRect();
    const { dx, dy } = revealDelta(
      item,
      svgRef.current!.getBoundingClientRect(),
      rectOf(':scope > .canvas-controls')!,
      rectOf(':scope > .canvas-hint'),
      size.h < SHORT_VIEW_PX,
    );
    if (!dx && !dy) return;
    setCamera((c) => {
      const next = { ...c, x: c.x + dx / c.scale, y: c.y + dy / c.scale };
      // Not the user's pan: a view that was fitted stays one that follows the window.
      if (c === fitChoice.current) fitChoice.current = next;
      return next;
    });
  };

  /** The same for a point of the drawing (world units). */
  const revealPoint = (p: Point) => {
    const frame = svgRef.current?.getBoundingClientRect();
    if (!frame) return;
    const x = frame.left + (p.x - camera.x) * camera.scale;
    const y = frame.top + (p.y - camera.y) * camera.scale;
    const m = KB_TARGET_MARGIN * camera.scale;
    reveal({ left: x - m, right: x + m, top: y - m, bottom: y + m });
  };
  /** The hint grew over the focused part or pin: bring that item clear again (2.4.11). */
  const revealFocused = (hintBox: Element) => {
    const el = document.activeElement;
    // While wiring the user follows the candidate, not the focused pin.
    if (kb.mode === 'wiring' || !el || el === svgRef.current) return;
    if (!svgRef.current?.contains(el) || !el.matches(':focus-visible')) return;
    const item = (el.querySelector('.focus-ring') ?? el).getBoundingClientRect();
    if (item.bottom > hintBox.getBoundingClientRect().top) reveal(item);
  };

  // Focus follows the roving pin; it and the candidate are panned clear when hidden.
  const pinElement = (key: string) => {
    const [component, terminal] = key.split('\u0000');
    return svgRef.current?.querySelector(
      `[data-hit="terminal"][data-component="${component}"][data-terminal="${terminal}"]`,
    ) as SVGElement | null | undefined;
  };
  const kbPinKey =
    kb.mode === 'pins'
      ? `${kb.component}\u0000${pinsOf(doc, kb.component)[kb.index]?.terminal}`
      : kb.mode === 'wiring'
        ? `${kb.from.component}\u0000${kb.from.terminal}`
        : '';
  useEffect(() => {
    if (!kbPinKey) return;
    const el = pinElement(kbPinKey);
    el?.focus({ preventScroll: true });
    // While wiring, the candidate (below) is what the user is looking at.
    if (el && kb.mode === 'pins') reveal(el.getBoundingClientRect());
  }, [kbPinKey]);
  const kbRepickDoc = useRef<typeof doc | null>(null);
  const kbCandidate =
    kb.mode === 'wiring' || kb.mode === 'repick' ? kb.candidates[kb.index] : undefined;
  // The end of the wire being re-picked that the user is on (ring only; focus stays on the canvas).
  const kbRepickEnd = (() => {
    if (kb.mode !== 'ends' && kb.mode !== 'repick') return undefined;
    const end = doc.layout.wires.find((w) => w.id === kb.wire)?.[kb.side];
    return end?.kind === 'terminal' ? `${end.component}\u0000${end.terminal}` : undefined;
  })();
  // Same ring on a junction when the end being moved is a junction.
  const kbRepickJunction = (() => {
    if (kb.mode !== 'ends' && kb.mode !== 'repick') return undefined;
    const end = doc.layout.wires.find((w) => w.id === kb.wire)?.[kb.side];
    return end?.kind === 'junction' ? end.junction : undefined;
  })();
  const kbCandidatePos = kbCandidate?.pos;
  // Slice 5: the highlighted junction / point on a wire (pins use the terminal ring).
  const kbJunctionTarget =
    kbCandidate?.target.kind === 'junction' ? kbCandidate.target.junction : undefined;
  const kbWirePoint = kbCandidate?.target.kind === 'wire' ? kbCandidate.target : undefined;
  useEffect(() => {
    if (kbCandidatePos) revealPoint(kbCandidatePos);
  }, [kbCandidatePos?.x, kbCandidatePos?.y]);
  // WCAG 2.4.11: a window resize during keyboard wiring can leave the pin or target out of sight.
  useEffect(() => {
    if (!kbResized) return;
    if (kbCandidatePos) return revealPoint(kbCandidatePos);
    const el = kb.mode === 'pins' ? pinElement(kbPinKey) : null;
    if (el) reveal(el.getBoundingClientRect());
  }, [kbResized]);
  // Leaving the document state (simulation start, component removed) ends keyboard wiring.
  useEffect(() => {
    if (kb.mode === 'idle') {
      kbRepickDoc.current = null;
      return;
    }
    if (kb.mode === 'ends' || kb.mode === 'repick') {
      // Slice 4: the selected wire or the document changed (edit, undo, redo, selection moved).
      const start = (kbRepickDoc.current ??= doc);
      if (repickIsStale(kb.wire, doc, start, simActive, selection)) {
        const gone = !doc.layout.wires.some((w) => w.id === kb.wire);
        setKb({ mode: 'idle' });
        kbRepickDoc.current = null;
        kbAnnounce(gone || simActive ? '' : t('kbwire.repick.stale'));
      }
      return;
    }
    const comp = kb.mode === 'pins' ? kb.component : kb.from.component;
    if ((simActive && !probeMode) || !doc.components.some((c) => c.id === comp))
      setKb({ mode: 'idle' });
  }, [simActive, probeMode, doc, selection]);

  /** WCAG 4.1.3: a change of the focused part's name is not reliably read, so it is said once. */
  const sayToggled = (id: string) => {
    const next = store.state.doc;
    const before = toggledStateKey(doc, id);
    const state = next && toggledStateKey(next, id);
    // A refused edit changes nothing: nothing to say.
    if (state && state !== before)
      kbAnnounce(t('canvas.partToggled', { id: isolateLtr(id), state: t(state) }));
  };

  /** Space or Enter on a focused switch toggles it; on a push button, holds it while running. */
  const operateControl = (
    e: KeyboardEvent,
    sw: NonNullable<ReturnType<typeof focusedSwitch>>,
  ): boolean => {
    if (CATALOG[sw.type].toggleParam) {
      if (readOnly) return false;
      if (!e.repeat && toggleControl(store, doc, sw.id)) sayToggled(sw.id);
      return true;
    }
    // Momentary: held exactly while the key is down; auto-repeat changes nothing.
    if (!e.repeat && simRunning && !heldByKey.current) {
      heldByKey.current = sw.id;
      heldKey.current = e.key;
      pressControl(store, sw.id, true);
    }
    return true;
  };

  /**
   * WCAG 4.1.2: a part is announced as a button, so Enter acts on it: it operates a switch or a
   * push button (running), and otherwise selects the part and says where its settings are.
   */
  const onPartEnter = (e: KeyboardEvent): boolean => {
    if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return false;
    const part = e.target as Element | null;
    const id = part?.getAttribute('data-hit') === 'component' && part.getAttribute('data-id');
    if (!id || placing || mode.kind !== 'idle') return false;
    e.preventDefault();
    const sw = focusedSwitch(e);
    // A stopped push button has nothing to operate: Enter selects it like any other part.
    if (sw && (CATALOG[sw.type].toggleParam || simRunning) && operateControl(e, sw)) return true;
    if (e.repeat) return true;
    store.select({ ...emptySelection(), components: [id] });
    kbAnnounce(t('canvas.partSelected', { id: isolateLtr(id) }));
    return true;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (onMultiKey(e) || onProbeKey(e) || onKbKey(e) || onPartEnter(e)) return;
    if (e.key === ' ') {
      e.preventDefault();
      const sw = focusedSwitch(e);
      if (sw && operateControl(e, sw)) return;
      spaceHeld.current = true;
      return;
    }
    if (e.key === 'Escape') {
      if (probeMode) {
        onProbeModeChange(false);
        kbAnnounce(t('probe.kb.off'));
      } else if (placing) onPlacingDone();
      else if (mode.kind !== 'idle') setMode({ kind: 'idle' });
      else {
        if (several) kbAnnounce(t('multi.cleared'));
        else if (selection.wires.length) kbAnnounce(t('kbwire.wireCleared'));
        setSeveralOn(false);
        store.select(emptySelection());
      }
      return;
    }
    const bracketStep = kb.mode === 'idle' ? wireBracketStep(e) : null;
    if (bracketStep) {
      e.preventDefault();
      kbSelectWire(bracketStep);
      return;
    }
    if (e.key === '+' || e.key === '=') return zoomAt(1.25);
    if (e.key === '-') return zoomAt(0.8);
    if (e.code === 'KeyF') return fit();
    const hasSelection =
      selection.components.length + selection.wires.length + selection.junctions.length > 0;
    const arrows: Record<string, Point> = {
      ArrowLeft: { x: -1, y: 0 },
      ArrowRight: { x: 1, y: 0 },
      ArrowUp: { x: 0, y: -1 },
      ArrowDown: { x: 0, y: 1 },
    };
    const dir = arrows[e.key];
    if (dir) {
      e.preventDefault();
      const step = GRID * (e.shiftKey ? 5 : 1);
      if (hasSelection && !readOnly)
        store.apply(moveRouted(doc, selection, { x: dir.x * step, y: dir.y * step }));
      else
        setCamera((c) => ({
          ...c,
          x: c.x + (dir.x * step * 2) / c.scale,
          y: c.y + (dir.y * step * 2) / c.scale,
        }));
      return;
    }
    if (readOnly && hasSelection && (e.key === 'Delete' || e.key === 'Backspace')) {
      if (selection.wires.length) kbAnnounce(t('kbwire.wireDeleteRefused'));
      return;
    }
    if (readOnly || !hasSelection) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      const removed =
        selection.wires.length === 1 && !selection.components.length && !selection.junctions.length
          ? doc.layout.wires.find((x) => x.id === selection.wires[0])
          : undefined;
      const del = deleteSelection(doc, selection);
      // Refused while the simulation runs (the store shows "stop to edit"): never announce success.
      const applied = store.apply(del, emptySelection());
      if (del.ok && applied) {
        // Removed connections are said once, by the connection announcer.
        const said = removalMessage(selection);
        kbAnnounce(connectionChange(doc, store.state.doc!) ? '' : t(said.key, said.params));
      } else if (removed) kbAnnounce(t('kbwire.wireDeleteRefused'));
      svgRef.current?.focus();
    } else if (e.code === 'KeyR' && !e.ctrlKey && !e.metaKey && selection.components.length) {
      store.apply(rotateRouted(doc, selection.components));
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    if (e.key === ' ') spaceHeld.current = false;
    if (e.key === heldKey.current && heldByKey.current) {
      pressControl(store, heldByKey.current, false);
      heldByKey.current = null;
    }
  };

  // A button can never stay stuck: losing focus, or the simulation stopping, releases it.
  const releaseKeyHeld = () => {
    if (heldByKey.current) {
      pressControl(store, heldByKey.current, false);
      heldByKey.current = null;
    }
  };
  useEffect(() => {
    if (!simRunning) {
      heldByKey.current = null;
      if (mode.kind === 'button') setMode({ kind: 'idle' });
    }
  }, [simRunning]);

  // ---------------------------------------------------------------------------------------------
  // Rendering

  const selectionProps = (id: string) => {
    const exposed = partSelectionState(selection, id, several);
    return {
      current: exposed.current,
      selectionState: exposed.nameKey ? t(exposed.nameKey) : '',
    };
  };

  // Wire routing integrity: the drag preview is bounded (movePreview: the moved parts' automatic
  // wires by the short shapes only) and recomputed only when the snapped offset changes; the drop
  // commits the canonical routing.
  const dragDx = mode.kind === 'drag' ? mode.delta.x : 0;
  const dragDy = mode.kind === 'drag' ? mode.delta.y : 0;
  const dragView = useMemo(() => {
    if (!dragDx && !dragDy) return null;
    const r = movePreview(doc, selection, { x: dragDx, y: dragDy });
    return r.ok ? r.doc : doc;
  }, [doc, selection, dragDx, dragDy]);
  const view =
    mode.kind === 'drag' && dragView
      ? dragView
      : mode.kind === 'segment' && (mode.delta.x || mode.delta.y)
        ? (() => {
            const r = moveWireSegment(doc, mode.wire, mode.segment, mode.delta);
            return r.ok ? r.doc : doc;
          })()
        : doc;

  // The segment Properties would move (one wire selected, editable): outlined on the canvas.
  const chosenSegment = (() => {
    if (readOnly || selection.wires.length !== 1) return null;
    if (selection.components.length || selection.junctions.length) return null;
    const w = view.layout.wires.find((x) => x.id === selection.wires[0]);
    const route = w && wireRoute(view, w);
    if (!w || !route || route.length < 2) return null;
    const i = pickedSegment(segmentPick, w.id, route);
    if (i === null) return null;
    const [a, b] = [route[i]!, route[i + 1]!];
    return {
      index: i,
      x: Math.min(a.x, b.x) - 7,
      y: Math.min(a.y, b.y) - 7,
      width: Math.abs(b.x - a.x) + 14,
      height: Math.abs(b.y - a.y) + 14,
    };
  })();

  // Unconnected crossings of the drawing being shown (including a live drag preview).
  // Bounded work (s20r6): past OVERLAY_WORK the overlays are cut short and the view says so.
  const crossingsReport = useMemo(() => wireCrossingsReport(view), [view]);
  const crossings = crossingsReport.crossings;
  // Wires the bounded routing drew with a simple shape (very large projects, s20r4).
  const limited = routingLimited(doc);
  // Wires drawn where they read as a connection they are not (s21r): said, never hidden.
  const conflicts = useMemo(() => routeConflicts(doc), [doc]);
  const conflicted = useMemo(() => new Set(conflicts.wires), [conflicts]);
  // Branch points of wires of one node (s20r): drawn with a junction-style dot.
  const branchesReport = useMemo(() => sameNodeBranchesReport(view), [view]);
  const branches = branchesReport.points;
  const overlaysLimited = crossingsReport.limited || branchesReport.limited;
  // The conflict note's lines: per kind, the wires (named, so they can be found), terminals drawn
  // on top of each other, and what the bounded check could not reach (s21r review r5).
  const conflictLines = useMemo(() => {
    const lines: { key: MessageKey; ids: string; kind: string }[] = [];
    const list = (ids: readonly string[]) =>
      ids.length > 12 ? `${ids.slice(0, 12).join(', ')}, … (+${ids.length - 12})` : ids.join(', ');
    for (const kind of ['wire', 'pin', 'body'] as const)
      if (conflicts.kinds[kind].length)
        lines.push({
          key: `canvas.routeConflict.${kind}`,
          ids: list(conflicts.kinds[kind]),
          kind,
        });
    if (conflicts.stacked.length)
      lines.push({
        key: 'canvas.routeConflict.stacked',
        ids: list(conflicts.stacked.map((t) => t.terminals.join(' / '))),
        kind: 'stacked',
      });
    return lines;
  }, [conflicts]);
  // The same resolved colours as the 3D view (wireColors.ts).
  const wireColors = useMemo(() => resolveWireColors(view), [view]);
  const hopR = hopRadius(camera.scale);
  const hopsOver = useMemo(() => {
    const m = new Map<string, Point[]>();
    for (const c of crossings) m.set(c.over, [...(m.get(c.over) ?? []), c]);
    return m;
  }, [crossings]);

  // WCAG 2.5.8: how far each pin and junction takes pointer input at this zoom (hitRadius.ts).
  const hitR = useMemo(() => {
    const keys: string[] = [];
    const targets: { at: Point; base: number }[] = [];
    const levers: HitBox[] = [];
    for (const c of view.components) {
      for (const term of CATALOG[c.type].terminals) {
        keys.push(`${c.id}\u0000${term.id}`);
        targets.push({ at: terminalPosition(view, c.id, term.id)!, base: 9 });
      }
      const a = SYMBOLS[c.type].actuator;
      const at = view.layout.components[c.id];
      if (!a || !at) continue;
      const p = rotatePoint({ x: a[0], y: a[1] }, at.rotation);
      const q = rotatePoint({ x: a[2], y: a[3] }, at.rotation);
      levers.push({
        minX: at.x + Math.min(p.x, q.x),
        minY: at.y + Math.min(p.y, q.y),
        maxX: at.x + Math.max(p.x, q.x),
        maxY: at.y + Math.max(p.y, q.y),
      });
    }
    for (const j of view.layout.junctions) {
      keys.push(j.id);
      targets.push({ at: j, base: 8 });
    }
    const radii = hitRadii(
      {
        targets,
        wires: view.layout.wires.flatMap((w) => {
          const points = wireRoute(view, w);
          return points ? [{ points }] : [];
        }),
        bodies: levers,
        ownBodies: componentBoxes(view),
      },
      camera.scale,
    );
    return new Map(keys.map((k, i) => [k, radii[i]!]));
  }, [view, camera.scale]);

  const selected = useMemo(
    () => ({
      components: new Set(selection.components),
      wires: new Set(selection.wires),
      junctions: new Set(selection.junctions),
    }),
    [selection],
  );

  // Terminals with two or more wire ends get a junction dot, like a junction; so does a direct
  // terminal-to-terminal contact (a real connection, drawn as one).
  const contactAt = new Map<string, string>();
  for (const w of contacts(view))
    for (const end of [w.from, w.to])
      if (end.kind === 'terminal') contactAt.set(`${end.component}\u0000${end.terminal}`, w.id);
  const endCounts = new Map<string, number>();
  for (const w of view.layout.wires) {
    for (const end of [w.from, w.to]) {
      if (end.kind === 'terminal') {
        const k = `${end.component}\u0000${end.terminal}`;
        endCounts.set(k, (endCounts.get(k) ?? 0) + 1);
      }
    }
  }

  // Canvas values are deliberately sparse (dense-result UX): supplies always, other parts
  // only when selected or probed. Details live in the inspector and on probes.
  const probedParts = new Set(
    probes.filter((p) => p.kind === 'current').map((p) => (p as { component: string }).component),
  );
  const overstressed = new Set(
    outcome?.ok
      ? warningsFor(doc, outcome)
          .filter((w) => w.kind === 'absolute')
          .map((w) => w.component)
      : [],
  );
  const issues = simActive ? [] : checksFor(doc);
  const markers = issues.flatMap((i) =>
    i.code === 'terminals_touching'
      ? [{ code: i.code, component: i.components[0]!, terminal: i.terminals![0]! }]
      : i.code === 'partially_wired' ||
          i.code === 'wire_over_terminal' ||
          // Sprint 21: both supply pins of a part on one net.
          i.code === 'supply_pins_shorted'
        ? (i.terminals ?? []).map((term) => ({
            code: i.code,
            component: i.components[0]!,
            terminal: term,
          }))
        : [],
  );
  const viewW = Math.max(1, size.w) / camera.scale;
  const viewH = Math.max(1, size.h) / camera.scale;
  const hint = probeMode
    ? 'canvas.hint.probe'
    : simActive
      ? 'canvas.hint.running'
      : placing
        ? 'canvas.hint.placing'
        : mode.kind === 'wiring'
          ? 'canvas.hint.wiring'
          : selection.wires.length === 1 &&
              selection.components.length === 0 &&
              selection.junctions.length === 0
            ? 'canvas.hint.wire'
            : 'canvas.hint.idle';

  return (
    <div
      class={`canvas-wrap${simActive ? ' running' : ''}${
        size.h > 0 && size.h < SHORT_VIEW_PX ? ' view-short' : ''
      }`}
      dir="ltr"
    >
      <svg
        ref={svgRef}
        class={`canvas mode-${probeMode ? 'probe' : placing ? 'placing' : mode.kind}`}
        data-testid="canvas"
        viewBox={`${camera.x} ${camera.y} ${viewW} ${viewH}`}
        tabindex={0}
        aria-label={t('canvas.label')}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={releaseButton}
        onLostPointerCapture={releaseButton}
        // focusout bubbles from the focused part (blur would not): any focus loss releases.
        onFocusOut={(e: FocusEvent) => {
          releaseKeyHeld();
          const to = e.relatedTarget as Node | null;
          if (!to || !svgRef.current?.contains(to)) kbReset();
        }}
        onPointerLeave={() => setCursor(null)}
        onWheel={onWheel}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onContextMenu={(e) => e.preventDefault()}
      >
        <defs>
          <pattern id="grid" width={GRID} height={GRID} patternUnits="userSpaceOnUse">
            <circle cx={0} cy={0} r={1.2} class="grid-dot" />
            <circle cx={GRID} cy={0} r={1.2} class="grid-dot" />
            <circle cx={0} cy={GRID} r={1.2} class="grid-dot" />
            <circle cx={GRID} cy={GRID} r={1.2} class="grid-dot" />
          </pattern>
        </defs>
        <rect
          x={camera.x}
          y={camera.y}
          width={viewW}
          height={viewH}
          fill="url(#grid)"
          class="grid"
        />

        <g class="wires">
          {view.layout.wires.map((w) => {
            const route = wireRoute(view, w);
            if (!route) return null;
            return (
              <g
                key={w.id}
                data-hit="wire"
                data-id={w.id}
                data-color={wireColors.get(w.id)?.color ?? 'neutral'}
                data-color-source={wireColors.get(w.id)?.source}
                data-conflict={conflicted.has(w.id) ? 'true' : undefined}
                class={`${selected.wires.has(w.id) ? 'wire-group selected' : 'wire-group'}${kbWirePoint?.wire === w.id ? ' kb-wire-target' : ''}`}
                data-kb-wire-target={kbWirePoint?.wire === w.id ? 'true' : undefined}
                style={{ '--wire-color': wireColors.get(w.id)?.hex }}
              >
                {conflicted.has(w.id) && (
                  <>
                    {/* s21r review r5: a dashed halo (a shape, not only a colour) marks a wire
                        drawn where it may look connected; its title names the case. */}
                    <title>{t('canvas.routeConflict.wireTitle', { id: w.id })}</title>
                    <polyline
                      class="wire-conflict-halo"
                      data-testid="wire-conflict-halo"
                      points={points(route)}
                    />
                  </>
                )}
                <polyline class="wire-hit" points={points(route)} />
                <path class="wire" d={wirePath(route, hopsOver.get(w.id), hopR)} />
              </g>
            );
          })}
        </g>

        {/* Bridges (line hops) at unconnected crossings: visual only, never topology. The
            arc is redrawn over a canvas-coloured casing so it reads as passing OVER the
            other wire. Junction dots, not bridges, mark real connections. */}
        <g class="wire-bridges">
          {crossings.map((c) => (
            <g
              key={`${c.over}.${c.under}.${c.x}.${c.y}`}
              class={selected.wires.has(c.over) ? 'wire-bridge selected' : 'wire-bridge'}
              style={{ '--wire-color': wireColors.get(c.over)?.hex }}
              data-testid="wire-bridge"
              data-over={c.over}
              data-under={c.under}
              data-x={c.x}
              data-y={c.y}
            >
              <path class="wire-bridge-casing" d={hopArc(c, hopR)} />
              <path class="wire" d={hopArc(c, hopR)} />
            </g>
          ))}
        </g>

        <g class="components">
          {view.components.map((c) => (
            <ComponentView
              key={c.id}
              doc={view}
              component={c}
              selected={selected.components.has(c.id)}
              {...selectionProps(c.id)}
              typeName={catalogText(state.locale, CATALOG[c.type].nameKey)}
              onFocus={(el) => {
                // A pointer focus never moves the view. After the render: the hint may change.
                if (!pointerDown.current && el.matches(':focus-visible'))
                  requestAnimationFrame(() =>
                    reveal(el.querySelector('.focus-ring')!.getBoundingClientRect()),
                  );
                if (!several && !pointerDown.current && !selected.components.has(c.id)) {
                  store.select({ ...emptySelection(), components: [c.id] });
                }
              }}
              result={outcome?.ok ? outcome.components[c.id] : undefined}
              showRuntime={
                c.type === 'instrument.lab_psu' ||
                selected.components.has(c.id) ||
                probedParts.has(c.id)
              }
              symbolState={{
                closed: c.params.closed === true,
                motion: c.params.motion === true,
                // Solved module state (Sprint 10): presentation only.
                outputHigh: outcome?.ok
                  ? outcome.components[c.id]?.state?.output === 'high'
                  : false,
                pressed: pressed.has(c.id),
                // Solved part states (Sprint 10): presentation of the result, never an input.
                energized: outcome?.ok
                  ? outcome.components[c.id]?.state?.energized === true
                  : false,
                sounding: outcome?.ok ? outcome.components[c.id]?.state?.sounding === true : false,
                // Sprint 12: the LCD shows exactly what the engine reports (blank without it).
                lcd:
                  c.type === 'display.lcd1602_i2c' && outcome?.ok
                    ? lcdView(outcome.components[c.id]?.state)
                    : undefined,
                // Sprint 19B: a logic gate's solved output level (X marked on the symbol).
                gateOutput:
                  c.type.startsWith('logic.') && outcome?.ok
                    ? (outcome.components[c.id]?.state?.gateOutput as string | undefined)
                    : undefined,
                // L3: a packaged device's output levels, by output terminal.
                gateOutputs:
                  c.type === 'logic.quad_and' && outcome?.ok
                    ? Object.fromEntries(
                        (outcome.components[c.id]?.logic?.gates ?? []).map((g) => [
                          g.output.pin,
                          g.output.level,
                        ]),
                      )
                    : undefined,
                // Sprint 15: the servo's horn at the angle the engine or the runtime reports.
                servoAngle:
                  c.type === 'component.servo_sg90' && outcome?.ok
                    ? servoAngle(outcome.components[c.id]?.state)
                    : undefined,
              }}
              overstressed={overstressed.has(c.id)}
              pinLevels={
                'runtime' in state.sim && state.sim.runtime?.board === c.id
                  ? state.sim.runtime.gpio
                  : undefined
              }
            />
          ))}
        </g>

        <g class="terminals">
          {view.components.flatMap((c) =>
            CATALOG[c.type].terminals.map((term) => {
              const p = terminalPosition(view, c.id, term.id)!;
              const ends = endCounts.get(`${c.id}\u0000${term.id}`) ?? 0;
              const contact = contactAt.get(`${c.id}\u0000${term.id}`);
              const kbComponent =
                kb.mode === 'pins' ? kb.component : kb.mode === 'wiring' ? kb.from.component : '';
              const kbPin = kbComponent === c.id;
              const kbCurrentKey = kbPinKey === `${c.id}\u0000${term.id}`;
              const kbCurrent = kbPin && kbCurrentKey;
              const kbRepick = kbRepickEnd === `${c.id}\u0000${term.id}`;
              const kbSource = (kb.mode === 'wiring' && kbCurrent) || kbRepick;
              const kbTarget =
                kbCandidate?.pin?.component === c.id && kbCandidate.pin.terminal === term.id;
              return (
                <g key={`${c.id}.${term.id}`}>
                  {(ends >= 2 || contact) && (
                    <circle
                      class={contact ? 'junction-dot contact-dot' : 'junction-dot'}
                      data-testid={contact ? `contact-${c.id}.${term.id}` : undefined}
                      data-contact={contact}
                      cx={p.x}
                      cy={p.y}
                      r={4.5}
                    />
                  )}
                  <g
                    class={`${ends > 0 ? 'terminal connected' : 'terminal'}${kbPin ? ' kb-pin' : ''}${kbSource ? ' kb-source' : ''}${kbTarget ? ' kb-target' : ''}`}
                    data-hit="terminal"
                    data-component={c.id}
                    data-terminal={term.id}
                    data-kb-candidate={kbTarget ? 'true' : undefined}
                    tabindex={kbPin ? (kbCurrent ? 0 : -1) : undefined}
                    role={kbPin ? 'button' : undefined}
                    aria-label={
                      kbPin ? pinLabel({ component: c.id, terminal: term.id }) : undefined
                    }
                  >
                    <circle
                      class="terminal-hit"
                      cx={p.x}
                      cy={p.y}
                      r={hitR.get(`${c.id}\u0000${term.id}`)}
                    />
                    <circle class="terminal-mark" cx={p.x} cy={p.y} r={3.5} />
                    {(kbPin || kbTarget || kbRepick) && (
                      <circle class="kb-ring" cx={p.x} cy={p.y} r={11} />
                    )}
                  </g>
                </g>
              );
            }),
          )}
        </g>

        {/* Sprint 20 (s20r): where wires of one node branch off a run they share. Drawn like
            a junction (electrical junctions must be explicit), but presentation only: never a
            junction object, never selectable, no effect on connectivity. */}
        <g class="wire-branches">
          {branches.map((p) => (
            <circle
              key={`${p.x},${p.y}`}
              class="junction-dot wire-branch-dot"
              data-testid="wire-branch"
              data-x={p.x}
              data-y={p.y}
              cx={p.x}
              cy={p.y}
              r={4.5}
            />
          ))}
        </g>

        <g class="junctions">
          {view.layout.junctions.map((j) => (
            <g
              key={j.id}
              data-hit="junction"
              data-id={j.id}
              class={`${selected.junctions.has(j.id) ? 'junction selected' : 'junction'}${kbRepickJunction === j.id ? ' kb-source' : ''}${kbJunctionTarget === j.id ? ' kb-target' : ''}`}
              data-kb-candidate={kbJunctionTarget === j.id ? 'true' : undefined}
            >
              <circle class="junction-hit" cx={j.x} cy={j.y} r={hitR.get(j.id)} />
              <circle
                class="junction-dot"
                cx={j.x}
                cy={j.y}
                r={4.5}
                // A name needs a role (WCAG 4.1.2). A graphic: no Tab stop, nothing added to the
                // pointer target.
                role="img"
                aria-label={t('canvas.junctionLabel', { id: j.id })}
              />
              {selected.junctions.has(j.id) && (
                <circle class="junction-selected-ring" cx={j.x} cy={j.y} r={9} />
              )}
              {(kbRepickJunction === j.id || kbJunctionTarget === j.id) && (
                <circle class="kb-ring" cx={j.x} cy={j.y} r={11} />
              )}
            </g>
          ))}
          {/* Slice 5: the point where a keyboard wire would split the candidate wire. */}
          {kbWirePoint && (
            <g
              class="kb-target kb-wire-point"
              data-kb-candidate="true"
              data-kb-wire={kbWirePoint.wire}
              data-x={kbWirePoint.at.x}
              data-y={kbWirePoint.at.y}
            >
              <circle class="junction-dot" cx={kbWirePoint.at.x} cy={kbWirePoint.at.y} r={4.5} />
              <circle class="kb-ring" cx={kbWirePoint.at.x} cy={kbWirePoint.at.y} r={11} />
            </g>
          )}
        </g>

        {chosenSegment && (
          <rect
            class="segment-chosen"
            data-testid="segment-highlight"
            data-segment={chosenSegment.index}
            x={chosenSegment.x}
            y={chosenSegment.y}
            width={chosenSegment.width}
            height={chosenSegment.height}
            rx={4}
            aria-hidden="true"
          />
        )}

        <g class="check-markers">
          {markers.map((m) => {
            const p = terminalPosition(view, m.component, m.terminal);
            if (!p) return null;
            return (
              <circle
                key={`${m.code}.${m.component}.${m.terminal}`}
                class={`check-marker check-${m.code}`}
                data-testid={`check-marker-${m.component}.${m.terminal}`}
                data-code={m.code}
                cx={p.x}
                cy={p.y}
                r={11}
              />
            );
          })}
        </g>

        <g class="probes">
          {probes.map((p) => {
            const at = probeAnchor(p, view);
            if (!at) return null;
            const reading = readProbe(p, view, outcome?.ok ? outcome : null);
            const value =
              reading.value === null
                ? t('probe.noValue')
                : formatResult(state.locale, reading.value, reading.quantity);
            const label = t(p.kind === 'current' ? 'probe.currentLabel' : 'probe.voltageLabel', {
              point: probeTargetName(p),
              value,
            });
            return (
              <g
                key={p.id}
                class={`probe probe-${p.kind}`}
                data-testid={`probe-${probeTargetName(p)}`}
              >
                <path class="probe-pin" d={`M${at.x} ${at.y} l8 -14 h4 l-8 14 z`} />
                {/* A current probe sits on the part's centre: its label goes above the part's
                    reference label, or, for an upright part (whose labels are on its right),
                    to its left. A voltage label sits up and to the left of its pin. */}
                <text class="probe-label" {...placeProbeLabel(p, at, view, label)}>
                  {label}
                </text>
              </g>
            );
          })}
        </g>

        {mode.kind === 'wiring' && (
          <polyline
            class="wire wire-preview"
            points={points(autoRoute([mode.fromPos, ...mode.vertices, mode.cursor], routeObs))}
          />
        )}
        {mode.kind === 'rubber' && (
          <rect
            class="rubber-band"
            x={Math.min(mode.start.x, mode.current.x)}
            y={Math.min(mode.start.y, mode.current.y)}
            width={Math.abs(mode.current.x - mode.start.x)}
            height={Math.abs(mode.current.y - mode.start.y)}
          />
        )}
        {placing && cursor && (
          <g
            class={ghostValid ? 'ghost' : 'ghost ghost-invalid'}
            data-testid="placement-ghost"
            data-valid={ghostValid ? 'true' : 'false'}
            transform={`translate(${cursor.x} ${cursor.y})`}
          >
            {SYMBOLS[placing].draw()}
          </g>
        )}
      </svg>
      <div class="canvas-controls view-controls" role="group" aria-label={t('canvas.controls')}>
        <button
          type="button"
          class={probeMode ? 'icon-button active' : 'icon-button'}
          data-testid="canvas-probe"
          aria-pressed={probeMode}
          aria-label={t('probe.tool')}
          title={t('probe.tool')}
          onClick={() => onProbeModeChange(!probeMode)}
          onKeyDown={(e: KeyboardEvent) => {
            if (e.key !== 'Escape' || !probeMode) return;
            e.preventDefault();
            e.stopPropagation();
            onProbeModeChange(false);
            kbAnnounce(t('probe.kb.off'));
          }}
        >
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" class="control-icon">
            <path d="M3 17 L9 11 M9 11 l6 -8 l2 2 l-8 6 z" />
          </svg>
        </button>
        {/* One row: a taller column would cover pins of the drawing. */}
        <div class="view-tool-row">
          {!readOnly && (
            <button
              type="button"
              class={several ? 'icon-button several-toggle active' : 'icon-button several-toggle'}
              data-testid="canvas-several"
              aria-pressed={several}
              aria-label={t('multi.tool')}
              title={t('multi.tool')}
              // Escape leaves the mode from here too, as it does on the drawing. A pending
              // placement is cancelled first (the editor's own Escape listener does that).
              onKeyDown={(e: KeyboardEvent) => {
                if (e.key !== 'Escape' || !several || placing) return;
                e.preventDefault();
                e.stopPropagation();
                // One level at a time, in the drawing's order: probe mode, (an armed part, above),
                // an interaction in progress, then the selection and the mode.
                if (probeMode) {
                  onProbeModeChange(false);
                  kbAnnounce(t('probe.kb.off'));
                  return;
                }
                if (mode.kind !== 'idle') {
                  setMode({ kind: 'idle' });
                  return;
                }
                setSeveralOn(false);
                store.select(emptySelection());
                kbAnnounce(t('multi.cleared'));
              }}
              onClick={() => {
                setSeveralOn(!several);
                kbAnnounce(
                  several
                    ? t('multi.off')
                    : t('multi.on', { selected: countText(store.state.selection) }),
                );
              }}
            >
              <svg
                viewBox="0 0 20 20"
                width="18"
                height="18"
                aria-hidden="true"
                class="control-icon"
              >
                <path d="M3 6V3h3M9 3h2M14 3h3v3M17 9v2M3 9v2M3 14v3h3M9 17h2M6 10l3 3l8-4" />
              </svg>
            </button>
          )}
          <button
            type="button"
            class="icon-button"
            aria-label={t('canvas.zoomIn')}
            title={t('canvas.zoomIn')}
            onClick={() => zoomAt(1.25)}
          >
            +
          </button>
        </div>
        <button
          type="button"
          class="icon-button"
          aria-label={t('canvas.zoomOut')}
          title={t('canvas.zoomOut')}
          onClick={() => zoomAt(0.8)}
        >
          −
        </button>
        <button
          type="button"
          class="icon-button"
          data-testid="canvas-fit"
          aria-label={t('canvas.zoomFit')}
          title={t('canvas.zoomFit')}
          onClick={fit}
        >
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" class="control-icon">
            <path d="M3 8V3h5M12 3h5v5M17 12v5h-5M8 17H3v-5" />
          </svg>
        </button>
        {/* The single-pointer alternative to dragging the drawing. */}
        <PanButtons
          view="canvas"
          onPan={(dx, dy) => setCamera((c) => panCamera(c, size, dx, dy))}
        />
      </div>
      <div
        class="visually-hidden"
        role="status"
        aria-live="polite"
        data-testid="kbwire-status"
        dir={state.locale.dir}
      >
        {kbMessage}
      </div>
      {(!readOnly ||
        overlaysLimited ||
        conflictLines.length > 0 ||
        conflicts.unchecked.length > 0) && (
        <ScrollNote
          class="canvas-hint"
          dir={state.locale.dir}
          data-testid="canvas-hint"
          onResize={revealFocused}
        >
          {!readOnly &&
            t(
              several && mode.kind === 'idle' && !placing && !probeMode
                ? 'canvas.hint.several'
                : hint,
              {
                enter: isolateLtr('Enter'),
                w: isolateLtr('W'),
                prev: isolateLtr('['),
                next: isolateLtr(']'),
                esc: isolateLtr('Esc'),
              },
            )}
          {overlaysLimited && (
            <div class="view-note-warning" role="status" data-testid="canvas-overlay-limit">
              {t('canvas.overlayLimit')}
            </div>
          )}
          {conflictLines.length > 0 && (
            <div class="view-note-warning" role="status" data-testid="canvas-route-conflict">
              {t('canvas.routeConflict')}
              <ul class="view-note-list">
                {conflictLines.map((l) => (
                  <li key={l.kind} data-kind={l.kind}>
                    {t(l.key, { ids: isolateLtr(l.ids) })}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {conflicts.unchecked.length > 0 && (
            <div
              class="view-note-warning"
              role="status"
              data-testid="canvas-route-conflict-unchecked"
            >
              {t('canvas.routeConflict.unchecked', {
                ids: isolateLtr(
                  conflicts.unchecked.length > 12
                    ? `${conflicts.unchecked.slice(0, 12).join(', ')}, … (+${conflicts.unchecked.length - 12})`
                    : conflicts.unchecked.join(', '),
                ),
              })}
            </div>
          )}
          {!readOnly && limited.length > 0 && (
            <div class="view-note-warning" role="status" data-testid="canvas-route-limit">
              {t('canvas.routeLimit', { count: limited.length })}
            </div>
          )}
        </ScrollNote>
      )}
    </div>
  );
}

function ComponentView({
  doc,
  component: c,
  selected,
  current,
  selectionState,
  typeName,
  onFocus,
  result,
  showRuntime,
  symbolState,
  overstressed,
  pinLevels,
}: {
  doc: ProjectDocument;
  component: ComponentInstance;
  selected: boolean;
  /** The only selected item: `aria-current`. */
  current: boolean;
  /** "selected" / "not selected" as part of the name (partState.ts), else empty. */
  selectionState: string;
  typeName: string;
  onFocus(el: SVGGElement): void;
  /** Solved values while a simulation runs; runtime state, never part of the document. */
  result: ComponentResult | undefined;
  showRuntime: boolean;
  symbolState: SymbolState;
  /** Solved operating point beyond the part's datasheet absolute maximum (warning only). */
  overstressed: boolean;
  /** ESP32 board only, while a session runs: live pad levels (ephemeral runtime view). */
  pinLevels?: Record<number, GpioLevel>;
}) {
  const { locale } = useAppState();
  const t = useT();
  const runtime = result && showRuntime ? runtimeLabel(result, locale, t) : '';
  const def = SYMBOLS[c.type];
  const switchState =
    c.type === 'component.toggle_switch'
      ? t(symbolState.closed ? 'switch.state.closed' : 'switch.state.open')
      : c.type === 'component.push_button'
        ? t(symbolState.pressed ? 'switch.state.pressed' : 'switch.state.released')
        : '';
  // The motion sensor's state is part of its name only (nothing extra is drawn).
  const motionState =
    c.type === 'sensor.pir_hc_sr501'
      ? t(symbolState.motion ? 'switch.state.motion' : 'switch.state.noMotion')
      : '';
  const p = doc.layout.components[c.id]!;
  const box = componentBox(doc, c);
  const cx = (box.minX + box.maxX) / 2;
  const cy = (box.minY + box.maxY) / 2;
  const values = valueLabel(c, (q) => formatQuantity(locale, q));
  // A two-terminal part turned upright has its wires above and below it: its labels go beside
  // the body instead of across those wires (Sprint 5 result-density polish).
  const upright =
    (p.rotation === 90 || p.rotation === 270) &&
    CATALOG[c.type].terminals.length === 2 &&
    c.type !== 'component.ground';
  const side = upright ? { x: box.maxX + 10, anchor: 'start' } : { x: cx, anchor: 'middle' };
  const below = values || switchState;
  // A character display's content, for assistive technology: verbatim, as an LTR run.
  const screen =
    c.type === 'display.lcd1602_i2c' && symbolState.lcd
      ? symbolState.lcd.displayOn && symbolState.lcd.lines.some((l) => l.trim())
        ? t('lcd.screen', {
            line1: isolateLtr(symbolState.lcd.lines[0].trimEnd()),
            line2: isolateLtr(symbolState.lcd.lines[1].trimEnd()),
          })
        : t('lcd.blank')
      : '';
  // WCAG 2.5.3 (Label in Name): the name starts with what is drawn beside the part (its
  // reference, then its value or switch state), as one run; the type and the rest follow.
  const drawn = values || switchState;
  const name = drawn
    ? t('canvas.componentLabelWithText', { ref: c.id, text: drawn, type: typeName })
    : t('canvas.componentLabel', { ref: c.id, type: typeName });
  return (
    <>
      {/* The "not simulated" note is the Uno's aria-describedby target. It sits BESIDE the button, not
          inside it, so a screen reader does not read it twice (once as content, once as description). */}
      {c.type === 'board.arduino_uno_r3' && (
        <desc id={`uno-limits-${c.id}`}>{t('unoboard.limits')}</desc>
      )}
      <g
        data-hit="component"
        data-id={c.id}
        data-type={c.type}
        data-selected={selected ? 'true' : 'false'}
        class={`component${selected ? ' selected' : ''}${overstressed ? ' overstressed' : ''}`}
        data-overstressed={overstressed ? 'true' : undefined}
        tabindex={0}
        role="button"
        aria-current={current ? 'true' : undefined}
        aria-label={[name, motionState, screen, selectionState].filter(Boolean).join(', ')}
        aria-describedby={c.type === 'board.arduino_uno_r3' ? `uno-limits-${c.id}` : undefined}
        data-closed={c.type === 'component.toggle_switch' ? String(symbolState.closed) : undefined}
        data-pressed={c.type === 'component.push_button' ? String(symbolState.pressed) : undefined}
        data-energized={c.type === 'component.relay' ? String(!!symbolState.energized) : undefined}
        data-motion={c.type === 'sensor.pir_hc_sr501' ? String(!!symbolState.motion) : undefined}
        data-output={
          c.type === 'sensor.pir_hc_sr501' || c.type === 'sensor.hc_sr04'
            ? symbolState.outputHigh
              ? 'high'
              : 'low'
            : undefined
        }
        data-backlight={
          c.type === 'display.lcd1602_i2c' ? String(!!symbolState.lcd?.backlight) : undefined
        }
        data-sounding={c.type === 'component.buzzer' ? String(!!symbolState.sounding) : undefined}
        data-angle={
          c.type === 'component.servo_sg90'
            ? String(symbolState.servoAngle ?? SERVO_REST_DEG)
            : undefined
        }
        onFocus={(e) => onFocus(e.currentTarget)}
      >
        <rect
          class="focus-ring"
          x={box.minX - 8}
          y={box.minY - 8}
          width={box.maxX - box.minX + 16}
          height={box.maxY - box.minY + 16}
          rx={4}
        />
        <rect
          class="component-hit"
          x={box.minX - 4}
          y={box.minY - 4}
          width={box.maxX - box.minX + 8}
          height={box.maxY - box.minY + 8}
        />
        <g class="symbol" transform={`translate(${p.x} ${p.y}) rotate(${p.rotation})`}>
          {/* Components sit ON TOP of wires: an opaque knock-out behind the line-art symbol, so a
            wire routed across a part is drawn passing behind it rather than through it. */}
          <rect
            class="symbol-knockout"
            x={def.bbox[0]}
            y={def.bbox[1]}
            width={def.bbox[2] - def.bbox[0]}
            height={def.bbox[3] - def.bbox[1]}
          />
          {def.draw(symbolState)}
          {def.actuator && (
            <rect
              class="actuator"
              data-hit="actuator"
              data-id={c.id}
              data-testid={`actuator-${c.id}`}
              x={def.actuator[0]}
              y={def.actuator[1]}
              width={def.actuator[2] - def.actuator[0]}
              height={def.actuator[3] - def.actuator[1]}
            />
          )}
          {c.type === 'component.led' &&
            result &&
            result.current !== null &&
            result.current > 0 && (
              // Visual cue only: opacity follows the solved forward current (full at 20 mA). It is
              // not a photometric model and feeds nothing back into the simulation.
              <polygon
                class="led-glow"
                points="-12,-12 -12,12 12,0"
                style={{
                  fill: ledLook(c.params.model).color,
                  fillOpacity: Math.min(1, Math.max(0.08, (result.current ?? 0) / 0.02)),
                }}
              />
            )}
          {c.type === 'component.rgb_led' &&
            result?.currents &&
            // Each channel's emitter glows by ITS solved current, in its datasheet colour: the mix
            // the eye sees is whatever the circuit drives, never a selected colour.
            RGB_CHANNELS.map(({ id, y }) => {
              const i = result.currents?.[id] ?? 0;
              return i !== null && i > 1e-6 ? (
                <polygon
                  key={id}
                  class="led-glow rgb-glow"
                  data-channel={id}
                  points={rgbTriangle(y)}
                  style={{
                    fill: RGB_LOOKS[id],
                    fillOpacity: Math.min(1, Math.max(0.08, i / 0.02)),
                  }}
                />
              ) : null;
            })}
          {c.type === 'display.led_matrix_8x8' &&
            result?.array &&
            // Each dot glows by ITS solved forward current (full at 20 mA): what the circuit drives.
            result.array.currents.map((i, k) =>
              i > 1e-6 ? (
                <circle
                  key={k}
                  class="led-glow matrix-glow"
                  data-dot={`${Math.floor(k / result.array!.cols) + 1}.${(k % result.array!.cols) + 1}`}
                  cx={MATRIX_COLS[k % result.array!.cols]}
                  cy={MATRIX_ROWS[Math.floor(k / result.array!.cols)]}
                  r={6}
                  style={{ fillOpacity: Math.min(1, Math.max(0.15, i / 0.02)) }}
                />
              ) : null,
            )}
        </g>
        {c.type === 'board.esp32_devkitc_wroom32' && (
          <BoardPins rotation={p.rotation} at={p} levels={pinLevels} />
        )}
        {c.type === 'display.led_matrix_8x8' && (
          <LinePins type={c.type} rotation={p.rotation} at={p} inward={matrixInward} />
        )}
        {SIDE_PIN_TYPES.has(c.type) && (
          <LinePins type={c.type} rotation={p.rotation} at={p} inward={sideInward} />
        )}
        {c.type !== 'component.ground' && (
          <text
            class="ref-label"
            x={side.x}
            y={upright ? cy - 6 : box.minY - 8}
            text-anchor={side.anchor}
          >
            {c.id}
          </text>
        )}
        {/* Not drawn in SVG: keeps the part's texts separate words for text-reading tools. */}{' '}
        {values && (
          <text
            class="value-label"
            x={side.x}
            y={upright ? cy + 14 : box.maxY + 20}
            text-anchor={side.anchor}
            data-testid={`value-${c.id}`}
          >
            {values}
          </text>
        )}
        {switchState && (
          <text
            class="switch-state"
            x={side.x}
            y={upright ? cy + 14 : box.maxY + 18}
            text-anchor={side.anchor}
          >
            {switchState}
          </text>
        )}
        {runtime && (
          <text
            class="runtime-label"
            x={side.x}
            y={upright ? cy + (below ? 34 : 14) : box.maxY + (values ? 42 : switchState ? 36 : 22)}
            text-anchor={side.anchor}
            data-testid={`result-${c.id}`}
          >
            {runtime}
          </text>
        )}
      </g>
      {/* Outside the part's button: its drawn pin names are not its label (WCAG 2.5.3). */}
      {c.type === 'board.arduino_uno_r3' && <UnoPins rotation={p.rotation} at={p} />}
    </>
  );
}

/** Solved values shown on the canvas while running. Styled apart from design values. */
function runtimeLabel(
  r: ComponentResult,
  locale: LocaleInfo,
  t: (key: MessageKey) => string,
): string {
  const i =
    r.current === null ? t('sim.results.undefined') : formatResult(locale, r.current, 'ampere');
  const v =
    r.voltage === null ? t('sim.results.undefined') : formatResult(locale, r.voltage, 'volt');
  switch (r.type) {
    case 'component.resistor':
    case 'component.push_button':
    case 'component.toggle_switch':
      return i;
    case 'component.led':
    case 'component.diode':
      return `${v} · ${i}`;
    case 'instrument.lab_psu':
      return `${v} · ${i} · ${t(`sim.badge.${r.mode ?? 'off'}`)}`;
    case 'component.potentiometer': {
      // Sprint POT-UNITS: the divider's output, the wiper's potential to GND.
      const w = r.state?.wiperVoltage;
      return typeof w === 'number' ? `W ${formatResult(locale, w, 'volt')}` : '';
    }
    case 'component.servo_sg90': {
      // Its position, not its supply current (not modelled, never shown as 0 A).
      const angle = servoAngle(r.state);
      return angle === undefined ? '' : formatAngle(locale, angle);
    }
    case 'logic.gate_and':
    case 'logic.gate_nand':
    case 'logic.gate_or':
    case 'logic.gate_nor':
    case 'logic.gate_xor':
    case 'logic.gate_not':
    case 'logic.quad_and': {
      // Sprint 21 (Phase 4): a logic part shows its output LEVELS on the canvas (compact, never
      // over its neighbours); its currents and voltages are in the Inspector's logic panel.
      const L = (l: string) => (l === 'high' ? 'H' : l === 'low' ? 'L' : l === 'off' ? '–' : '?');
      const gates = r.logic?.gates ?? [];
      if (!gates.length) return '';
      return gates.length === 1
        ? `Y = ${L(gates[0]!.output.level)}`
        : `Y ${gates.map((g) => `${g.unit}${L(g.output.level)}`).join(' ')}`;
    }
    default: {
      // Sprint 10 parts: their named currents ("R 12.1 mA · G 0 A · B 3.2 mA"), else V · I.
      if (r.currents) {
        return Object.entries(r.currents)
          .map(([k, val]) => {
            const short = `sim.part.short.${k}`;
            const label = isMessageKey(short) ? t(short) : t(`sim.part.current.${k}` as MessageKey);
            return `${label} ${val === null ? t('sim.results.undefined') : formatResult(locale, val, 'ampere')}`;
          })
          .join(' · ');
      }
      return r.voltage !== null || r.current !== null ? `${v} · ${i}` : '';
    }
  }
}

/** Design values shown beside a symbol (never simulation results). */
function valueLabel(c: ComponentInstance, fmt: (q: Quantity) => string): string {
  const q = (k: string) => {
    const v = c.params[k];
    return v && typeof v === 'object' ? fmt(v) : '';
  };
  switch (c.type) {
    case 'component.resistor':
      return q('resistance');
    case 'component.capacitor':
      return q('capacitance');
    // Sprint POT-UNITS: total resistance and wiper position (updated live while dragged).
    case 'component.potentiometer':
      return `${q('resistance')} · ${q('position')}`;
    case 'instrument.lab_psu':
      return `${q('setpointVoltage')} / ${q('currentLimit')}`;
    // Sprint 13 OS-03/OS-06: the simulated environment a sensor is set to, visible on the
    // circuit and updated live while its slider is dragged.
    case 'component.photoresistor':
      return q('illuminance');
    case 'sensor.hc_sr04':
      return q('distance');
    case 'sensor.dht22':
      return `${q('temperature')} · ${q('humidity')}`;
    default:
      return '';
  }
}

/**
 * Sprint 22 (P5): a probe label is placed at its preferred spot (probeLabelAt) unless that would
 * overlap a part's body or its reference/value label; then the first free alternative among the
 * mirrored and the above/below positions is used. Text extents are estimated from the CSS sizes
 * (probe 12 px bold ≈ 7.2 px per character; reference/value 14 px ≈ 8.4 px per character).
 */
function placeProbeLabel(p: Probe, at: Point, doc: ProjectDocument, text: string) {
  const first = probeLabelAt(p, at, doc);
  const w = text.length * 7.2;
  type Rect = { x0: number; y0: number; x1: number; y1: number };
  const rectOf = (c: { x: number; y: number; 'text-anchor': string }): Rect => {
    const x0 =
      c['text-anchor'] === 'end' ? c.x - w : c['text-anchor'] === 'middle' ? c.x - w / 2 : c.x;
    return { x0, y0: c.y - 12, x1: x0 + w, y1: c.y + 3 };
  };
  const obstacles: Rect[] = [];
  for (const c of doc.components) {
    const b = componentBox(doc, c);
    obstacles.push({ x0: b.minX, y0: b.minY, x1: b.maxX, y1: b.maxY });
    if (c.type === 'component.ground') continue;
    // Reference label above the body (or beside an upright two-terminal part), value label below.
    const pl = doc.layout.components[c.id];
    const upright =
      !!pl && (pl.rotation === 90 || pl.rotation === 270) && CATALOG[c.type].terminals.length === 2;
    const cx = (b.minX + b.maxX) / 2;
    const lw = Math.max(c.id.length * 8.4, 40);
    if (upright)
      obstacles.push({
        x0: b.maxX + 8,
        y0: (b.minY + b.maxY) / 2 - 22,
        x1: b.maxX + 10 + 80,
        y1: (b.minY + b.maxY) / 2 + 20,
      });
    else {
      obstacles.push({ x0: cx - lw / 2, y0: b.minY - 22, x1: cx + lw / 2, y1: b.minY - 4 });
      obstacles.push({ x0: cx - 40, y0: b.maxY + 6, x1: cx + 40, y1: b.maxY + 24 });
    }
  }
  const free = (r: Rect) =>
    !obstacles.some((o) => r.x0 < o.x1 && o.x0 < r.x1 && r.y0 < o.y1 && o.y0 < r.y1);
  const end = 'end' as const;
  const start = 'start' as const;
  const candidates: { x: number; y: number; 'text-anchor': 'start' | 'end' | 'middle' }[] = [first];
  // Then right/left of the pin, stepping away above and below it.
  for (const dy of [-10, 18, -26, 34, -42, 50, -58, 66])
    for (const [dx, anchor] of [
      [4, start],
      [-4, end],
    ] as const)
      candidates.push({ x: at.x + dx, y: at.y + dy, 'text-anchor': anchor });
  return candidates.find((c) => free(rectOf(c))) ?? first;
}

function probeLabelAt(p: Probe, at: Point, doc: ProjectDocument) {
  const end = 'end' as const;
  const start = 'start' as const;
  if (p.kind === 'net') return { x: at.x - 6, y: at.y - 18, 'text-anchor': end };
  const placement = doc.layout.components[p.component];
  const rotation = placement?.rotation ?? 0;
  if (p.kind === 'current') {
    return rotation === 90 || rotation === 270
      ? { x: at.x - 18, y: at.y + 4, 'text-anchor': end }
      : { x: at.x, y: at.y - 52, 'text-anchor': 'middle' as const };
  }
  // A terminal's wire leaves in its outward direction: keep the label off that line.
  const c = doc.components.find((x) => x.id === p.component);
  const offset = c && CATALOG[c.type].terminals.find((t) => t.id === p.terminal)?.offset;
  const out = offset ? rotatePoint(offset, rotation) : { x: -1, y: 0 };
  if (Math.abs(out.x) >= Math.abs(out.y)) {
    // Wire runs sideways: the label sits just above it, extending outward.
    return out.x < 0
      ? { x: at.x - 4, y: at.y - 10, 'text-anchor': end }
      : { x: at.x + 4, y: at.y - 10, 'text-anchor': start };
  }
  // Wire runs up or down: the label sits beside the terminal, clear of it.
  return { x: at.x + 14, y: out.y < 0 ? at.y - 4 : at.y + 16, 'text-anchor': start };
}

/** LED matrix pins (front and rear edges): the name sits 50 units in from the pin. */
const matrixInward = (o: Point): Point => ({ x: o.x, y: o.y - Math.sign(o.y) * 50 });
/** Module headers on the left edge (Sprint 12): the name sits just inside the body. */
const sideInward = (o: Point): Point => ({ x: o.x + 34, y: o.y });
/** Modules whose header pins are named on the canvas (their silkscreen tokens). */
const SIDE_PIN_TYPES: ReadonlySet<ComponentTypeId> = new Set<ComponentTypeId>([
  'sensor.hc_sr04',
  'sensor.dht22',
  'display.lcd1602_i2c',
  'component.servo_sg90',
]);

/**
 * A package's pin names as the lines they carry (Sprint 10, the LED matrix: R5, C2, ...; Sprint
 * 12, module headers: TRIG, ECHO, SDA, ...): technical tokens, drawn upright just inside each
 * pin, always LTR. Presentation only.
 */
function LinePins({
  type,
  rotation,
  at,
  inward,
}: {
  type: ComponentTypeId;
  rotation: Rotation;
  at: Point;
  inward: (offset: Point) => Point;
}) {
  return (
    <g class="board-pins" aria-hidden="true">
      {CATALOG[type].terminals.map((t) => {
        const label = rotatePoint(inward(t.offset), rotation);
        return (
          <text
            key={t.id}
            class={type === 'display.led_matrix_8x8' ? 'pin-label matrix-pin-label' : 'pin-label'}
            x={at.x + label.x}
            y={at.y + label.y + 3}
            text-anchor="middle"
            direction="ltr"
          >
            {t.id.toUpperCase()}
          </text>
        );
      })}
    </g>
  );
}

/**
 * Arduino Uno silkscreen: pin names (header pads are in the catalog), the four small LEDs, the
 * MCU marking and the short board label. Drawn upright at any rotation and always LTR (technical
 * tokens); presentation only. Pins the engine does not model are muted and dashed (shape cue).
 */
const UNO_SECOND_ROW = new Set(['aref', 'reset', 'nc']);
function UnoPins({ rotation, at }: { rotation: Rotation; at: Point }) {
  const t = useT();
  const place = (x: number, y: number) => {
    const r = rotatePoint({ x, y }, rotation);
    return { x: at.x + r.x, y: at.y + r.y + 3 };
  };
  const text = (
    id: string,
    content: string,
    cls: string,
    x: number,
    y: number,
    anchor = 'middle',
  ) => {
    const q = place(x, y);
    return (
      <text key={id} class={cls} x={q.x} y={q.y} text-anchor={anchor} direction="ltr">
        {content}
      </text>
    );
  };
  return (
    <g class="board-pins uno-pins" aria-hidden="true" data-testid="uno-pins">
      {UNO_HEADER_PADS.map((pad) => {
        const dir = pad.y < 0 ? 1 : -1;
        const second = UNO_SECOND_ROW.has(pad.id);
        const row = place(pad.x, pad.y + dir * (second ? 38 : 22));
        const a = place(pad.x, pad.y + dir * 8);
        const b = place(pad.x, pad.y + dir * 28);
        return (
          <g key={pad.id} data-pad={pad.id} data-simulated={pad.terminal ? 'true' : 'false'}>
            {second && <line class="uno-tick" x1={a.x} y1={a.y - 3} x2={b.x} y2={b.y - 3} />}
            <text
              class={pad.terminal ? 'uno-label' : 'uno-label uno-label-muted'}
              x={row.x}
              y={row.y}
              text-anchor="middle"
              direction="ltr"
            >
              {pad.label}
            </text>
          </g>
        );
      })}
      {UNO_LEDS.map((l) => text(l.id, l.label, 'uno-label', l.x + 12, l.y, 'start'))}
      {text('mcu', 'ATmega328P', 'uno-label uno-label-on-dark', 95, 84)}
      {text('icsp', 'ICSP', 'uno-label uno-label-muted', 219, -8, 'end')}
      <text
        class="uno-label uno-label-muted"
        x={place(95, 122).x}
        y={place(95, 122).y}
        text-anchor="middle"
        direction="ltr"
      >
        {t('unoboard.silk')}
      </text>
    </g>
  );
}

/**
 * ESP32 DevKitC pin names and, while a session runs, a live level dot on each driven or read pad
 * (Sprint 6). Drawn upright at any rotation (symbols carry no text), always LTR: pin names are
 * technical silkscreen tokens. Presentation only: never an electrical input.
 */
function BoardPins({
  rotation,
  at,
  levels,
}: {
  rotation: Rotation;
  at: Point;
  levels: Record<number, GpioLevel> | undefined;
}) {
  return (
    <g class="board-pins" aria-hidden="true">
      {ESP32_DEVKITC_WROOM32.pins.map((pin) => {
        const local = boardPinPosition(pin);
        const inward = local.x < 0 ? -40 : 40;
        const label = rotatePoint({ x: inward, y: local.y }, rotation);
        const dot = rotatePoint({ x: local.x < 0 ? -70 : 70, y: local.y }, rotation);
        const live = pin.gpio !== null ? levels?.[pin.gpio] : undefined;
        const usable = boardTerminalId(pin) !== undefined;
        return (
          <g key={`${pin.header}${pin.position}`}>
            <text
              class={usable ? 'pin-label' : 'pin-label pin-label-unavailable'}
              x={at.x + label.x}
              y={at.y + label.y + 3}
              text-anchor="middle"
              direction="ltr"
            >
              {pin.headerLabel}
            </text>
            {live && (
              <circle
                class={
                  // Sprint 15 (R4): a switching PWM pad is neither HIGH nor LOW. Sprint 17C: nor is
                  // a duty-0 or unsupported one, whose level is not established (O-R4-1).
                  live.pwm?.kind === 'wave'
                    ? 'pin-level pin-pwm'
                    : live.pwm?.kind === 'zero' || live.pwm?.kind === 'unsupported'
                      ? 'pin-level pin-unknown'
                      : live.level
                        ? 'pin-level pin-high'
                        : 'pin-level pin-low'
                }
                data-testid={`pin-level-${pin.gpio}`}
                data-level={String(live.level)}
                data-pwm={live.pwm?.kind}
                cx={at.x + dot.x}
                cy={at.y + dot.y}
                r={4}
              />
            )}
          </g>
        );
      })}
    </g>
  );
}
