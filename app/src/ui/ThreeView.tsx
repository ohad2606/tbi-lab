/**
 * The 3D view tab (Sprint 9): a derived 360° visualization of the circuit. It loads the 3D
 * renderer (and three.js) only when opened, re-derives the scene whenever the document changes,
 * and releases every GPU resource when closed. It never edits the project.
 *
 * If WebGL is unavailable (or the renderer cannot load) it shows a localized explanation; the
 * other views are unaffected.
 */

import { catalogText, isolateLtr } from '../i18n/i18n.js';
import { ScrollNote } from './scrollNote.js';
import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { viewerPan } from '../views/scene3d/camera.js';
import { PanButtons, SHORT_VIEW_PX } from './PanButtons.js';
import { CATALOG, emptySelection, type ComponentTypeId } from '@tbi-lab/domain';
import { sceneObstacles, type SceneDescription } from '../views/scene3d/scene.js';
import { deriveCheckedScene } from '../views/scene3d/checked.js';
import { actuators, pick } from '../views/scene3d/pick.js';
import { controlKind, controlState, pressControl, toggleControl } from './controls.js';
import { createHolds } from './holds.js';
import { toggledStateKey } from './partState.js';
import { partsSummary } from './partsSummary.js';
import { useAnnounce } from './useAnnounce.js';
import type { Obstacle } from '../views/scene3d/route3d.js';
import type { Viewer, ViewerStats } from '../views/scene3d/renderer.js';
import { liveLevels } from './liveLevels.js';
import { isSoftwareRenderer } from '../gpuInfo.js';
import {
  LAYERS,
  PRESETS,
  matchPreset,
  presetVisibility,
  readLayers,
  writeLayers,
  type LayerVisibility,
} from '../views/scene3d/layers.js';
import { useAppState, useStore, useT } from './context.js';
import { EndSeveralContext } from './selectionKeys.js';

type Status = 'loading' | 'ready' | 'unavailable' | 'failed';

/** The visualization layers preference (per browser; never part of a project): layers.ts. */
const storage = (): Storage | null => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};

/** One tilt step (15 degrees). */
const TILT_STEP = Math.PI / 12;

/** A press that moves less than this (px) is a click (selection); more is a camera drag. */
const CLICK_SLOP = 5;
const NO_PRESS: readonly string[] = [];
/** The scene without the controls' positions: equal keys need no rebuild. */
const structuralKey = (s: SceneDescription) =>
  JSON.stringify(s, (k, v: unknown) => (k === 'closed' && typeof v === 'boolean' ? undefined : v));

