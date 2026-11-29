/**
 * BETA-G3. WCAG 4.1.2 / 4.1.3: a single selected part is exposed (aria-current), a switch toggled
 * from the keyboard says its new state, and the 3D view's button stays held until every key and
 * pointer holding it lets go.
 */
import { expect, test, type Page } from '@playwright/test';
import { en } from '../src/i18n/messages.en.js';
import { he } from '../src/i18n/messages.he.js';
import { component, goToProjects } from './helpers.js';

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => {
    throw e;
  });
  await page.addInitScript(() => localStorage.setItem('tbi-lab.3d.inspect', '1'));
});

async function open(page: Page, example: string, lang: 'en' | 'he' = 'en') {
  await page.goto('/');
  const library = page.getByTestId('example-list');
  await expect(library.or(page.getByTestId('canvas'))).toBeVisible();
  if (!(await library.isVisible())) await goToProjects(page);
  await page.getByTestId('language-select').selectOption(lang);
  await page.getByTestId(`open-example-${example}`).click();
  await expect(page.locator('[data-hit="component"]').first()).toBeVisible();
}

for (const lang of ['en', 'he'] as const) {
  test(`${lang}: the only selected part is current; among several the name says so`, async ({
    page,
  }) => {
    await open(page, 'led-current', lang);
    const parts = page.locator('[data-hit="component"]');
    const [first, second] = [parts.nth(0), parts.nth(1)];
    const name = await first.getAttribute('aria-label');
    await first.focus();
    await expect(first).toHaveAttribute('aria-current', 'true');
    await expect(first).toHaveAttribute('aria-label', name!);
    await second.focus();
    await expect(second).toHaveAttribute('aria-current', 'true');
    await expect(first).not.toHaveAttribute('aria-current');
    // Several selected: the word is in each selected name, and nothing is "current".
    await page.keyboard.press('ControlOrMeta+a');
    await expect(page.locator('[data-hit="component"][aria-current]')).toHaveCount(0);
    await expect(first).toHaveAttribute(
      'aria-label',
      `${name}, ${lang === 'en' ? 'selected' : 'נבחר'}`,
    );
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-hit="component"][aria-current]')).toHaveCount(0);
    await expect(first).toHaveAttribute('aria-label', name!);
  });

  test(`${lang}: toggling a switch with Enter or Space says the new state`, async ({ page }) => {
    await open(page, 'rgb-mixer', lang);
    const sw = component(page, 'SW3');
    const said = page.getByTestId('kbwire-status');
    const word = (closed: boolean) =>
      lang === 'en' ? (closed ? 'closed' : 'open') : closed ? 'סגור' : 'פתוח';
    await sw.focus();
    let closed = (await sw.getAttribute('data-closed')) === 'true';
    for (const key of ['Enter', 'Space']) {
      await page.keyboard.press(key);
      closed = !closed;
      await expect(sw).toHaveAttribute('data-closed', String(closed));
      await expect(said).toContainText('SW3');
      await expect(said).toContainText(word(closed));
    }
  });
}

test('3D: a held button is released only when every holder lets go; blur releases', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await open(page, 'push-button');
  await page.getByTestId('view-3d').click();
  const view = page.getByTestId('view3d');
  await expect(view).toHaveAttribute('data-status', 'ready', { timeout: 120_000 });
  await page.getByTestId('view3d-view-top').click();
  const at = await page.evaluate(() => {
    const host = document.querySelector('[data-testid="view3d-host"]') as unknown as {
      tbiViewer: { screenOf(p: [number, number, number]): { x: number; y: number } };
      tbiActuators: { id: string; box: Record<string, number> }[];
    };
    const b = host.tbiActuators.find((a) => a.id === 'SW1')!.box;
    return host.tbiViewer.screenOf([(b.x0! + b.x1!) / 2, b.top!, (b.z0! + b.z1!) / 2]);
  });
  await page.mouse.click(at.x, at.y);
  await expect(view).toHaveAttribute('data-selected', 'C:SW1');
  const control = page.getByTestId('view3d-control');
  await page.getByTestId('view3d-host').focus();
  await page.keyboard.press('Tab');
  // Stopped: still reachable, and looks disabled in forced colours too.
  await expect(control).toBeFocused();
  await expect(control).toHaveAttribute('aria-disabled', 'true');
  await page.emulateMedia({ forcedColors: 'active' });
  await expect(control).toHaveCSS('border-top-style', 'dashed');
  await page.emulateMedia({ forcedColors: 'none' });
  await page.getByTestId('sim-run').click();
  await expect(page.getByTestId('sim-status')).toHaveAttribute('data-status', 'running');
  await page.getByTestId('view3d-host').focus();
  await page.keyboard.press('Tab');
  await expect(control).toBeFocused();
  const pressed = () => expect(view).toHaveAttribute('data-controls', /SW1:pressed/);
  const released = () => expect(view).not.toHaveAttribute('data-controls', /SW1:pressed/);
  const box = (await control.boundingBox())!;
  const middle = [box.x + box.width / 2, box.y + box.height / 2] as const;
  // Mouse held, Enter pressed and let go: still held.
  await page.mouse.move(...middle);
  await page.mouse.down();
  await pressed();
  await page.keyboard.press('Enter');
  await pressed();
  await page.mouse.up();
  await released();
  // Enter held, a click on top of it: still held until Enter is up.
  await page.keyboard.down('Enter');
  await page.mouse.down();
  await page.mouse.up();
  await pressed();
  await page.keyboard.up('Enter');
  await released();
  // Two keys.
  await page.keyboard.down('Space');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Space');
  await pressed();
  await page.keyboard.up('Enter');
  await released();
  // Focus leaves while both hold: released at once.
  await page.mouse.down();
  await page.keyboard.down('Enter');
  await page.keyboard.press('Tab');
  await released();
  await page.keyboard.up('Enter');
  await page.mouse.up();
  await released();
  // A key held on the view, then a press on the button (focus moves): the mouse keeps it.
  await page.getByTestId('view3d-host').focus();
  await page.keyboard.down('Space');
  await pressed();
  await page.keyboard.press('Tab');
  await released();
  await page.keyboard.up('Space');
});

for (const lang of ['en', 'he'] as const) {
  test(`${lang}: the motion sensor's name carries its state and follows a toggle`, async ({
    page,
  }) => {
    await open(page, 'esp32-motion-relay', lang);
    const pir = component(page, 'U2');
    const m = lang === 'en' ? en : he;
    const before = (await pir.getAttribute('data-motion')) === 'true';
    const word = (on: boolean) => m[on ? 'switch.state.motion' : 'switch.state.noMotion'];
    await expect(pir).toHaveAttribute('aria-label', new RegExp(`, ${word(before)}(,|$)`));
    await pir.focus();
    await page.keyboard.press('Enter');
    await expect(pir).toHaveAttribute('data-motion', String(!before));
    await expect(pir).toHaveAttribute('aria-label', new RegExp(`, ${word(!before)}(,|$)`));
  });
}
