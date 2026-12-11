/**
 * BETA-G3 / A11Y-028, WCAG 4.1.3: every connection change is announced once, in one shared polite
 * region, in the page language; loading a circuit is silent; the 3D view's "closed" / "open" does
 * not outlive the state it names.
 */
import { expect, test, type Page } from '@playwright/test';
import { en } from '../src/i18n/messages.en.js';
import { he } from '../src/i18n/messages.he.js';
import { component, goToProjects } from './helpers.js';

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => {
    throw e;
  });
});

async function open(page: Page, example: string, lang: 'en' | 'he') {
  await page.goto('/');
  const library = page.getByTestId('example-list');
  await expect(library.or(page.getByTestId('canvas'))).toBeVisible();
  if (!(await library.isVisible())) await goToProjects(page);
  await page.getByTestId('language-select').selectOption(lang);
  await page.getByTestId(`open-example-${example}`).click();
  await expect(page.locator('[data-hit="component"]').first()).toBeVisible();
}

/** Two animation frames: an announcement is set on the frame after its edit. */
const settle = (page: Page) =>
  page.evaluate(
    () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  );

/** Records every non-empty text any live region takes from now on, with its test id. */
async function record(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { tbiSaid: string[]; tbiWatch?: MutationObserver };
    w.tbiSaid = [];
    w.tbiWatch?.disconnect();
    const last = new Map<Element, string>();
    const read = () => {
      for (const el of document.querySelectorAll('[role="status"], [aria-live]')) {
        const text = (el.textContent ?? '').replace(/[\u2066-\u2069\u00a0]/g, '').trim();
        if (text !== (last.get(el) ?? '') && text)
          w.tbiSaid.push(`${el.getAttribute('data-testid')}: ${text}`);
        last.set(el, text);
      }
    };
    for (const el of document.querySelectorAll('[role="status"], [aria-live]'))
      last.set(el, (el.textContent ?? '').replace(/[\u2066-\u2069\u00a0]/g, '').trim());
    w.tbiWatch = new MutationObserver(read);
    w.tbiWatch.observe(document.body, { subtree: true, childList: true, characterData: true });
  });
}

/** The announcements about connections or removal since `record`, from every live region. */
async function heard(page: Page, about: RegExp) {
  await settle(page);
  const all = await page.evaluate(() => (window as unknown as { tbiSaid: string[] }).tbiSaid);
  return all.filter((s) => about.test(s));
}

const TEXT = {
  en: {
    about: /Removed|removed|Connected|Connections|added|reconnected/,
    removed: /^Removed wire: .+ to .+$/,
    made: /^Connected .+ to .+$/,
    part: /^.?R1.? removed\. (Removed wire: .+|Connections removed: \d+)\s*$/,
    back: /^.?R1.? added\. (Connected .+|Connections added: \d+)\s*$/,
  },
  he: {
    about: /חוט|חובר|חיבורים|הוסר|נוסף/,
    removed: /^החוט הוסר: .+ אל .+$/,
    made: /^חובר .+ אל .+$/,
    part: /^.?R1.? הוסר\. (החוט הוסר: .+|חיבורים שהוסרו: \d+)\s*$/,
    back: /^.?R1.? נוסף\. (חובר .+|חיבורים שנוספו: \d+)\s*$/,
  },
};

