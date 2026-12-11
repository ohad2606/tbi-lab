/**
 * Phase 8 S4 part 1: account-free links in the public (anonymous) build. A link opens a built-in
 * example or asks before saving a shared project; nothing runs by itself; the address is cleaned;
 * #admin and #diag3d are left alone; "Copy link to this project" round-trips. EN and HE.
 */
import { expect, test } from '@playwright/test';
import { storedProjects, waitForStoredProject } from './helpers.js';
import { openLink, projectFragment, setLocale } from './links-helpers.js';

test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' });

for (const locale of ['en', 'he'] as const) {
  test.describe(`links (${locale})`, () => {
    test.beforeEach(async ({ page }) => {
      await setLocale(page, locale);
    });

    test('#example= opens the built-in example, never runs it, and cleans the address', async ({
      page,
    }) => {
      await openLink(page, '#example=led-current');
      await expect(page.getByTestId('canvas')).toBeVisible();
      await expect(page.getByTestId('first-run-dialog')).toHaveCount(0);
      expect(await page.evaluate(() => location.hash)).toBe('');
      await expect(page.getByTestId('sim-status')).not.toHaveAttribute('data-status', 'running');
      expect(await storedProjects(page)).toHaveLength(1);
      await page.reload();
      await expect(page.getByTestId('example-list')).toBeVisible();
      expect(await storedProjects(page)).toHaveLength(1);
    });

    test('an unknown example id: one plain notice, Home stays, the id is not echoed', async ({
      page,
    }) => {
      await openLink(page, '#example=no-such-example-zzz');
      await expect(page.getByTestId('notice')).toHaveAttribute('data-key', 'link.unknown');
      await expect(page.getByTestId('notice')).not.toContainText('zzz');
      await expect(page.getByTestId('example-list')).toBeVisible();
      expect(await storedProjects(page)).toHaveLength(0);
    });

    test('#p=: the question shows name and part count; Cancel stores nothing; reload opens nothing', async ({
      page,
    }) => {
      await openLink(page, projectFragment('Lab <b>1</b>'));
      const dialog = page.getByTestId('link-confirm');
      await expect(dialog).toBeVisible();
      await expect(page.getByTestId('link-confirm-open')).toBeFocused();
      await expect(dialog).toContainText('Lab <b>1</b>'); // literal text, never markup
      await expect(dialog.locator('b')).toHaveCount(0);
      await expect(dialog).toContainText('2'); // the PSU and the ground
      expect(await page.evaluate(() => location.hash)).toBe('');
      await page.getByTestId('link-confirm-cancel').click();
      await expect(dialog).toHaveCount(0);
      expect(await storedProjects(page)).toHaveLength(0);
      await page.reload();
      await expect(page.getByTestId('example-list')).toBeVisible();
      await expect(page.getByTestId('link-confirm')).toHaveCount(0);
      expect(await storedProjects(page)).toHaveLength(0);
    });

    test('Esc cancels like Cancel', async ({ page }) => {
      await openLink(page, projectFragment('Esc lab'));
      await expect(page.getByTestId('link-confirm-open')).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('link-confirm')).toHaveCount(0);
      expect(await storedProjects(page)).toHaveLength(0);
    });

    test('Open a copy: a new project with a new id, opened, not running', async ({ page }) => {
      await openLink(page, projectFragment('Shared lab'));
      await page.getByTestId('link-confirm-open').click();
      await expect(page.getByTestId('canvas')).toBeVisible();
      await expect(page.getByTestId('sim-status')).not.toHaveAttribute('data-status', 'running');
      const stored = await storedProjects(page);
      expect(stored).toHaveLength(1);
      expect(stored[0]!.name).toBe('Shared lab');
      expect(stored[0]!.projectId).not.toBe('prj_sharedorigin');
      await expect(page.getByTestId('notice')).toHaveAttribute('data-key', 'link.opened');
    });

    test('a damaged link: one notice, nothing opened or stored', async ({ page }) => {
      await openLink(page, '#p=AAAA');
      await expect(page.getByTestId('notice')).toHaveAttribute('data-key', 'link.error.damaged');
      await expect(page.getByTestId('link-confirm')).toHaveCount(0);
      expect(await storedProjects(page)).toHaveLength(0);
    });

    test('a #p= that fails the grammar: one notice, address cleared; #example= too', async ({
      page,
    }) => {
      for (const bad of [`#p=${'A'.repeat(16385)}`, '#p=ab$cd', '#example=Bad_Id']) {
        await openLink(page, bad);
        await expect(page.getByTestId('notice')).toHaveAttribute('data-key', 'link.error.damaged');
        expect(await page.evaluate(() => location.hash)).toBe('');
        expect(await storedProjects(page)).toHaveLength(0);
      }
    });

    test('a link typed while a link dialog is open does not replace it and is not kept (F3)', async ({
      page,
    }) => {
      await page.goto('/');
      await expect(page.getByTestId('example-list')).toBeVisible();
      await page.evaluate((h) => (location.hash = h), projectFragment('First').slice(1));
      await expect(page.getByTestId('link-confirm')).toContainText('First');
      await page.evaluate((h) => (location.hash = h), projectFragment('Second').slice(1));
      await expect(page.getByTestId('link-confirm')).toContainText('First');
      await expect(page.getByTestId('link-confirm')).not.toContainText('Second');
      // The dropped link leaves the address bar (the first link's fragment is cleared the same way).
      await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
      await page.getByTestId('link-confirm-cancel').click();
      await page.reload();
      await expect(page.getByTestId('example-list')).toBeVisible();
      await expect(page.getByTestId('link-confirm')).toHaveCount(0);
      expect(await storedProjects(page)).toHaveLength(0);
    });

    test('two links in a row: the first wins even while it is still being decoded (F3)', async ({
      page,
    }) => {
      await page.goto('/');
      await expect(page.getByTestId('example-list')).toBeVisible();
      await page.evaluate(
        ([a, b]) => {
          location.hash = a!;
          setTimeout(() => (location.hash = b!), 0);
        },
        [projectFragment('First').slice(1), projectFragment('Second').slice(1)],
      );
      await expect(page.getByTestId('link-confirm')).toContainText('First');
      await expect(page.getByTestId('link-confirm')).not.toContainText('Second');
      await expect.poll(() => page.evaluate(() => location.hash)).toBe('');
    });

    test('a foreign fragment typed while a dialog is open is left alone', async ({ page }) => {
      await page.goto('/');
      await expect(page.getByTestId('example-list')).toBeVisible();
      await page.evaluate((h) => (location.hash = h), projectFragment('First').slice(1));
      await expect(page.getByTestId('link-confirm')).toContainText('First');
      await page.evaluate(() => (location.hash = 'diag3d'));
      await expect(page.getByTestId('link-confirm')).toContainText('First');
      expect(await page.evaluate(() => location.hash)).toBe('#diag3d');
    });

    test('a hostile 250 KiB name is capped in the question and the stored copy', async ({
      page,
    }) => {
      await openLink(page, projectFragment('x'.repeat(100 * 1024) + '\u2069\u202e'));
      const title = await page.getByTestId('link-confirm').locator('h2').innerText();
      expect(title.length).toBeLessThan(140);
      await expect(page.getByTestId('link-confirm-open')).toBeInViewport();
      await page.getByTestId('link-confirm-open').click();
      await expect(page.getByTestId('canvas')).toBeVisible();
      const p = await waitForStoredProject(page, (d) => d.name.length > 0, 'stored copy');
      expect(Array.from(p.name).length).toBeLessThanOrEqual(61);
    });

    test('a link typed while the app is open goes through the question', async ({ page }) => {
      await page.goto('/');
      await expect(page.getByTestId('example-list')).toBeVisible();
      await page.evaluate((h) => (location.hash = h), projectFragment('Later').slice(1));
      await expect(page.getByTestId('link-confirm')).toBeVisible();
      await page.getByTestId('link-confirm-cancel').click();
      expect(await storedProjects(page)).toHaveLength(0);
    });
  });
}

