import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { ComponentTypeId } from '@tbi-lab/domain';
import { UnoDevLauncher } from '../uno/launcher.js';
import { Canvas, type CanvasApi } from './Canvas.js';
import { useAppState, useStore, useT } from './context.js';
import { onCodeViewRequest, programBoardOf } from './buildAction.js';
import { CodeView } from './CodeView.js';
import { LazyView } from './LazyView.js';
import { Inspector } from './Inspector.js';
import { ConnectionsPanel } from './ConnectionsPanel.js';
import { ConnectionAnnouncer } from './ConnectionAnnouncer.js';
import { McuTerminal } from './McuTerminal.js';
import { requiresMcuRuntime } from '../runtime/snapshot.js';
import { WiresList } from './WiresList.js';
import { JunctionsList } from './JunctionsList.js';
import type { SegmentPick } from './segments.js';
import { Palette } from './Palette.js';
import { NextStepCard } from './NextStepCard.js';
import { shouldShowNextStep } from './nextStep.js';
import { probeExists, sameTarget, type Probe, type ProbeInput } from './probes.js';
import { EndSeveralContext, keepPageUnselected } from './selectionKeys.js';
import { useAnnounce } from './useAnnounce.js';

// The generated views load on first use (not part of the editor's startup bundle).
const loadSchematic = () => import('./SchematicView.js').then((m) => m.SchematicView);
const loadThree = () => import('./ThreeView.js').then((m) => m.ThreeView);

type View = 'circuit' | 'schematic' | '3d' | 'code';
/** Views every project has; Code joins them for a project with a programmable board. */
const VIEWS: View[] = ['circuit', 'schematic', '3d'];
const VIEW_LABEL = {
  circuit: 'program.tab.circuit',
  schematic: 'view.tab.schematic',
  '3d': 'view.tab.3d',
  code: 'program.tab.code',
} as const;
/** Full view names where the tab shows a short form (accessible name and tooltip). */
const VIEW_NAME: Partial<Record<View, 'view.name.schematic'>> = {
  schematic: 'view.name.schematic',
};

/**
 * The editing workspace: palette, canvas and inspector. Run/Stop live in the top bar.
 * Probes are presentation state of this workspace: they belong to the open project for this
 * session only and are never written into the project document.
 */
