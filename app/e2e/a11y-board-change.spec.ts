/**
 * Board picker Flow C, "Change board" (UNO-BOARD-PICKER-SPEC §11 checks 7-11, 13 for the dialog,
 * 14, 15; EN and HE). Runs in `chromium` (ESP32 -> No board) and `uno-dev` (ESP32 -> Uno, and the
 * run-active check). Keyboard only. Automated checks do not establish conformance: NVDA + Chrome
 * in Hebrew is a manual pass.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';
import {
  addComponent,
  addWire,
  createProject,
  type ComponentTypeId,
  type ProjectDocument,
} from '@tbi-lab/domain';
import { openAppMenu, openImported, storedProject, waitForStoredProject } from './helpers.js';

const axeSource = readFileSync(
  createRequire(import.meta.url).resolve('axe-core/axe.min.js'),
  'utf8',
);
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const T = {
  en: {
    done: 'Board changed to',
    one: '1 wire removed',
    stop: 'Stop the run first.',
    kept: 'GND wires stay connected.',
    removed: '1 wire will be removed',
  },
  he: {
    done: 'הלוח הוחלף ל-',
    one: 'חוט אחד הוסר',
    stop: 'קודם עצרו את ההרצה.',
    kept: 'חוטי GND',
    removed: 'חוט אחד יוסר',
  },
} as const;

const ESP = 'board.esp32_devkitc_wroom32' as ComponentTypeId;
const LED = 'component.led' as ComponentTypeId;

/** ESP32 with an LED: GPIO13 -> anode, cathode -> GND (a project a student could have drawn). */
function fixture(): { doc: ProjectDocument; board: string; led: string } {
  const ok = <T extends { ok: boolean }>(r: T) => r as Extract<T, { ok: true }>;
  const base = createProject({
    projectId: 'prj_chg',
    deviceId: 'd',
    name: 'Change',
    appVersion: '0.2.0',
  });
  const b = ok(addComponent(base, ESP, { x: 400, y: 300 }));
  const l = ok(addComponent(b.doc, LED, { x: 100, y: 100 }));
  const t = (c: string, terminal: string) => ({
    kind: 'terminal' as const,
    component: c,
    terminal,
  });
  const w1 = ok(addWire(l.doc, t(b.id, 'gpio13'), t(l.id, 'anode')));
  const w2 = ok(addWire(w1.doc, t(l.id, 'cathode'), t(b.id, 'gnd')));
  return { doc: w2.doc, board: b.id, led: l.id };
}

async function open(page: Page, lang: 'en' | 'he') {
  await page.addInitScript((l) => localStorage.setItem('tbi-lab.locale', l), lang);
  const f = fixture();
  await openImported(page, f.doc);
  await page.locator(`[data-hit="component"][data-id="${f.board}"] .component-hit`).click();
  await expect(page.getByTestId('board-change-open')).toBeVisible();
  return f;
}
const opener = (page: Page) => page.getByTestId('board-change-open');
const dialog = (page: Page) => page.getByTestId('board-change-dialog');
const checked = (page: Page) =>
  page.evaluate(
    () =>
      document.querySelector<HTMLInputElement>('input[name="board-change"]:checked')?.value ?? null,
  );

