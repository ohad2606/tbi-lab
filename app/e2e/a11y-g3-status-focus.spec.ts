/**
 * BETA-G3, WCAG 4.1.3 and 2.4.3: status messages are inserted into live regions that already
 * exist, and an action that removes or disables the focused control leaves focus on a real one.
 */
import { expect, test, type Page } from '@playwright/test';
import { createProject, openAppMenu, place } from './helpers.js';

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => {
    throw e;
  });
});

const NOTICE_REGIONS = [
  'session-status',
  'rating-status',
  'operating-status',
  'not-connected-status',
  'readonly-status',
  'notice-status',
  'update-status',
];

/** An empty, always-mounted polite region that takes no room. */
async function expectIdleRegion(page: Page, id: string) {
  const region = page.getByTestId(id);
  await expect(region, id).toHaveAttribute('role', 'status');
  await expect(region, id).toBeEmpty();
  expect(await region.evaluate((e) => e.getBoundingClientRect().height), id).toBe(0);
}

async function openEsp32(page: Page) {
  await page.goto('/');
  await page.getByTestId('open-example-esp32-blink').click();
  await expect(page.getByTestId('canvas')).toBeVisible();
}

async function openCode(page: Page) {
  await openEsp32(page);
  await page.getByTestId('view-code').click();
  await expect(page.getByTestId('code-view')).toBeVisible();
}

test('4.1.3 notice and update regions exist, empty and without height, before any message', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByTestId('example-list')).toBeVisible();
  for (const id of NOTICE_REGIONS) await expectIdleRegion(page, id);
  await createProject(page);
  for (const id of NOTICE_REGIONS) await expectIdleRegion(page, id);
});

test('4.1.3 and 2.4.3 an info notice appears inside its region; Dismiss moves focus to main', async ({
  page,
}) => {
  await openCode(page);
  await expectIdleRegion(page, 'notice-status');
  await page.getByTestId('program-language').selectOption({ index: 1 });
  const notice = page.getByTestId('notice-status').getByTestId('notice');
  await expect(notice).toBeVisible();
  // One announcer only: the region, not also the notice.
  await expect(notice).not.toHaveAttribute('role', /.*/);
  await expect(page.getByTestId('notice')).toHaveCount(1);
  await notice.locator('button').last().focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('notice')).toHaveCount(0);
  await expect(page.locator('main#main')).toBeFocused();
});

test('4.1.3 and 2.4.3 the update message appears inside its region; Later moves focus to main', async ({
  page,
  request,
}) => {
  const v = await (await request.get('/version.json')).json();
  const newer = { ...v, commit: 'f'.repeat(40), shortCommit: 'fffffff', dirty: false };
  await page.route('**/version.json', (route) => route.fulfill({ json: newer }));
  await page.goto('/');
  await expect(page.getByTestId('example-list')).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  const banner = page.getByTestId('update-status').getByTestId('update-banner');
  await expect(banner).toBeVisible();
  await expect(banner).not.toHaveAttribute('role', /.*/);
  await page.getByTestId('update-later').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('update-banner')).toHaveCount(0);
  await expect(page.locator('main#main')).toBeFocused();
});

test('2.4.3 export reminder Dismiss on the Projects screen moves focus to main', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'storage', {
      value: { persisted: async () => false, persist: async () => false },
      configurable: true,
    });
  });
  await createProject(page);
  await place(page, 'component.resistor', { x: 0, y: 0 });
  await expect(page.getByTestId('export-reminder')).toBeVisible();
  await openAppMenu(page);
  await page.getByTestId('menu-projects').click();
  await expect(page.getByTestId('example-list')).toBeVisible();
  await page.getByTestId('export-reminder-dismiss').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('export-reminder')).toHaveCount(0);
  await expect(page.locator('main#main')).toBeFocused();
});

test('4.1.3 code view and terminal regions exist before their messages', async ({ page }) => {
  await openCode(page);
  await expectIdleRegion(page, 'build-older-status');
  await expectIdleRegion(page, 'build-features-status');
  await expectIdleRegion(page, 'mcu-program-end-status');
});

/** Open the menu with the keyboard and activate an item with Enter. */
async function chooseByKeyboard(page: Page, item: string) {
  await page.getByTestId('app-menu-button').focus();
  await page.keyboard.press('Enter');
  await page.getByTestId(item).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('app-menu')).toHaveCount(0);
}

test('2.4.3 menu actions leave focus on the menu button (capabilities, import, export)', async ({
  page,
}) => {
  await createProject(page);
  const button = page.getByTestId('app-menu-button');

  await chooseByKeyboard(page, 'menu-capabilities');
  await expect(page.getByTestId('capabilities-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('capabilities-dialog')).toHaveCount(0);
  await expect(button).toBeFocused();

  const chooser = page.waitForEvent('filechooser');
  await chooseByKeyboard(page, 'menu-import');
  await chooser;
  await expect(button).toBeFocused();

  const download = page.waitForEvent('download');
  await chooseByKeyboard(page, 'export-current');
  await download;
  await expect(button).toBeFocused();
});

test('2.4.3 New project and First run from the menu still place their own focus', async ({
  page,
}) => {
  await createProject(page);
  await chooseByKeyboard(page, 'menu-first-run');
  await expect(page.getByTestId('first-run-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('first-run-dialog')).toHaveCount(0);
  await expect(page.getByTestId('app-menu-button')).toBeFocused();
  await chooseByKeyboard(page, 'menu-new-project');
  await expect(page.getByTestId('new-project-name')).toBeFocused();
});

test('2.4.3 Build keeps focus while a build runs; a second press starts nothing', async ({
  page,
  request,
}) => {
  await request.post('http://127.0.0.1:7499/__test/reset-builds');
  let posts = 0;
  page.on('request', (r) => {
    if (r.method() === 'POST' && new URL(r.url()).pathname === '/build/v1/builds') posts++;
  });
  await openCode(page);
  await page.getByTestId('code-text').press('Control+End');
  await page.keyboard.type(`\n// g3 ${Date.now()}`);
  const build = page.getByTestId('build-button');
  await build.focus();
  await page.keyboard.press('Enter');
  await expect(build).toHaveAttribute('aria-disabled', 'true');
  await expect(build).not.toHaveAttribute('disabled', /.*/);
  await expect(build).toBeFocused();
  expect(await build.evaluate((e) => getComputedStyle(e).opacity)).toBe('0.55');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('build-phase')).toHaveAttribute('data-phase', 'current', {
    timeout: 30_000,
  });
  await expect(build).toBeFocused();
  expect(posts).toBe(1);
});
