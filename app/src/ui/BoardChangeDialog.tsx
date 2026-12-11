/**
 * Flow C of the board picker (UNO-BOARD-PICKER-SPEC §4, §8): "Change board…". A native modal
 * `<dialog>` (focus trapped by the browser, Esc = Cancel) with the same three-option radio group
 * as Home, the current board checked and focused. The preview is plain static text (not a live
 * region) so it is read in order; the one status line comes from the store after the change.
 * Focus returns to the control that opened the dialog.
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { CATALOG, placementBlock, type ComponentTypeId } from '@tbi-lab/domain';
import { catalogText, type MessageKey } from '../i18n/i18n.js';
import { boardOptions, type BoardChoice } from '../state/boardChoice.js';
import { boardOf, choiceOf, planBoardChange, type RemovedWire } from '../state/boardChange.js';
import { unoDevLoader } from '../uno/flag.js';
import { useAppState, useStore, useT } from './context.js';
import { downloadProject } from './download.js';
import { trapTab } from './ShortcutsDialog.js';

const listeners = new Set<(trigger: HTMLElement | null) => void>();
/** Open the dialog; focus returns to `trigger` when it closes. */
export function openBoardChange(trigger: HTMLElement | null): void {
  for (const l of listeners) l(trigger);
}

/** Mounted once (App): the dialog while it is open. */
export function BoardChangeHost() {
  const [trigger, setTrigger] = useState<{ el: HTMLElement | null } | null>(null);
  useEffect(() => {
    const open = (el: HTMLElement | null) => setTrigger((cur) => cur ?? { el });
    listeners.add(open);
    return () => void listeners.delete(open);
  }, []);
  return trigger ? (
    <BoardChangeDialog trigger={trigger.el} onClose={() => setTrigger(null)} />
  ) : null;
}

/** Focus goes back to the opener; if it is gone (no board left), to the project menu. */
function restoreFocus(trigger: HTMLElement | null) {
  requestAnimationFrame(() => {
    if (trigger?.isConnected) return trigger.focus();
    document
      .querySelector<HTMLElement>(
        '[data-testid="board-change-open"], [data-testid="app-menu-button"]',
      )
      ?.focus();
  });
}

/** "Change board…" in the Inspector: aria-disabled with a visible reason during a run. */
export function ChangeBoardButton() {
  const { sim } = useAppState();
  const store = useStore();
  const t = useT();
  const blocked = ['running', 'starting', 'stopping'].includes(sim.status);
  return (
    <div class="board-change-field">
      <button
        type="button"
        class="button"
        data-testid="board-change-open"
        aria-haspopup="dialog"
        aria-disabled={blocked ? 'true' : undefined}
        aria-describedby={blocked ? 'board-change-reason' : undefined}
        onClick={(e) =>
          blocked ? store.announceBoardChangeBlocked() : openBoardChange(e.currentTarget)
        }
      >
        {t('board.change.open')}
      </button>
      {blocked && (
        <span id="board-change-reason" class="muted small" data-testid="board-change-reason">
          {t('board.change.running')}
        </span>
      )}
    </div>
  );
}

