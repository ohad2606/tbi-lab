/**
 * BETA-G3 follow-ups, WCAG 4.1.3 and 4.1.2: a keyboard re-pick that dissolves a junction names the
 * moved wire; opening a stored project again announces no connection change; a junction's name has
 * a role and adds no Tab stop. English and Hebrew.
 */
import { expect, test, type Page } from '@playwright/test';
import { en } from '../src/i18n/messages.en.js';
import { he } from '../src/i18n/messages.he.js';
import { goToProjects, reopenFromLibrary, waitForStoredProject } from './helpers.js';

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

const settle = (page: Page) =>
  page.evaluate(
    () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  );

const DONE = {
  en: /^Wire \d+ reconnected: .+ to .?SW3 /,
  he: /^חוט \d+ חובר מחדש: .+ אל .?SW3 /,
};

for (const lang of ['en', 'he'] as const) {
  const m = lang === 'en' ? en : he;

  test(`${lang}: a keyboard re-pick that dissolves a junction names the moved wire`, async ({
    page,
  }) => {
    await open(page, 'rgb-mixer', lang);
    const status = page.getByTestId('kbwire-status');
    const region = page.getByTestId('connection-status');
    const junctions = page.locator('g.junctions [data-hit="junction"]');
    const had = await junctions.count();
    await page.getByTestId('wires-list').locator('[data-wire="W11"]').click();
    await expect(page.getByTestId('wires-list-status')).not.toHaveText('');
    await page.getByTestId('canvas').focus();
    await page.keyboard.press('e');
    await page.keyboard.press('2');
    await expect(status).toContainText('Tab');
    // Tab through the targets to the pin that leaves only two wires on the old junction.
    const target = page.locator(
      '[data-component="SW3"][data-terminal="a"][data-kb-candidate="true"]',
    );
    for (let i = 0; i < 200 && !(await target.count()); i++) {
      await page.keyboard.press('Tab');
      await settle(page);
    }
    await expect(target).toHaveCount(1);
    await expect(region).toHaveText('');
    await page.keyboard.press('Enter');
    await expect(region).toHaveText(DONE[lang]);
    expect(await junctions.count()).toBeLessThan(had);

    // Undo carries no intent: the generic message, never a guessed wire.
    await page.keyboard.press('ControlOrMeta+z');
    await expect(region).toHaveText(m['connchange.rearranged']);
  });

  test(`${lang}: a junction's name has a role and is not a Tab stop`, async ({ page }) => {
    await open(page, 'rgb-mixer', lang);
    const dots = page.locator('g.junctions [data-hit="junction"] .junction-dot');
    const count = await dots.count();
    expect(count).toBeGreaterThan(0);
    await expect(page.getByTestId('canvas').getByRole('img', { name: /J\d+/ })).toHaveCount(count);
    for (const dot of await dots.all()) {
      await expect(dot).toHaveAttribute('role', 'img');
      await expect(dot).toHaveAttribute('aria-label', /J\d+/);
      await expect(dot).not.toHaveAttribute('tabindex', /.*/);
    }
  });

  test(`${lang}: opening the open project again after another tab changed it is silent`, async ({
    page,
    context,
  }) => {
    await page.goto('/');
    const library = page.getByTestId('example-list');
    await expect(library.or(page.getByTestId('canvas'))).toBeVisible();
    if (!(await library.isVisible())) await goToProjects(page);
    await page.getByTestId('language-select').selectOption(lang);
    await page.getByTestId('open-guide-led-resistor').click();
    await page.getByTestId('guide-open-example').click();
    const wires = page.getByTestId('wires-list').getByRole('button');
    await expect(wires).not.toHaveCount(0);
    const count = await wires.count();
    await waitForStoredProject(page, (d) => d.layout.wires.length === count, 'stored');

    const other = await context.newPage();
    await other.goto('/');
    await reopenFromLibrary(other);
    await other.getByTestId('wires-list').getByRole('button').first().click();
    await other.getByTestId('inspector-delete').click();
    await waitForStoredProject(other, (d) => d.layout.wires.length === count - 1, 'one fewer');
    await other.close();

    // The guide's "Go back to my copy" reads the stored project again, in the open editor.
    await expect(wires).toHaveCount(count);
    await page.getByTestId('guide-go-back').click();
    await expect(wires).toHaveCount(count - 1);
    await settle(page);
    await settle(page);
    await expect(page.getByTestId('connection-status')).toHaveText('');
  });
}
