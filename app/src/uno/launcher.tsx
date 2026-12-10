import { useRef, useState } from 'preact/hooks';
import type { ComponentType } from 'preact';
import { useT } from '../ui/context.js';
import { unoDevLoader } from './flag.js';

/** The dev flag's one entry point in the UI: renders nothing unless flag.ts says so (R13). */
export function UnoDevLauncher() {
  const load = unoDevLoader();
  return load ? <Launcher load={load} /> : null;
}

function Launcher({ load }: { load: NonNullable<ReturnType<typeof unoDevLoader>> }) {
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