function BoardChangeDialog({
  trigger,
  onClose,
}: {
  trigger: HTMLElement | null;
  onClose: () => void;
}) {
  const t = useT();
  const store = useStore();
  const { doc, locale } = useAppState();
  const dialog = useRef<HTMLDialogElement>(null);
  const board = doc ? boardOf(doc) : null;
  const current: BoardChoice = board ? choiceOf(board.type) : 'none';
  const [choice, setChoice] = useState<BoardChoice>(current);
  const options = boardOptions(unoDevLoader() !== null || current === 'uno');
  const option = options.find((o) => o.choice === choice)!;
  const currentName = board ? catalogText(locale, CATALOG[board.type].nameKey) : '';
  const same = choice === current;
  const plan = useMemo(
    () => (doc && board && !same ? planBoardChange(doc, board.id, option.type) : null),
    [doc, board?.id, choice],
  );
  // Parts that cannot run on the target board: the existing reason, nothing removed automatically.
  const block = doc && option.type && !same ? placementBlock(doc, option.type) : null;

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    d?.querySelector<HTMLInputElement>('input[name="board-change"]:checked')?.focus();
    return () => {
      d?.close();
      restoreFocus(trigger);
    };
  }, []);
  if (!doc || !board) return null;

  const reason: MessageKey | null = same
    ? 'board.change.same'
    : block
      ? (`palette.unavailable.${block}` as MessageKey)
      : null;
  const targetName = catalogText(locale, option.nameKey);
  const n = plan?.removed.length ?? 0;
  const removedKey = (option.type ? 'board.change.removed' : 'board.change.removed.none') as string;
  // Part + pin -> old board pin. The part is named as the canvas names it: its type name and reference
  // ("LED c3"); tokens (reference, pins) are LTR-isolated, the type name follows the page direction.
  const label = (r: RemovedWire) => {
    const o = r.other;
    const pin = <bdi dir="ltr">{catalogText(locale, `pin.${r.oldPin}`)}</bdi>;
    if ('junction' in o)
      return (
        <>
          <bdi dir="ltr">{o.junction}</bdi> → {pin}
        </>
      );
    const c = doc.components.find((x) => x.id === o.component);
    const def = c ? CATALOG[c.type as ComponentTypeId] : undefined;
    const term = def?.terminals.find((x) => x.id === o.terminal);
    const termText = term ? catalogText(locale, term.labelKey) : (o.terminal ?? '');
    return (
      <>
        {def ? `${catalogText(locale, def.nameKey)} ` : ''}
        <bdi dir="ltr">{`${o.component} ${termText}`}</bdi> → {pin}
      </>
    );
  };
  const confirm = () => {
    if (reason) return;
    store.changeBoard(choice);
    onClose();
  };
  return (
    <dialog
      ref={dialog}
      class="dialog board-change-dialog"
      dir={locale.dir}
      data-testid="board-change-dialog"
      aria-modal="true"
      aria-labelledby="board-change-title"
      onKeyDown={trapTab}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <h2 id="board-change-title">{t('board.change.title')}</h2>
      <fieldset class="board-picker" data-testid="board-change-picker">
        <legend>{t('board.picker.legend')}</legend>
        {options.map((o) => {
          const name = t(o.nameKey);
          return (
            <label key={o.choice} class="board-option" data-testid={`board-change-${o.choice}`}>
              <input
                type="radio"
                name="board-change"
                value={o.choice}
                checked={choice === o.choice}
                aria-labelledby={`bc-${o.choice}-name`}
                aria-describedby={`bc-${o.choice}-desc`}
                onChange={() => setChoice(o.choice)}
              />
              <span class="board-option-text">
                <span class="board-option-name" id={`bc-${o.choice}-name`}>
                  {o.ltrName ? <bdi dir="ltr">{name}</bdi> : name}
                </span>
                <span class="muted small" id={`bc-${o.choice}-desc`}>
                  {t(o.descKey)}
                </span>
              </span>
            </label>
          );
        })}
      </fieldset>
      {/* Static text, read in order; it changes with the choice but is not announced. */}
      <div class="board-change-preview" data-testid="board-change-preview">
        {plan && (
          <>
            {n > 0 ? (
              <>
                <p data-testid="board-change-removed">
                  {t((n === 1 ? `${removedKey}.one` : removedKey) as MessageKey, {
                    n,
                    board: targetName,
                  })}
                </p>
                <ul class="board-change-list" data-testid="board-change-list">
                  {plan.removed.map((r) => (
                    <li key={r.wireId}>{label(r)}</li>
                  ))}
                </ul>
              </>
            ) : (
              <p>{t('board.change.noneRemoved')}</p>
            )}
            {option.type && <p>{t('board.change.kept')}</p>}
            <p>{t('board.change.code', { old: currentName })}</p>
          </>
        )}
      </div>
      <details class="board-change-why" data-testid="board-change-why">
        <summary>{t('board.change.whySummary')}</summary>
        <p>{t('board.change.why')}</p>
      </details>
      {reason && (
        <p id="board-change-block" class="board-change-block" data-testid="board-change-block">
          {t(reason)}
        </p>
      )}
      <div class="dialog-actions">
        <button
          type="button"
          class="button"
          data-testid="board-change-export"
          onClick={() => void downloadProject(store, doc.projectId)}
        >
          {t('board.change.export')}
        </button>
        <button
          type="button"
          class="button button-primary"
          data-testid="board-change-confirm"
          aria-disabled={reason ? 'true' : undefined}
          aria-describedby={reason ? 'board-change-block' : undefined}
          onClick={confirm}
        >
          {t('board.change.confirm')}
        </button>
        <button type="button" class="button" data-testid="board-change-cancel" onClick={onClose}>
          {t('board.change.cancel')}
        </button>
      </div>
    </dialog>
  );
}
