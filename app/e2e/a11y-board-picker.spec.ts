/**
 * Board picker, Flow A (UNO-BOARD-PICKER-SPEC §11 checks 1-4, 13, 14; EN and HE). Runs in two
 * projects: `chromium` (production-like: ESP32 + No board) and `uno-dev` (VITE_UNO_DEV=1: the Uno
 * option first). Keyboard only: Tab from Name lands on the checked radio, arrows change it, Tab
 * reaches Create, Enter creates. The choice survives a reload. Automated checks do not establish
 * conformance: NVDA + Chrome in Hebrew is a manual pass.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';

const axeSource = readFileSync(
  createRequire(import.meta.url).resolve('axe-core/axe.min.js'),
  'utf8',
);
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const T = {
  en: { legend: 'Choose a board', none: 'No board: circuit only', created: 'Project created with' },
  he: { legend: 'בחרו לוח', none: 'בלי לוח: מעגל בלבד', created: 'הפרויקט נוצר עם' },
} as const;

async function home(page: Page, lang: 'en' | 'he') {
  await page.goto('/');
  if (lang === 'he') await page.getByTestId('language-select').selectOption('he');
  await expect(page.getByTestId('board-picker')).toBeVisible();
}
const checkedValue = (page: Page) =>
  page.evaluate(
    () => document.querySelector<HTMLInputElement>('input[name="board"]:checked')?.value ?? null,
  );

for (const lang of ['en', 'he'] as const) {
  test(`keyboard, order, default, create, reload, ${lang}`, async ({ page }, info) => {
    const uno = info.project.name === 'uno-dev';
    await home(page, lang);
    const group = page.getByRole('group', { name: T[lang].legend });
    await expect(group.getByRole('radio')).toHaveCount(uno ? 3 : 2);
    const values = await group
      .getByRole('radio')
      .evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
    expect(values).toEqual(uno ? ['uno', 'esp32', 'none'] : ['esp32', 'none']);
    expect(await checkedValue(page)).toBe('none'); // first use
    await expect(group.getByRole('radio', { name: T[lang].none })).toBeChecked();
    // Each radio's description is its own text (aria-describedby).
    for (const r of await group.getByRole('radio').all())
      await expect(r).toHaveAccessibleDescription(/.{10,}/);

    // Tab order: Name -> checked radio -> Create.
    await page.getByTestId('new-project-name').focus();
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => (document.activeElement as HTMLInputElement).value)).toBe(
      'none',
    );
    await page.keyboard.press('ArrowUp'); // previous radio, selected natively
    expect(await checkedValue(page)).toBe('esp32');
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('create-project')).toBeFocused();

    // Enter in Name still submits (with the chosen board).
    await page.getByTestId('new-project-name').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('notice')).toContainText(T[lang].created);
    await expect(page.getByTestId('notice')).toHaveAttribute('role', 'status');
    expect(await page.getByTestId('notice').count()).toBe(1);
    await expect(page.getByText('ESP32 DevKitC').first()).toBeVisible();

    // Reload Home: the last choice is pre-selected.
    await page.goto('/');
    if (lang === 'he') await page.getByTestId('language-select').selectOption('he');
    await expect(page.getByTestId('board-picker')).toBeVisible();
    expect(await checkedValue(page)).toBe('esp32');

    if (uno) {
      await page.getByTestId('new-project-name').focus();
      await page.keyboard.press('Tab');
      await page.keyboard.press('ArrowUp');
      expect(await checkedValue(page)).toBe('uno');
      await page.keyboard.press('Tab');
      await page.keyboard.press('Enter'); // Create
      await expect(page.getByTestId('notice')).toContainText('Uno (ATmega328P)');
      await expect(page.getByTestId('notice')).toContainText(T[lang].created);
      await page.goto('/');
      if (lang === 'he') await page.getByTestId('language-select').selectOption('he');
      await expect(page.getByTestId('board-picker')).toBeVisible();
      expect(await checkedValue(page)).toBe('uno');
    }
  });

  test(`no Arduino in Home, 320 px, targets, axe, ${lang}`, async ({ page }) => {
    await home(page, lang);
    const text = await page.getByTestId('home-new').innerText();
    expect(text).not.toMatch(/arduino/i);
    const names = await page
      .locator('[data-testid="home-new"] [aria-label], [data-testid="home-new"] [aria-labelledby]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''));
    expect(names.join(' ')).not.toMatch(/arduino|board\.arduino_uno_r3/i);
    // Hebrew: board names stay LTR.
    if (lang === 'he')
      expect(await page.locator('.board-option-name bdi').first().getAttribute('dir')).toBe('ltr');

    await page.setViewportSize({ width: 320, height: 800 });
    // Home itself is wider than 320 px today (desktop-first layout, not part of this slice, reported);
    // the picker must not make it worse: the picker stays inside its card.
    const inside = await page.evaluate(
      () =>
        document.querySelector('.board-picker')!.getBoundingClientRect().width <=
        document.querySelector('.home-new')!.getBoundingClientRect().width,
    );
    expect(inside).toBe(true);
    // With the picker hidden, would the page still scroll sideways? Then it is not the picker's doing.
    const base = await page.evaluate(() => {
      const fs = document.querySelector<HTMLElement>('.board-picker')!;
      fs.style.display = 'none';
      return document.documentElement.scrollWidth <= document.documentElement.clientWidth;
    });
    const withPicker = await page.evaluate(() => {
      document.querySelector<HTMLElement>('.board-picker')!.style.display = '';
      return document.documentElement.scrollWidth <= document.documentElement.clientWidth;
    });
    expect(withPicker).toBe(base);
    for (const el of await page.locator('.board-option').all()) {
      const box = (await el.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(24);
      expect(box.height).toBeGreaterThanOrEqual(24);
    }

    await page.setViewportSize({ width: 1400, height: 860 });
    await page.evaluate(axeSource);
    const violations = await page.evaluate(async (tags) => {
      const r = await (window as any).axe.run(document, { runOnly: { type: 'tag', values: tags } });
      return r.violations
        .filter((v: any) => v.impact === 'serious' || v.impact === 'critical')
        .flatMap((v: any) => v.nodes.map((n: any) => `${v.id}: ${n.target.join(' ')}`));
    }, TAGS);
    expect(violations).toEqual([]);
  });
}

test('200% zoom (640 px wide viewport): no option is clipped, focus ring visible', async ({
  page,
}) => {
  await page.setViewportSize({ width: 640, height: 400 });
  await home(page, 'en');
  const clipped = await page.evaluate(
    () =>
      [...document.querySelectorAll<HTMLElement>('.board-option')].filter(
        (o) => o.scrollWidth > o.clientWidth + 1,
      ).length,
  );
  expect(clipped).toBe(0);
  await page.getByTestId('new-project-name').focus();
  await page.keyboard.press('Tab');
  const outline = await page.evaluate(
    () =>
      getComputedStyle(document.querySelector('.board-option:has(:focus-visible)')!).outlineStyle,
  );
  expect(outline).not.toBe('none');
});
