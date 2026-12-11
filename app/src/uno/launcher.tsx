import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentType } from 'preact';
import { useT } from '../ui/context.js';
import { unoDevLoader } from './flag.js';

let benchWanted = false;

/**
 * The first-lesson card asks for the bench to be there when the editor opens: the bench owns the Uno
 * host and the fixture program, so Run then blinks the lesson in the browser (no build lookup).
 */
export function wantUnoBench(wanted = true): void {
  benchWanted = wanted;
}

/** The dev flag's one entry point in the UI: renders nothing unless flag.ts says so (R13). */
export function UnoDevLauncher({ takeRequest = false }: { takeRequest?: boolean } = {}) {
  const load = unoDevLoader();
  return load ? <Launcher load={load} takeRequest={takeRequest} /> : null;
}

function Launcher({
  load,
  takeRequest,
}: {
  load: NonNullable<ReturnType<typeof unoDevLoader>>;
  takeRequest: boolean;
}) {
  const t = useT();
  const [Bench, setBench] = useState<ComponentType<{ onClose: () => void }> | null>(null);
  const [failed, setFailed] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const open = () =>
    load().then(
      (m) => {
        setFailed(false);
        setBench(() => m.UnoDevBench);
        // Focus the bench heading once it exists, so the next Tab reaches Run.
        setTimeout(() => document.getElementById('uno-dev-h')?.focus(), 0);
      },
      () => setFailed(true),
    );
  // Opened by the lesson card: the bench appears without taking the focus from the editor.
  useEffect(() => {
    if (!takeRequest || !benchWanted) return;
    benchWanted = false;
    void load().then(
      (m) => setBench(() => m.UnoDevBench),
      () => setFailed(true),
    );
  }, []);
  const close = () => {
    setBench(null);
    setTimeout(() => opener.current?.focus(), 0);
  };
  return (
    <div class="uno-dev-launcher">
      {!Bench && (
        <button type="button" class="button" ref={opener} data-testid="uno-dev-open" onClick={open}>
          {t('uno.dev.open')}
        </button>
      )}
      {failed && (
        <p role="alert" data-testid="uno-dev-load-failed">
          {t('uno.fault.hex_unavailable')}
        </p>
      )}
      {Bench && <Bench onClose={close} />}
    </div>
  );
}