test('#admin and #diag3d are left untouched', async ({ page }) => {
  for (const h of ['#admin', '#diag3d']) {
    await openLink(page, h);
    await expect(page.getByTestId('example-list')).toBeVisible();
    expect(await page.evaluate(() => location.hash)).toBe(h);
  }
});

test.describe('copy link', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  for (const locale of ['en', 'he'] as const) {
    test(`round trip through the menu (${locale}): copy, open the link elsewhere, same parts`, async ({
      page,
    }) => {
      await setLocale(page, locale);
      await openLink(page, '#example=led-current');
      await expect(page.getByTestId('canvas')).toBeVisible();
      const parts = (await storedProjects(page))[0]!.components.length;
      await page.getByTestId('app-menu-button').click();
      await page.getByTestId('menu-copy-link').click();
      await expect(page.getByTestId('notice')).toHaveAttribute('data-key', 'link.copy.copied');
      await expect(page.getByTestId('app-menu-button')).toBeFocused();
      const url = await page.evaluate(() => navigator.clipboard.readText());
      expect(url).toMatch(/#p=[A-Za-z0-9_-]+$/);
      expect(url.length).toBeLessThanOrEqual(8192);
      await page.goto('about:blank');
      await page.goto(url);
      await page.getByTestId('link-confirm-open').click();
      await expect(page.getByTestId('canvas')).toBeVisible();
      const all = await storedProjects(page);
      expect(all).toHaveLength(2);
      expect(all.map((p) => p.components.length)).toEqual([parts, parts]);
      expect(new Set(all.map((p) => p.projectId)).size).toBe(2);
    });
  }

  test('when the browser refuses the clipboard: a read-only selected field; Esc returns focus', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: () => Promise.reject(new Error('denied')) },
      });
    });
    await openLink(page, '#example=led-current');
    await page.getByTestId('app-menu-button').click();
    await page.getByTestId('menu-copy-link').click();
    const field = page.getByTestId('link-field');
    await expect(field).toBeFocused();
    await expect(field).toHaveAttribute('readonly', '');
    await expect(page.getByTestId('link-share-body')).toContainText('whole project');
    expect(await field.inputValue()).toMatch(/#p=/);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('link-share')).toHaveCount(0);
    await expect(page.getByTestId('app-menu-button')).toBeFocused();
  });

  for (const locale of ['en', 'he'] as const) {
    test(`over 8 KiB (${locale}): says so and offers the file download`, async ({ page }) => {
      await setLocale(page, locale);
      let s = 7;
      const name = Array.from({ length: 9000 }, () => {
        s = (s * 1103515245 + 12345) & 0x7fffffff;
        return String.fromCharCode(48 + (s % 75));
      }).join('');
      await openLink(page, projectFragment('Long one'));
      await page.getByTestId('link-confirm-open').click();
      await expect(page.getByTestId('canvas')).toBeVisible();
      await page.getByTestId('project-name').fill(name);
      await page.keyboard.press('Enter');
      await waitForStoredProject(page, (d) => d.name === name, 'long name stored');
      await page.getByTestId('app-menu-button').click();
      await page.getByTestId('menu-copy-link').click();
      await expect(page.getByTestId('link-share')).toBeVisible();
      await expect(page.getByTestId('link-field')).toHaveCount(0);
      const download = page.waitForEvent('download');
      await page.getByTestId('link-share-download').click();
      expect((await download).suggestedFilename()).toMatch(/\.tbilab$/);
    });
  }
});

test('no run starts from a link, even when the shared project is open', async ({ page }) => {
  await openLink(page, projectFragment('Quiet'));
  await page.getByTestId('link-confirm-open').click();
  await expect(page.getByTestId('canvas')).toBeVisible();
  await page.waitForTimeout(800);
  await expect(page.getByTestId('sim-status')).not.toHaveAttribute('data-status', 'running');
});