for (const lang of ['en', 'he'] as const) {
  test(`${lang}: each connection change is said once; loading is silent`, async ({ page }) => {
    const t = TEXT[lang];
    await open(page, 'led-current', lang);
    const region = page.getByTestId('connection-status');
    await expect(region).toHaveAttribute('role', 'status');
    await expect(region).toHaveAttribute('dir', lang === 'he' ? 'rtl' : 'ltr');
    await settle(page);
    await expect(region).toHaveText('');

    /** Does `act` and expects exactly one announcement, in the shared region. */
    const once = async (act: () => Promise<unknown>, want: RegExp) => {
      await record(page);
      await act();
      await expect(region).toHaveText(want);
      const said = await heard(page, t.about);
      expect(said, said.join(' | ')).toHaveLength(1);
      expect(said[0]).toMatch(/^connection-status: /);
    };
    const key = (k: string) => () => page.keyboard.press(k);
    const canvas = page.getByTestId('canvas');

    // Delete key on a wire chosen from the keyboard, then undo and redo.
    await canvas.focus();
    await page.keyboard.press(']');
    // Choosing a wire has its own announcement, set a frame later: let it arrive before recording.
    await expect(page.getByTestId('kbwire-status')).toContainText('Delete');
    await once(key('Delete'), t.removed);
    await once(key('ControlOrMeta+z'), t.made);
    await once(() => page.getByTestId('redo').click(), t.removed);
    await once(() => page.getByTestId('undo').click(), t.made);

    // Wires list, then the Properties button.
    await page.getByTestId('wires-list').getByRole('button').first().click();
    await expect(page.getByTestId('wires-list-status')).not.toHaveText('');
    await settle(page);
    await once(() => page.getByTestId('inspector-delete').click(), t.removed);
    await once(key('ControlOrMeta+z'), t.made);

    // A part with its wires: one summary, from either path.
    await component(page, 'R1').focus();
    await once(key('Delete'), t.part);
    await once(key('ControlOrMeta+z'), t.back);
    await component(page, 'R1').focus();
    await once(() => page.getByTestId('inspector-delete').click(), t.part);
    await once(key('ControlOrMeta+z'), t.back);

    // Another example: silent.
    await goToProjects(page);
    await page.getByTestId('open-example-rgb-mixer').click();
    await expect(component(page, 'SW3')).toBeVisible();
    await settle(page);
    await expect(region).toHaveText('');
  });

  test(`${lang}: a wire made with the keyboard or the pointer is said once`, async ({ page }) => {
    const t = TEXT[lang];
    await page.goto('/');
    const library = page.getByTestId('example-list');
    await expect(library.or(page.getByTestId('canvas'))).toBeVisible();
    if (!(await library.isVisible())) await goToProjects(page);
    await page.getByTestId('language-select').selectOption(lang);
    await page.getByTestId('new-project-name').fill(`announce ${lang}`);
    await page.getByTestId('new-project-name').press('Enter');
    await expect(page.getByTestId('canvas')).toBeVisible();
    // A new project has a supply and a ground, not connected.
    const region = page.getByTestId('connection-status');
    await record(page);
    await component(page, 'PSU1').focus();
    await page.keyboard.press('w');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await expect(region).toHaveText(t.made);
    expect(await heard(page, /^(connection|kbwire|inspector)-status: .*(Connected|חובר )/)).toEqual(
      [expect.stringMatching(/^connection-status: /)],
    );
    await page.keyboard.press('Escape');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(region).toHaveText(t.removed);

    await record(page);
    const at = async (id: string, nth: number) => {
      const box = (await page
        .locator(`[data-hit="terminal"][data-component="${id}"]`)
        .nth(nth)
        .boundingBox())!;
      return [box.x + box.width / 2, box.y + box.height / 2] as const;
    };
    await page.mouse.click(...(await at('PSU1', 1)));
    await page.mouse.click(...(await at('GND1', 0)));
    await expect(region).toHaveText(t.made);
    const said = await heard(page, t.about);
    expect(said, said.join(' | ')).toHaveLength(1);
  });

  test(`${lang}: the 3D view's said state is cleared by undo and the Properties toggle`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const m = lang === 'en' ? en : he;
    await open(page, 'rgb-mixer', lang);
    await component(page, 'SW3').focus();
    await page.getByTestId('view-3d').click();
    const view = page.getByTestId('view3d');
    await expect(view).toHaveAttribute('data-status', 'ready', { timeout: 120_000 });
    await expect(view).toHaveAttribute('data-selected', 'C:SW3');
    await page.getByTestId('sim-run').click();
    await expect(page.getByTestId('sim-status')).toHaveAttribute('data-status', 'running');
    const said = page.getByTestId('view3d-said');
    const host = page.getByTestId('view3d-host');
    const button = page.getByTestId('view3d-control');
    const checked = () => button.getAttribute('aria-checked');
    const words = new RegExp(`${m['switch.state.open']}|${m['switch.state.closed']}`);
    // The view operates its switch only once ITS render sees the run (the control's
    // aria-disabled follows the same flag as the Enter handler), not when sim-status does.
    await expect(button).not.toHaveAttribute('aria-disabled', 'true');
    const press = async () => {
      await host.focus();
      await expect(host).toBeFocused();
      await page.keyboard.press('Enter');
    };

    let before = await checked();
    await press();
    await expect(said).toContainText(words);
    await expect(button).not.toHaveAttribute('aria-checked', before!);
    await page.getByTestId('undo').click();
    await expect(button).toHaveAttribute('aria-checked', before!);
    await expect(said).toHaveText('');

    await press();
    await expect(said).toContainText(words);
    before = await checked();
    // The switch's own control in the Properties panel.
    await page.getByTestId('inspector').getByRole('checkbox').first().click();
    await expect(button).not.toHaveAttribute('aria-checked', before!);
    await settle(page);
    await expect(said).toHaveText('');
  });
}