for (const lang of ['en', 'he'] as const) {
  test(`Esc cancels, focus returns to Inspector button and menu trigger (${lang})`, async ({
    page,
  }) => {
    const f = await open(page, lang);
    await opener(page).focus();
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toBeVisible();
    // Current board checked and focused; the preview is not a live region.
    expect(await checked(page)).toBe('esp32');
    expect(await page.evaluate(() => (document.activeElement as HTMLInputElement).value)).toBe(
      'esp32',
    );
    await expect(
      page.locator('dialog [aria-live], dialog [role="status"], dialog [role="alert"]'),
    ).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await expect(opener(page)).toBeFocused();
    expect(
      (await storedProject(page)).components.some((c) => c.id === f.board && c.type === ESP),
    ).toBe(true);

    // The project menu item opens the same dialog; Esc returns to the menu button.
    await openAppMenu(page);
    await page.getByTestId('menu-change-board').focus();
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByTestId('app-menu-button')).toBeFocused();
  });

  test(`change, one announcement, focus, one undo step (${lang})`, async ({ page }, info) => {
    const uno = info.project.name === 'uno-dev';
    const f = await open(page, lang);
    await opener(page).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('input[name="board-change"]:checked')).toBeFocused();
    await page.keyboard.press(uno ? 'ArrowUp' : 'ArrowDown'); // Uno / No board
    expect(await checked(page)).toBe(uno ? 'uno' : 'none');
    const preview = page.getByTestId('board-change-preview');
    await expect(page.getByTestId('board-change-list')).toContainText('IO13'); // part + pin -> old pin
    await expect(page.getByTestId('board-change-list')).toContainText(/LED|נורית/); // the part's name, not only its id
    await expect(page.getByTestId('board-change-list').locator('bdi[dir="ltr"]')).toHaveCount(
      uno ? 2 : 4,
    );
    if (uno) {
      await expect(preview).toContainText(T[lang].kept);
      await expect(page.getByTestId('board-change-removed')).toContainText(T[lang].removed);
    }
    // Tab order: Why? -> Download -> Change -> Cancel (the radio group is one stop).
    const order: string[] = [];
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('Tab');
      order.push(
        await page.evaluate(
          () =>
            document.activeElement?.getAttribute('data-testid') ??
            document.activeElement?.tagName ??
            '',
        ),
      );
    }
    expect(order).toEqual(
      [
        'board-change-why',
        'board-change-export',
        'board-change-confirm',
        'board-change-cancel',
      ].map((x, i) => (i === 0 ? 'SUMMARY' : x)),
    );
    await page.getByTestId('board-change-confirm').focus();
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toHaveCount(0);
    const notice = page.getByTestId('notice');
    await expect(notice).toContainText(T[lang].done);
    await expect(notice).toContainText(uno ? T[lang].one : /\d|חוט/);
    await expect(notice).toHaveAttribute('role', 'status');
    expect(await notice.count()).toBe(1);
    // Focus is on the Inspector button (new board selected) or, with no board left, the menu button.
    await expect(uno ? opener(page) : page.getByTestId('app-menu-button')).toBeFocused();
    const after = await waitForStoredProject(
      page,
      (d) => !d.components.some((c) => c.id === f.board),
      'old board gone',
    );
    expect(after.components.some((c) => c.type === ESP)).toBe(false);
    expect(after.components.some((c) => c.type === ('board.arduino_uno_r3' as string))).toBe(uno);
    expect(after.layout.wires).toHaveLength(uno ? 1 : 0);
    expect(Object.keys(after.programs)).toHaveLength(uno ? 1 : 0);

    // Ctrl+Z: ESP32, both wires and the ESP32 code, in one step.
    await page.keyboard.press('Control+z');
    const back = await waitForStoredProject(
      page,
      (d) => d.components.some((c) => c.id === f.board),
      'undone',
    );
    expect(back.layout.wires).toHaveLength(2);
    expect(back.programs[f.board]).toBeTruthy();
    expect(back.components.filter((c) => c.type === ESP)).toHaveLength(1);
  });

  test(`palette blocks a second board (${lang})`, async ({ page }) => {
    await open(page, lang);
    const entry = page.getByTestId(`palette-${ESP}`);
    await expect(entry).toBeDisabled();
    await expect(entry).toHaveAttribute('data-unavailable', 'one_board');
    await expect(page.getByTestId('palette-note-text-one_board')).toContainText(
      lang === 'en' ? 'This project already has a board. Use Change board.' : 'בפרויקט כבר יש לוח',
    );
    await expect(entry).toHaveAccessibleDescription(/\S/);
  });

  test(`dialog: no Arduino, axe, 320 px, targets, forced colors, ${lang}`, async ({ page }) => {
    await open(page, lang);
    await opener(page).click();
    const d = dialog(page);
    await expect(d).toBeVisible();
    expect(await d.innerText()).not.toMatch(/arduino/i);
    const names = await d
      .locator('[aria-labelledby], [aria-label]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''));
    expect(names.join(' ')).not.toMatch(/arduino/i);
    if (lang === 'he')
      expect(await d.locator('.board-option-name bdi').first().getAttribute('dir')).toBe('ltr');

    await page.evaluate(axeSource);
    const violations = await page.evaluate(async (tags) => {
      const r = await (window as any).axe.run(document.querySelector('dialog'), {
        runOnly: { type: 'tag', values: tags },
      });
      return r.violations.flatMap((v: any) =>
        v.nodes.map((n: any) => `${v.id}: ${n.target.join(' ')}`),
      );
    }, TAGS);
    expect(violations).toEqual([]);

    // Forced colors: the checked option has a visible border, the focused one a ring.
    await page.keyboard.press('ArrowDown'); // keyboard modality: the ring is a :focus-visible one
    await page.keyboard.press('ArrowUp');
    await page.emulateMedia({ forcedColors: 'active' });
    const style = await page.evaluate(() => {
      const o = document.querySelector('.board-change-dialog .board-option:has(input:checked)')!;
      const cs = getComputedStyle(o);
      return {
        border: cs.borderTopStyle,
        ring: getComputedStyle(
          document.querySelector('.board-change-dialog .board-option:has(:focus-visible)') ?? o,
        ).outlineStyle,
      };
    });
    expect(style.border).not.toBe('none');
    expect(style.ring).not.toBe('none');
    await page.emulateMedia({ forcedColors: 'none' });

    // 320 px: no sideways scroll inside the dialog; every control at least 24 x 24.
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await d.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
    for (const el of await d.locator('.board-option, button, summary').all()) {
      const box = (await el.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(24);
      expect(box.height).toBeGreaterThanOrEqual(24);
    }
  });
}

test('during a run the entry points are aria-disabled, focusable, with the reason (uno-dev)', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'uno-dev', 'the Uno run exists only in the dev build');
  test.setTimeout(120_000);
  // The lesson circuit: D13 -> R1 -> LED -> GND, as a project file.
  const ok = <T extends { ok: boolean }>(r: T) => r as Extract<T, { ok: true }>;
  const UNO = 'board.arduino_uno_r3' as ComponentTypeId;
  const base = createProject({
    projectId: 'prj_run',
    deviceId: 'd',
    name: 'Run',
    appVersion: '0.2.0',
  });
  const b = ok(addComponent(base, UNO, { x: 400, y: 300 }));
  const r = ok(addComponent(b.doc, 'component.resistor' as ComponentTypeId, { x: 100, y: 200 }));
  const l = ok(addComponent(r.doc, LED, { x: 100, y: 100 }));
  const t = (c: string, terminal: string) => ({
    kind: 'terminal' as const,
    component: c,
    terminal,
  });
  let doc = ok(addWire(l.doc, t(b.id, 'd13'), t(r.id, 'a'))).doc;
  doc = ok(addWire(doc, t(r.id, 'b'), t(l.id, 'anode'))).doc;
  doc = ok(addWire(doc, t(l.id, 'cathode'), t(b.id, 'gnd'))).doc;
  await openImported(page, doc);
  await page.locator(`[data-hit="component"][data-id="${b.id}"] .component-hit`).click();
  await page.getByTestId('uno-dev-open').focus();
  await page.keyboard.press('Enter');
  await page.getByTestId('uno-run').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('uno-status')).toHaveText('Running', { timeout: 15_000 });
  await opener(page).focus();
  await expect(opener(page)).toBeFocused();
  await expect(opener(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(opener(page)).toHaveAccessibleDescription(T.en.stop);
  await expect(page.getByTestId('board-change-reason')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByTestId('notice')).toHaveText(new RegExp(T.en.stop));
  await openAppMenu(page);
  await expect(page.getByTestId('menu-change-board')).toHaveAttribute('aria-disabled', 'true');
  await page.getByTestId('menu-change-board').focus();
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByTestId('app-menu-button')).toBeFocused();
});