export function Editor() {
  const { doc, suggestedProbes, sim, screen, readOnly, locale } = useAppState();
  const store = useStore();
  const t = useT();
  // TBI-014 slice 2: the next-step card. Latched once the first Run succeeded (the user presses
  // Stop in step 2 and the card must stay), cleared by dismissal or a different project.
  const [nextStep, setNextStep] = useState<string | null>(null);
  const [nextStepAnnounce, setNextStepAnnounce] = useState('');
  useEffect(() => {
    if (nextStep !== null && nextStep !== doc?.projectId) setNextStep(null);
  }, [doc?.projectId, nextStep]);
  useEffect(() => {
    if (!doc || nextStep === doc.projectId) return;
    if (
      shouldShowNextStep({
        screen,
        exampleId: suggestedProbes?.exampleId ?? null,
        sameProject: suggestedProbes?.projectId === doc.projectId,
        simStatus: sim.status,
        solved: sim.status === 'running' && sim.outcome.ok,
        mcu:
          requiresMcuRuntime(doc) ||
          !!programBoardOf(doc) ||
          (sim.status === 'running' && !!sim.runtime),
        seen: store.nextStepSeen(),
      })
    ) {
      setNextStep(doc.projectId);
      setNextStepAnnounce(t('nextStep.announce'));
    }
  }, [screen, doc, suggestedProbes, sim, nextStep]);
  const dismissNextStep = () => {
    setNextStep(null);
    setNextStepAnnounce('');
  };
  // The board whose program this project authors (V1: at most one), and which view shows.
  const programBoard = programBoardOf(doc);
  const [view, setView] = useState<View>('circuit');
  const [focusBuild, setFocusBuild] = useState(0);
  useEffect(() => setView('circuit'), [doc?.projectId]);
  // Alpha UX-P1: the toolbar's "Show problems" opens the code view and its diagnostics.
  useEffect(() => onCodeViewRequest(() => setView('code')), []);
  // Run refused for want of a current build: take the user to the code and its Build action.
  const refusal = sim.status === 'failed' && sim.failure.kind === 'mcu' ? sim.failure.code : null;
  useEffect(() => {
    if (refusal === 'mcu_build_required' && programBoard) {
      setView('code');
      setFocusBuild((n) => n + 1);
    }
  }, [refusal, sim]);
  const showCode = view === 'code' && !!programBoard;
  const views: View[] = programBoard ? [...VIEWS, 'code'] : VIEWS;
  const active: View = views.includes(view) ? view : 'circuit';
  const [placing, setPlacing] = useState<ComponentTypeId | null>(null);
  // Sprint 13 OS-10: the palette shows the ACTUAL placement state. Escape cancels an armed
  // placement wherever the focus is (after a click the focus stays on the palette tile, where the
  // canvas's own Escape never arrives), and a starting simulation disarms it (the palette is
  // disabled while running; nothing could be placed).
  // A layout effect: the listener is there as soon as the armed state shows, so an Escape that
  // follows before the next frame is not lost.
  useLayoutEffect(() => {
    if (!placing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      // Escape inside a field, the code editor, a menu or a dialog belongs to that control (it
      // reverts or closes it); it does not also cancel the placement (Sprint 13 a11y, V7).
      const t = e.target as HTMLElement | null;
      if (
        t?.closest?.(
          'input, textarea, select, [contenteditable="true"], [role="menu"], [role="dialog"]',
        )
      )
        return;
      setPlacing(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [placing]);
  const simBusy =
    sim.status === 'running' || sim.status === 'starting' || sim.status === 'stopping';
  useEffect(() => {
    if (simBusy) setPlacing(null);
  }, [simBusy]);
  const [probeMode, setProbeMode] = useState(false);
  const [severalOn, setSeveralOn] = useState(false);
  const [severalMsg, announceSeveral, clearSeveralMsg] = useAnnounce();
  // Several-selection belongs to the project it was turned on in.
  useEffect(() => {
    setSeveralOn(false);
    clearSeveralMsg();
  }, [doc?.projectId]);
  // "Selecting several items is off" is no longer true once the mode is on again.
  useLayoutEffect(() => {
    if (severalOn) clearSeveralMsg();
  }, [severalOn]);
  const endSeveral = (said: string | null) => {
    if (!severalOn || readOnly) return;
    setSeveralOn(false);
    announceSeveral(said === null ? t('multi.cleared') : t('multi.offThen', { said }));
  };
  const [probes, setProbes] = useState<Probe[]>([]);
  const nextProbe = useRef(1);
  const canvasApi = useRef<CanvasApi | null>(null);
  // The wire segment chosen in Properties, highlighted on the canvas.
  const [segmentPick, setSegmentPick] = useState<SegmentPick | null>(null);
  useEffect(() => setSegmentPick(null), [doc?.projectId]);

  // A different project starts without probes, unless it was just opened from an example
  // that suggests some (presentation state only, never stored in the project).
  useEffect(() => {
    const suggested =
      suggestedProbes && suggestedProbes.projectId === doc?.projectId ? suggestedProbes.probes : [];
    setProbes(suggested.map((p) => ({ ...p, id: `probe${nextProbe.current++}` }) as Probe));
  }, [doc?.projectId]);
  // Probes whose target was deleted disappear with it.
  const live = doc ? probes.filter((p) => probeExists(p, doc)) : [];

  const addProbe = (input: ProbeInput) => {
    if (live.some((p) => sameTarget(p, input))) return;
    setProbes([...live, { ...input, id: `probe${nextProbe.current++}` } as Probe]);
  };

  return (
    <EndSeveralContext.Provider value={endSeveral}>
      <main class="workspace" id="main" tabIndex={-1}>
        <h1 class="visually-hidden">{t('editor.heading')}</h1>
        <Palette
          placing={placing}
          onPick={(type, viaKeyboard) => {
            setProbeMode(false);
            if (viaKeyboard) {
              setPlacing(null);
              canvasApi.current?.placeAtCenter(type);
            } else {
              setPlacing((p) => (p === type ? null : type));
            }
          }}
        />
        <div class={nextStep ? 'workspace-center has-next-step' : 'workspace-center'}>
          <div class="visually-hidden" role="status" data-testid="next-step-status">
            {nextStepAnnounce}
          </div>
          <div class="visually-hidden" role="status" data-testid="several-status" dir={locale.dir}>
            {severalMsg}
          </div>
          <ConnectionAnnouncer />
          {nextStep && <NextStepCard onDismiss={dismissNextStep} />}
          <div
            class="view-tabs"
            role="tablist"
            aria-label={t('view.tabs')}
            onKeyDown={(e) => {
              // Arrow keys move between tabs, in reading order (mirrored under RTL).
              const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
              if (!step) return;
              e.preventDefault();
              const forward = document.documentElement.dir === 'rtl' ? -step : step;
              const next = views[(views.indexOf(active) + forward + views.length) % views.length]!;
              setView(next);
              (e.currentTarget as HTMLElement)
                .querySelector<HTMLElement>(`[data-testid="view-${next}"]`)
                ?.focus();
            }}
          >
            {views.map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                class="view-tab"
                data-testid={`view-${v}`}
                aria-selected={active === v}
                aria-label={VIEW_NAME[v] && t(VIEW_NAME[v])}
                title={VIEW_NAME[v] && t(VIEW_NAME[v])}
                tabIndex={active === v ? 0 : -1}
                onClick={() => setView(v)}
              >
                {t(VIEW_LABEL[v])}
                {v === 'code' && (
                  <span class="view-tab-file technical" dir="ltr">
                    {doc!.programs[programBoard!]!.fileName}
                  </span>
                )}
              </button>
            ))}
          </div>
          {showCode && <CodeView boardId={programBoard!} focusBuild={focusBuild} />}
          {active === 'schematic' && (
            <div class="view-slot" onKeyDown={keepPageUnselected}>
              <LazyView load={loadSchematic} />
            </div>
          )}
          {/* Mounted only while shown: leaving the tab releases the 3D renderer entirely. */}
          {active === '3d' && (
            <div class="view-slot" onKeyDown={keepPageUnselected}>
              <LazyView load={loadThree} />
            </div>
          )}
          <div class="canvas-slot" hidden={active !== 'circuit'} onKeyDown={keepPageUnselected}>
            <Canvas
              placing={placing}
              onPlacingDone={() => setPlacing(null)}
              apiRef={canvasApi}
              probeMode={probeMode}
              onProbeModeChange={(on) => {
                setProbeMode(on);
                if (on) setPlacing(null);
              }}
              probes={live}
              onProbe={addProbe}
              segmentPick={segmentPick}
              severalOn={severalOn}
              onSeveralChange={setSeveralOn}
            />
          </div>
        </div>
        {/* The side column: properties, and under them the ESP32 terminal for ESP32 projects. */}
        <div class="side-column" onKeyDown={keepPageUnselected}>
          <Inspector
            probes={live}
            onRemoveProbe={(id) => setProbes(live.filter((p) => p.id !== id))}
            onClearProbes={() => setProbes([])}
            segmentPick={segmentPick}
            onSegmentPick={setSegmentPick}
            onReveal={(at) => canvasApi.current?.reveal(at)}
          />
          <UnoDevLauncher takeRequest />
          <ConnectionsPanel />
          <WiresList severalOn={severalOn} onSelect={() => canvasApi.current?.clearStatus()} />
          <JunctionsList
            onReveal={(at) => canvasApi.current?.reveal(at)}
            onSelect={() => canvasApi.current?.clearStatus()}
            severalOn={severalOn}
          />
          {doc && requiresMcuRuntime(doc) && <McuTerminal />}
        </div>
      </main>
    </EndSeveralContext.Provider>
  );
}
