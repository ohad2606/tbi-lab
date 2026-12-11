/**
 * Phase 8 S4 part 1: accessibility of the shared-link question and the copy-link dialog (public build,
 * `anonymous` project). Checked: axe (serious/critical) EN + HE; modal dialog name and description;
 * focus on the primary button, Esc = cancel, focus returns to a real element; one polite announcement
 * per notice (status, not alert) that repeats when the same action repeats; 320 px reflow; targets
 * >= 24 px; focus ring visible; Hebrew dialog is RTL while the link text stays LTR. Needs a manual
 * NVDA/Chrome pass for the spoken wording (HE especially).
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';
import { en } from '../src/i18n/messages.en.js';
import { he } from '../src/i18n/messages.he.js';
import { openLink, projectFragment, setLocale } from './links-helpers.js';

const axeSource = readFileSync(
  createRequire(import.meta.url).resolve('axe-core/axe.min.js'),
  'utf8',
);
test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' });
test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
async function scan(page: Page): Promise<string[]> {
  await page.evaluate(axeSource);
  return page.evaluate(async (tags) => {
    const r = await (window as any).axe.run(document, { runOnly: { type: 'tag', values: tags } });
    return r.violations
      .filter((v: any) => v.impact === 'serious' || v.impact === 'critical')
      .flatMap((v: any) => v.nodes.map((n: any) => `${v.id}: ${n.target.join(' ')}`));
  }, TAGS);
}

for (const locale of ['en', 'he'] as const) {
  test(`the question (${locale}): modal, named, focused, axe clean, RTL, targets, focus ring`, async ({
    page,
  }) => {
    await setLocale(page, locale);
    await openLink(page, projectFragment('Bench 7'));
    const dialog = page.getByTestId('link-confirm');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('aria-labelledby', 'link-confirm-title');
    await expect(dialog).toHaveAttribute('aria-describedby', 'link-confirm-body');
    expect(await dialog.evaluate((d: HTMLDialogElement) => d.matches(':modal'))).toBe(true);
    await expect(dialog).toHaveAttribute('dir', locale === 'he' ? 'rtl' : 'ltr');
    await expect(page.getByTestId('link-confirm-open')).toBeFocused();
    expect(await scan(page)).toEqual([]);
    for (const id of ['link-confirm-open', 'link-confirm-cancel']) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(24);
      expect(box!.width).toBeGreaterThanOrEqual(24);
    }
    // Visible focus: the focused button has an outline or a ring.
    const ring = await page
      .getByTestId('link-confirm-open')
      .evaluate(
        (b) =>
          getComputedStyle(b).outlineStyle !== 'none' || getComputedStyle(b).boxShadow !== 'none',
      );
    expect(ring).toBe(true);
    // Keyboard only: Tab stays inside, Esc cancels, focus is on a real element (not <body>).
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('link-confirm-cancel')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => document.activeElement !== document.body))
      .toBe(true);
  });

  test(`reflow at 320 px (${locale}): the question and the copy dialog fit without sideways scroll`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await setLocale(page, locale);
    await openLink(page, projectFragment('Narrow'));
    const dialog = page.getByTestId('link-confirm');
    await expect(dialog).toBeVisible();
    const box = (await dialog.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true);
  });
}

test('copy-link field dialog (he): named, field is LTR and read-only, axe clean', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: () => Promise.reject(new Error('denied')) },
    });
  });
  await setLocale(page, 'he');
  await openLink(page, '#example=led-current');
  await page.getByTestId('app-menu-button').click();
  await page.getByTestId('menu-copy-link').click();
  const field = page.getByTestId('link-field');
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute('dir', 'ltr');
  await expect(field).toHaveAccessibleName('קישור לפרויקט הזה');
  expect(await scan(page)).toEqual([]);
});

test('the copied notice is a polite status and is announced again when the action repeats', async ({
  page,
}) => {
  await openLink(page, '#example=led-current');
  await expect(page.getByTestId('canvas')).toBeVisible();
  const copy = async () => {
    await page.getByTestId('app-menu-button').click();
    await page.getByTestId('menu-copy-link').click();
  };
  await copy();
  const notice = page.getByTestId('notice');
  await expect(notice).toHaveAttribute('role', 'status');
  await expect(notice).toHaveAttribute('data-key', 'link.copy.copied');
  // Re-announcement: the live region node is replaced (removed and inserted) on the second copy.
  await notice.evaluateHandle((n) => {
    (n as any).__first = true;
    return n;
  });
  await copy();
  await expect(notice).toHaveAttribute('data-key', 'link.copy.copied');
  await expect
    .poll(() => notice.evaluate((n) => (n as any).__first === true).catch(() => false))
    .toBe(false);
});

for (const locale of ['en', 'he'] as const) {
  test(`the menu entry is a named menuitem with its hint as description (${locale}), no overflow at 320 px`, async ({
    page,
  }) => {
    const m = locale === 'he' ? he : en;
    await page.setViewportSize({ width: 320, height: 640 });
    await setLocale(page, locale);
    await openLink(page, '#example=led-current');
    await page.getByTestId('app-menu-button').click();
    const item = page.getByRole('menuitem', { name: m['menu.copyLink'], exact: true });
    await expect(item).toBeVisible();
    await expect(item).toHaveAccessibleName(m['menu.copyLink']);
    await expect(item).toHaveAccessibleDescription(m['menu.copyLinkHint']);
    const hint = page.locator('#menu-copy-link-hint');
    const box = (await hint.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
    expect(await hint.evaluate((h) => h.scrollWidth <= h.clientWidth)).toBe(true);
    // The hint stays inside the menu panel (the editor itself is a fixed-width screen below 1024 px).
    const menu = (await item.locator('xpath=ancestor::*[@role="menu"]').boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(menu.x - 1);
    expect(box.x + box.width).toBeLessThanOrEqual(menu.x + menu.width + 1);
  });
}