export function ThreeView() {
  const { doc, locale, sim, selection } = useAppState();
  const store = useStore();
  const t = useT();
  const endSeveral = useContext(EndSeveralContext);
  const host = useRef<HTMLDivElement>(null);
  const viewer = useRef<Viewer | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  /** How long the bundled glTF assets took to fetch and parse (once per page), ms. */
  const [assetMs, setAssetMs] = useState<number | null>(null);
  const [stats, setStats] = useState<ViewerStats | null>(null);
  const [layers, setLayers] = useState<LayerVisibility>(() => readLayers(storage()));
  const [layersOpen, setLayersOpen] = useState(false);
  const [short, setShort] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const update = () => setShort(el.clientHeight > 0 && el.clientHeight < SHORT_VIEW_PX);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [!doc]);
  const pan = (dx: number, dy: number) => viewer.current?.pan(...viewerPan(dx, dy));
  const layersButton = useRef<HTMLButtonElement>(null);
  const changeLayers = (next: LayerVisibility) => {
    setLayers(next);
    viewer.current?.setLayers(next);
    writeLayers(storage(), next);
  };
  const preset = matchPreset(layers);
  /** The reduced (software) tier draws no depth of field: the view says so, never pretends. */
  const dofUnavailable = stats?.dof === 'unavailable';
  // Development diagnostics (hidden): open the app with #diag3d to see the renderer readout.
  const diagnostics = typeof location !== 'undefined' && /(^|[#&])diag3d\b/.test(location.hash);
  // Sprint 13 OS-02: where the time of opening the 3D view goes (ms from opening): the renderer
  // chunk, the glTF assets, the viewer (context, environment, passes), the scene derivation, the
  // scene build, and the first rendered frame (shader compilation happens in it). Exposed as
  // `data-open-ms` for measurement; never shown.
  const opened = useRef(performance.now());
  const openMs = useRef<Record<string, number>>({});
  const mark = (k: string) => {
    if (openMs.current[k] === undefined)
      openMs.current[k] = Math.round(performance.now() - opened.current);
  };
  const scene = useMemo(() => {
    if (!doc) return null;
    const t = performance.now();
    // s21r (review r5): the drawn cables are checked too (checked.ts).
    const s = deriveCheckedScene(doc);
    openMs.current.derive ??= Math.round(performance.now() - t);
    return s;
  }, [doc]);
  // The text alternative of the drawing: which parts it shows (read as the view's description).
  const partsText = useMemo(
    () =>
      partsSummary(
        doc?.components.map((c) => c.type) ?? [],
        (type) => catalogText(locale, CATALOG[type as ComponentTypeId].nameKey),
        t,
      ),
    [doc?.components, locale, t],
  );
  const shownProject = useRef<string | null>(null);

  // Load the renderer once per opening; release everything on close.
  useEffect(() => {
    let cancelled = false;
    // The renderer chunk, then the bundled glTF assets (fetched once per page, never at start-up).
    import('../views/scene3d/renderer.js')
      .then(async (mod) => {
        mark('chunk');
        await mod.loadAssets();
        mark('assets');
        setAssetMs(mod.assetLoadStats()?.ms ?? null);
        return mod;
      })
      .then((mod) => {
        if (cancelled || !host.current) return;
        try {
          viewer.current = mod.createViewer(
            host.current,
            (s) => {
              if (s.renders >= 1 && openMs.current.update !== undefined) {
                mark('firstFrame');
                openMs.current.firstRenderCallMs ??= Math.round(s.renderMs);
              }
              setStats(s);
            },
            { layers: readLayers(storage()) },
          );
          mark('viewer');
          // Evidence capture (screenshots at fixed close-up cameras): the viewer is reachable from
          // the page only when this browser opted in. Never used by the product.
          try {
            if (localStorage.getItem('tbi-lab.3d.inspect') === '1')
              (host.current as unknown as { tbiViewer?: Viewer }).tbiViewer = viewer.current;
          } catch {
            /* storage unavailable */
          }
          setStatus('ready');
        } catch (e) {
          setStatus(e instanceof mod.WebGLUnavailableError ? 'unavailable' : 'failed');
        }
      })
      .catch(() => !cancelled && setStatus('failed'));
    return () => {
      cancelled = true;
      viewer.current?.dispose();
      viewer.current = null;
    };
  }, []);

  // The scene follows the document; a different project starts from the default camera.
  // A change of a control's state only (a switch flipped) does not rebuild the scene: the
  // actuator moves (setControls, below); anything else rebuilds it.
  const built = useRef<string | null>(null);
  useEffect(() => {
    if (status !== 'ready' || !scene || !viewer.current) return;
    const resetCamera = shownProject.current !== doc?.projectId;
    shownProject.current = doc?.projectId ?? null;
    const key = structuralKey(scene);
    if (resetCamera || built.current !== key) {
      built.current = key;
      const t = performance.now();
      viewer.current.update(scene, { resetCamera });
      openMs.current.updateMs ??= Math.round(performance.now() - t);
      mark('update');
    }
    // Evidence and browser tests (opted in, as tbiViewer): the scene the view shows.
    const h = host.current as unknown as {
      tbiViewer?: Viewer;
      tbiScene?: SceneDescription;
      tbiActuators?: ReturnType<typeof actuators>;
    };
    if (h?.tbiViewer) {
      h.tbiScene = scene;
      h.tbiActuators = actuators(scene);
    }
  }, [scene, status]);

  // Physical controls: the ONE state both views show (the document's switch positions, the
  // session's pressed buttons; controls.ts). The 3D actuators move to match.
  const running = sim.status === 'running';
  const pressedNow = running ? sim.pressed : NO_PRESS;
  const closedMap = useMemo(() => {
    const out: Record<string, boolean> = {};
    for (const c of doc?.components ?? [])
      if (controlKind(c.type, true) === 'toggle') out[c.id] = controlState(doc!, [], c.id)!.on;
    return out;
  }, [doc]);
  const controlKey = JSON.stringify([closedMap, pressedNow]);
  useEffect(() => {
    if (status === 'ready') viewer.current?.setControls({ closed: closedMap, pressed: pressedNow });
  }, [controlKey, status, scene]);

  // Selection: the project's own (Circuit, Schematic, Inspector, 3D show the same), marked subtly.
  useEffect(() => {
    if (status === 'ready') viewer.current?.setSelection(selection);
  }, [selection, status, scene]);

  // Picking (limited 3D interaction): a click without a drag selects the part or wire under the
  // pointer, or clears the selection on empty bench; a drag is camera navigation. Nothing is
  // edited here: the Inspector edits what is selected, as in the Circuit view.
  const down = useRef<{ x: number; y: number } | null>(null);
  const volumes = useRef<{ scene: SceneDescription; obstacles: Obstacle[] } | null>(null);
  /** What is under a point of the view (with the actuators while a simulation runs). */
  const pickAt = (x: number, y: number, withActuators: boolean) => {
    const v = viewer.current;
    if (!v || !scene || !doc) return null;
    if (volumes.current?.scene !== scene)
      volumes.current = { scene, obstacles: sceneObstacles(doc, scene) };
    return pick(v.rayAt(x, y), scene, volumes.current.obstacles, v.wireShapes(), withActuators);
  };
  // Operating a physical control during a simulation (owner-approved): the lever toggles on
  // press; the button is held exactly while the pointer is down. The press never reaches the
  // camera controls (no orbit from an actuator), and is captured so its release always arrives.
  // `el` captured the pointer: the view, or the view's visible button.
  const held = useRef<{ id: string; pointer: number; el: Element } | null>(null);
  // The pointer, Space and Enter can hold the same button: released when all have let go.
  const holds = useMemo(() => createHolds((id, on) => pressControl(store, id, on)), [store]);
  // Where a key hold started, so that it ends if that element leaves.
  const keyEl = useRef<Element | null>(null);
  const [toggleSaid, announceToggle, clearToggleSaid] = useAnnounce();
  const releaseHeld = () => {
    const h = held.current;
    if (!h) return;
    held.current = null;
    holds.release('pointer');
    try {
      h.el.releasePointerCapture(h.pointer);
    } catch {
      /* already released */
    }
  };
  const releasePointer = (e: PointerEvent) =>
    held.current?.pointer === e.pointerId && releaseHeld();
  const releaseKey = (key: string) => holds.release(`key:${key}`);
  const releaseKeys = () => {
    releaseKey(' ');
    releaseKey('Enter');
    keyEl.current = null;
  };
  const holdWithKey = (id: string, e: KeyboardEvent) => {
    keyEl.current = e.currentTarget as Element;
    holds.hold(`key:${e.key}`, id);
  };
  /** A cancelled pointer ends every hold: nothing stays pressed. */
  const cancelPointer = (e: PointerEvent) => {
    if (held.current?.pointer !== e.pointerId) return;
    releaseHeld();
    releaseKeys();
  };
  /** Holds a momentary control while this pointer is down, capturing it on `el`. */
  const holdWithPointer = (id: string, e: PointerEvent) => {
    if (held.current) return;
    const el = e.currentTarget as Element;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* not capturable (synthetic event) */
    }
    held.current = { id, pointer: e.pointerId, el };
    holds.hold('pointer', id);
  };
  const onPointerDownCapture = (e: PointerEvent) => {
    if (e.button !== 0 || !e.isPrimary || !running || !doc) return;
    const hit = pickAt(e.clientX, e.clientY, true);
    if (hit?.kind !== 'actuator') return;
    e.stopPropagation();
    e.preventDefault();
    down.current = null;
    if (hit.control === 'toggle') {
      clearToggleSaid();
      toggleControl(store, doc, hit.id);
      return;
    }
    holdWithPointer(hit.id, e);
  };
  // Stopping (or the session ending) while held: nothing stays pressed.
  useEffect(() => {
    if (running) return;
    if (held.current) {
      try {
        held.current.el.releasePointerCapture(held.current.pointer);
      } catch {
        /* gone */
      }
      held.current = null;
    }
    holds.clear();
    keyEl.current = null;
    if (host.current) host.current.style.cursor = '';
  }, [running]);
  const hasActuators = useMemo(() => (scene ? actuators(scene).length > 0 : false), [scene]);
  const hover = useRef(0);
  const onPointerMove = (e: PointerEvent) => {
    if (!running || !hasActuators || e.buttons || held.current || hover.current) return;
    const { clientX, clientY } = e;
    hover.current = requestAnimationFrame(() => {
      hover.current = 0;
      const hit = pickAt(clientX, clientY, true);
      if (host.current) host.current.style.cursor = hit?.kind === 'actuator' ? 'pointer' : '';
    });
  };
  const onPointerDown = (e: PointerEvent) => {
    down.current = e.button === 0 && e.isPrimary ? { x: e.clientX, y: e.clientY } : null;
  };
  const onPointerUp = (e: PointerEvent) => {
    if (held.current && e.pointerId === held.current.pointer) return releaseHeld();
    const d = down.current;
    down.current = null;
    const v = viewer.current;
    if (!d || !v || !scene || !doc || e.button !== 0) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > CLICK_SLOP) return;
    // Not running: an actuator is just part of its component (selection, never operation).
    const hit = pickAt(e.clientX, e.clientY, false);
    store.select(
      hit
        ? { ...emptySelection(), [hit.kind === 'component' ? 'components' : 'wires']: [hit.id] }
        : emptySelection(),
    );
    if (!hit) endSeveral(null);
    else if (hit.kind === 'component')
      endSeveral(t('multi.partChosen', { ref: isolateLtr(hit.id) }));
    else {
      const n = doc.layout.wires.findIndex((w) => w.id === hit.id) + 1;
      endSeveral(t('kbwire.list.selected', { n }));
    }
  };

  // While running: what the simulation reports, shown live (liveLevels.ts). Off when stopped.
  const levels = liveLevels(doc, sim);
  const levelKey = JSON.stringify(levels);
  useEffect(() => {
    if (status === 'ready') viewer.current?.setLive(levels);
  }, [levelKey, status, scene]);

  // The selected part, when it is a physical control: operable from the keyboard, and named for
  // assistive technology by a synchronized control (the WebGL meshes are not focusable).
  const selectedId =
    selection.components.length === 1 && !selection.wires.length ? selection.components[0]! : null;
  const selectedPart = selectedId ? doc?.components.find((c) => c.id === selectedId) : undefined;
  const control =
    doc && selectedPart && controlKind(selectedPart.type, true)
      ? { id: selectedPart.id, ...controlState(doc, pressedNow, selectedPart.id)! }
      : null;
  // The visible button can leave while held (another selection): nothing stays pressed.
  useLayoutEffect(() => {
    if (held.current && held.current.el !== host.current) releaseHeld();
    if (keyEl.current && keyEl.current !== host.current) releaseKeys();
  }, [control?.id, status]);
  // An earlier "closed" / "open" must not stay readable after the selection or the run changes,
  useEffect(() => clearToggleSaid(), [selectedId, running]);
  // nor once the state it names is no longer the part's (undo, redo, the Properties panel).
  const selectedState = doc && selectedId ? toggledStateKey(doc, selectedId) : null;
  const saidState = useRef(selectedState);
  useLayoutEffect(() => {
    if (saidState.current !== selectedState) clearToggleSaid();
  }, [selectedState]);
  if (!doc) return null;
  const controlLabel =
    control &&
    t(`view3d.control.${control.kind}`, {
      id: control.id,
      state: t(
        control.kind === 'toggle'
          ? control.on
            ? 'switch.state.closed'
            : 'switch.state.open'
          : control.on
            ? 'switch.state.pressed'
            : 'switch.state.released',
      ),
    });
  // Parts the visual-only separation could not pull apart within its cap (separation.ts).
  const overlaps = scene?.separation.unresolved.length
    ? [...new Set(scene.separation.unresolved.flat())].sort().join(', ')
    : '';
  // Wires the 3D router could not route safely (s20r): said plainly, never left unexplained.
  const routeLimits = scene?.routeLimits?.length ? scene.routeLimits.join(', ') : '';
  return (
    <div
      class={`view3d-wrap${short ? ' view-short' : ''}`}
      ref={wrap}
      dir="ltr"
      data-testid="view3d"
      data-status={status}
      data-components={scene?.components.map((c) => c.id).join(' ')}
      data-wires={scene?.wires.length}
      data-quality={stats?.quality}
      data-geometries={stats?.geometries}
      data-textures={stats?.textures}
      data-gpu-bytes={stats ? stats.gpuBytes.geometry + stats.gpuBytes.textures : undefined}
      data-assets-ms={assetMs ?? undefined}
      data-render-ms={stats?.renderMs}
      data-open-ms={
        openMs.current.firstFrame !== undefined ? JSON.stringify(openMs.current) : undefined
      }
      data-labels={layers.labels ? 'on' : 'off'}
      data-layers={LAYERS.filter((l) => l.kind === 'overlay' && layers[l.id])
        .map((l) => l.id)
        .join(' ')}
      data-preset={preset}
      data-dof={stats?.dof}
      data-objects={stats?.objects}
      data-renders={stats?.renders}
      data-programs={stats?.programs}
      data-draw-calls={stats?.drawCalls}
      data-triangles={stats?.triangles}
      data-materials={stats?.materials}
      data-lit={Object.entries(levels)
        // An LCD is lit only by its reported backlight.
        .flatMap(([id, l]) => (typeof l === 'object' && 'lcd' in l && !l.lcd.backlight ? [] : [id]))
        .join(' ')}
      data-glow={Object.entries(levels)
        .flatMap(([id, l]) => (typeof l === 'object' && 'color' in l ? [`${id}:${l.color}`] : []))
        .join(' ')}
      data-leds={scene?.components
        .flatMap((c) => (c.visual.led ? [`${c.id}:${c.visual.led.package}`] : []))
        .join(' ')}
      data-target={stats?.target.join(',')}
      data-contacts={scene?.joints
        .filter((j) => j.kind === 'contact')
        .map((j) => j.terminals.join('+'))
        .join(' ')}
      data-moved={scene?.separation.moved.map((m) => `${m.id}:${m.dx},${m.dz}`).join(' ')}
      data-controls={[
        ...Object.entries(closedMap).map(([id, on]) => `${id}:${on ? 'closed' : 'open'}`),
        ...pressedNow.map((id) => `${id}:pressed`),
      ].join(' ')}
      data-selected={[
        ...selection.components.map((c) => `C:${c}`),
        ...selection.wires.map((w) => `W:${w}`),
      ].join(' ')}
      data-wire-colors={scene?.wires.map((w) => `${w.id}:${w.color}`).join(' ')}
      data-open={scene?.joints
        .filter((j) => j.kind === 'open')
        .map((j) => j.terminals.join('+'))
        .join(' ')}
    >
      {partsText && (
        <span id="view3d-parts" class="visually-hidden" data-testid="view3d-parts">
          {partsText}
        </span>
      )}
      <div
        class="view3d-host"
        ref={host}
        onPointerDownCapture={onPointerDownCapture}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerMove={onPointerMove}
        onPointerCancel={cancelPointer}
        onLostPointerCapture={releasePointer}
        onKeyUp={(e) => releaseKey(e.key)}
        onBlur={() => {
          releaseKeys();
          // Not the visible button's hold: its own press moves focus there from here.
          if (held.current?.el === host.current) releaseHeld();
        }}
        role="group"
        aria-label={t('view3d.aria', { name: doc.name })}
        aria-describedby={partsText ? 'view3d-parts' : undefined}
        aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Shift+ArrowLeft Shift+ArrowRight Shift+ArrowUp Shift+ArrowDown + - Home"
        tabIndex={status === 'ready' ? 0 : -1}
        data-testid="view3d-host"
        onKeyDown={(e) => {
          // A selected switch or button: Space/Enter operates it while running (as in the
          // Circuit view; auto-repeat changes nothing).
          if ((e.key === ' ' || e.key === 'Enter') && control) {
            e.preventDefault();
            if (e.repeat || !running || !doc) return;
            if (control.kind === 'momentary') holdWithKey(control.id, e);
            // Focus is on the view, not on a switch: the new state is said.
            else if (toggleControl(store, doc, control.id)) {
              const state = toggledStateKey(store.state.doc!, control.id);
              // A refused edit (read-only project) changes nothing: nothing to say.
              if (state && state !== toggledStateKey(doc, control.id)) {
                saidState.current = state;
                announceToggle(
                  t('canvas.partToggled', { id: isolateLtr(control.id), state: t(state) }),
                );
              }
            }
            return;
          }
          // The same camera actions as the buttons. Arrows are spatial: not mirrored under RTL.
          const v = viewer.current;
          if (!v) return;
          // Shift + arrows pan: the view moves the way the arrow points, as in the 2D views
          // (the drawing appears to move the other way). Plain arrows orbit the same way.
          const act: Record<string, () => void> = e.shiftKey
            ? {
                ArrowLeft: () => pan(-1, 0),
                ArrowRight: () => pan(1, 0),
                ArrowUp: () => pan(0, -1),
                ArrowDown: () => pan(0, 1),
              }
            : {
                ArrowLeft: () => v.rotate(-Math.PI / 8),
                ArrowRight: () => v.rotate(Math.PI / 8),
                ArrowUp: () => v.tilt(TILT_STEP),
                ArrowDown: () => v.tilt(-TILT_STEP),
                '+': () => v.zoom(1.25),
                '=': () => v.zoom(1.25),
                '-': () => v.zoom(0.8),
                Home: () => v.resetCamera(),
              };
          const run = act[e.key];
          if (!run || e.ctrlKey || e.metaKey || e.altKey) return;
          e.preventDefault();
          run();
        }}
      />
      <div class="visually-hidden" role="status" data-testid="view3d-said" dir={locale.dir}>
        {toggleSaid}
      </div>
      {control && status === 'ready' && (
        <button
          type="button"
          class="view3d-control"
          dir={locale.dir}
          data-testid="view3d-control"
          role={control.kind === 'toggle' ? 'switch' : undefined}
          aria-checked={control.kind === 'toggle' ? control.on : undefined}
          aria-pressed={control.kind === 'momentary' ? control.on : undefined}
          aria-disabled={!running}
          aria-label={running ? controlLabel! : `${controlLabel} ${t('view3d.control.stopped')}`}
          onClick={(e) => {
            if (control.kind === 'toggle' && running) {
              clearToggleSaid();
              toggleControl(store, doc, control.id);
            }
            e.preventDefault();
          }}
          onKeyDown={(e) => {
            if (control.kind !== 'momentary' || (e.key !== ' ' && e.key !== 'Enter')) return;
            e.preventDefault();
            if (e.repeat || !running) return;
            holdWithKey(control.id, e);
          }}
          onKeyUp={(e) => releaseKey(e.key)}
          // The same press-and-hold with a mouse (or pen): released wherever the pointer goes up.
          onPointerDown={(e) => {
            if (control.kind !== 'momentary' || !running || held.current) return;
            if (e.button !== 0 || !e.isPrimary) return;
            holdWithPointer(control.id, e);
          }}
          onPointerUp={releasePointer}
          onPointerCancel={cancelPointer}
          onLostPointerCapture={releasePointer}
          onBlur={() => {
            releaseKeys();
            releaseHeld();
          }}
        >
          {controlLabel}
        </button>
      )}
      {status === 'loading' && (
        <div class="view3d-message" role="status" dir={locale.dir}>
          {t('view3d.loading')}
        </div>
      )}
      {(status === 'unavailable' || status === 'failed') && (
        <div class="view3d-message" role="alert" dir={locale.dir} data-testid="view3d-unavailable">
          {t(status === 'unavailable' ? 'view3d.unavailable' : 'view3d.loadFailed')}
        </div>
      )}
      {status === 'ready' && (
        <>
          <div
            class="canvas-controls view-controls view3d-controls"
            role="group"
            aria-label={t('view3d.controls')}
          >
            <button
              type="button"
              class="icon-button"
              aria-label={t('canvas.zoomIn')}
              title={t('canvas.zoomIn')}
              onClick={() => viewer.current?.zoom(1.25)}
            >
              +
            </button>
            <button
              type="button"
              class="icon-button"
              aria-label={t('canvas.zoomOut')}
              title={t('canvas.zoomOut')}
              onClick={() => viewer.current?.zoom(0.8)}
            >
              −
            </button>
            <button
              type="button"
              class="icon-button"
              data-testid="view3d-rotate-left"
              aria-label={t('view3d.rotateLeft')}
              title={t('view3d.rotateLeft')}
              onClick={() => viewer.current?.rotate(-Math.PI / 8)}
            >
              <svg
                viewBox="0 0 20 20"
                width="18"
                height="18"
                aria-hidden="true"
                class="control-icon"
              >
                <path d="M15 6a6.5 6.5 0 1 0 1.5 6M15 2v4h-4" />
              </svg>
            </button>
            <button
              type="button"
              class="icon-button"
              data-testid="view3d-rotate-right"
              aria-label={t('view3d.rotateRight')}
              title={t('view3d.rotateRight')}
              onClick={() => viewer.current?.rotate(Math.PI / 8)}
            >
              <svg
                viewBox="0 0 20 20"
                width="18"
                height="18"
                aria-hidden="true"
                class="control-icon"
              >
                <path d="M5 6a6.5 6.5 0 1 1-1.5 6M5 2v4h4" />
              </svg>
            </button>
            <button
              type="button"
              class="icon-button"
              data-testid="view3d-tilt-up"
              aria-label={t('view3d.tiltUp')}
              title={t('view3d.tiltUp')}
              onClick={() => viewer.current?.tilt(TILT_STEP)}
            >
              <svg
                viewBox="0 0 20 20"
                width="18"
                height="18"
                aria-hidden="true"
                class="control-icon"
              >
                <path d="M3 16h14M10 13V3M6 7l4-4 4 4" />
              </svg>
            </button>
            <button
              type="button"
              class="icon-button"
              data-testid="view3d-tilt-down"
              aria-label={t('view3d.tiltDown')}
              title={t('view3d.tiltDown')}
              onClick={() => viewer.current?.tilt(-TILT_STEP)}
            >
              <svg
                viewBox="0 0 20 20"
                width="18"
                height="18"
                aria-hidden="true"
                class="control-icon"
              >
                <path d="M3 4h14M10 7v10M6 13l4 4 4-4" />
              </svg>
            </button>
            <button
              type="button"
              class="icon-button"
              data-testid="view3d-fit"
              aria-label={t('canvas.zoomFit')}
              title={t('canvas.zoomFit')}
              onClick={() => viewer.current?.fit()}
            >
              <svg
                viewBox="0 0 20 20"
                width="18"
                height="18"
                aria-hidden="true"
                class="control-icon"
              >
                <path d="M3 8V3h5M12 3h5v5M17 12v5h-5M8 17H3v-5" />
              </svg>
            </button>
            <button
              type="button"
              class="icon-button"
              data-testid="view3d-reset"
              aria-label={t('view3d.reset')}
              title={t('view3d.reset')}
              onClick={() => viewer.current?.resetCamera()}
            >
              <svg
                viewBox="0 0 20 20"
                width="18"
                height="18"
                aria-hidden="true"
                class="control-icon"
              >
                <path d="M3 10 10 3l7 7M5 8.5V17h10V8.5" />
              </svg>
            </button>
            {/* The single-pointer alternative to a right- or middle-button drag. */}
            <PanButtons view="view3d" onPan={pan} />
          </div>
          <div
            class="view3d-presets"
            role="group"
            aria-label={t('view3d.presets')}
            dir={locale.dir}
          >
            <div
              class="view3d-mode"
              role="radiogroup"
              aria-label={t('view3d.mode')}
              data-testid="view3d-mode"
            >
              {PRESETS.map((p) => (
                <label key={p.id} class={preset === p.id ? 'active' : undefined}>
                  <input
                    type="radio"
                    name="view3d-preset"
                    data-testid={`view3d-preset-${p.id}`}
                    checked={preset === p.id}
                    onChange={() => changeLayers(presetVisibility(p.id))}
                  />
                  {t(p.titleKey)}
                </label>
              ))}
              {preset === 'custom' && (
                <span class="view3d-mode-custom" data-testid="view3d-mode-custom">
                  {t('view3d.preset.custom')}
                </span>
              )}
            </div>
            <div class="view3d-layers">
              <button
                ref={layersButton}
                type="button"
                class="text-button"
                data-testid="view3d-layers"
                aria-expanded={layersOpen}
                aria-controls="view3d-layers-panel"
                onClick={() => setLayersOpen((o) => !o)}
              >
                {t('view3d.layers')}
              </button>
              {layersOpen && (
                <div
                  id="view3d-layers-panel"
                  class="view3d-layers-panel"
                  role="group"
                  aria-label={t('view3d.layers.aria')}
                  data-testid="view3d-layers-panel"
                  dir={locale.dir}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.stopPropagation();
                      setLayersOpen(false);
                      layersButton.current?.focus();
                    }
                  }}
                >
                  <fieldset>
                    <legend>{t('view3d.layers')}</legend>
                    {LAYERS.filter((l) => l.kind === 'overlay').map((l) => (
                      <label key={l.id}>
                        <input
                          type="checkbox"
                          data-testid={`view3d-layer-${l.id}`}
                          checked={layers[l.id]}
                          onChange={() => changeLayers({ ...layers, [l.id]: !layers[l.id] })}
                        />
                        {t(l.titleKey)}
                      </label>
                    ))}
                  </fieldset>
                  <fieldset>
                    <legend>{t('view3d.layers.lens')}</legend>
                    {LAYERS.filter((l) => l.kind === 'lens').map((l) => (
                      <label key={l.id}>
                        <input
                          type="checkbox"
                          data-testid={`view3d-layer-${l.id}`}
                          checked={layers[l.id] && !dofUnavailable}
                          disabled={dofUnavailable}
                          aria-describedby={dofUnavailable ? 'view3d-dof-note' : undefined}
                          onChange={() => changeLayers({ ...layers, [l.id]: !layers[l.id] })}
                        />
                        {t(l.titleKey)}
                      </label>
                    ))}
                    {dofUnavailable && (
                      <span id="view3d-dof-note" class="view3d-layers-custom">
                        {t('view3d.dof.unavailable')}
                      </span>
                    )}
                  </fieldset>
                </div>
              )}
            </div>
            {(['top', 'front', 'side', 'rear'] as const).map((p) => (
              <button
                key={p}
                type="button"
                class="text-button"
                data-testid={`view3d-view-${p}`}
                onClick={() => viewer.current?.view(p)}
              >
                {t(`view3d.view.${p}`)}
              </button>
            ))}
          </div>
          {diagnostics && stats && (
            <dl class="view3d-diag" dir="ltr" data-testid="view3d-diagnostics">
              {(
                [
                  ['view3d.diag.gpu', stats.gpu || '-'],
                  [
                    'view3d.diag.class',
                    t(
                      isSoftwareRenderer(stats.gpu)
                        ? 'view3d.diag.software'
                        : 'view3d.diag.hardware',
                    ),
                  ],
                  ['view3d.diag.tier', stats.quality],
                  ['view3d.diag.mode', preset],
                  ['view3d.diag.dof', stats.dof],
                  ['view3d.diag.dpr', String(stats.pixelRatio)],
                  ['view3d.diag.drawCalls', String(stats.drawCalls)],
                  ['view3d.diag.triangles', String(stats.triangles)],
                  ['view3d.diag.materials', String(stats.materials)],
                  ['view3d.diag.textures', String(stats.textures)],
                  ['view3d.diag.geometries', String(stats.geometries)],
                  [
                    'view3d.diag.gpuMemory',
                    `${((stats.gpuBytes.geometry + stats.gpuBytes.textures) / 1048576).toFixed(1)} MB`,
                  ],
                  ['view3d.diag.frame', `${stats.renderMs} ms`],
                ] as const
              ).map(([k, v]) => (
                <div key={k}>
                  <dt>{t(k)}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          )}
          <ScrollNote class="view-note" dir={locale.dir}>
            {t('view3d.note')}
            {running && hasActuators && (
              <div class="view-note-hint" data-testid="view3d-controls-hint">
                {t('view3d.controlsHint')}
              </div>
            )}
            {overlaps && (
              <div class="view-note-warning" role="status" data-testid="view3d-overlap">
                {t('view3d.overlap', { parts: overlaps })}
              </div>
            )}
            {routeLimits && (
              <div class="view-note-warning" role="status" data-testid="view3d-route-limit">
                {t('view3d.routeLimit', { wires: isolateLtr(routeLimits) })}
              </div>
            )}
          </ScrollNote>
        </>
      )}
    </div>
  );
}
