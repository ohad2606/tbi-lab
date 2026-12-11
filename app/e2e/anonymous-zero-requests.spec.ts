/**
 * Phase 8 S1 (ops PRE-BUILD D4): the anonymous (public) build makes ZERO requests to our servers.
 * The `anonymous` project of playwright.app.config.ts serves `build:public`'s bundle from a plain
 * static preview (no proxy to any backend). A fresh browser context records every request of the
 * page AND of its workers; each one must be same-origin and a file of the built bundle (or the app's
 * own URL, data: and blob:). Anything else, in particular /runtime, /build, /assist, /admin-api,
 * /oauth2 and /version.json, fails the test and is listed.
 *
 * The detector itself is proven by the two negative tests: a deliberate fetch from the page and one
 * from a Worker must each be reported (the same `violations` function the main test asserts on).
 */
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { origin, portBaseSuffix } from '../../scripts/test-ports';
import { goToProjects } from './helpers.js';
import { openLink, projectFragment } from './links-helpers.js';

// A fresh device: no stored flags, no cookies, no service worker (the welcome dialog shows).
test.use({ storageState: { cookies: [], origins: [] }, serviceWorkers: 'block' });

const DIST = join(process.cwd(), `app/.tmp/dist-anon${portBaseSuffix}`);
const ORIGIN = origin('anon');

function distPaths(dir: string, prefix = ''): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? distPaths(p, `${prefix}${name}/`) : [`/${prefix}${name}`];
  });
}

/** Requests that are not "a file of the bundle on our own origin". */
export function violations(urls: string[], files: Set<string>, origin: string): string[] {
  return urls.filter((raw) => {
    if (raw.startsWith('data:') || raw.startsWith('blob:')) return false;
    const u = new URL(raw);
    if (u.origin !== origin) return true;
    return !(u.pathname === '/' || files.has(u.pathname));
  });
}

/** Record every request of the context: the page's and its dedicated workers'. */
function record(context: BrowserContext): string[] {
  const urls: string[] = [];
  context.on('request', (r) => urls.push(r.url()));
  return urls;
}

const files = () => new Set(distPaths(DIST));
const sleep = (page: Page, ms: number) => page.waitForTimeout(ms);

test('the bundle has no source maps and no version.json', () => {
  const all = distPaths(DIST);
  expect(all.filter((p) => p.endsWith('.map') || p === '/version.json')).toEqual([]);
  expect(all).toContain('/index.html');
});

test('a fresh visit: edit, run (module Worker), examples, save, 3D, details: zero server requests', async ({
  page,
  context,
}) => {
  const urls = record(context);
  // The ESP32 board model (bundled glb, same origin) must load without gateFetch (loaded once, with the first 3D view).
  const glbStatus: number[] = [];
  page.on('response', (r) => {
    if (/esp32-devkitc-v4[^/]*\.glb$/.test(r.url())) glbStatus.push(r.status());
  });
  await page.clock.install();
  await page.goto('/');

  // Welcome (fresh device) -> the LED example opens and runs in the engine's module Worker.
  await page.getByTestId('first-run-start').click();
  await expect(page.getByTestId('canvas')).toBeVisible();
  await page.getByTestId('sim-run').click();
  await expect(page.getByTestId('sim-status')).toHaveAttribute('data-status', 'running');
  // An edit: rename the project; it is saved to this browser's storage.
  await page.getByTestId('project-name').fill('Anonymous check');
  await expect(page.getByTestId('save-state')).toHaveAttribute('data-state', 'saved');
  expect(urls.some((u) => /\/assets\/worker-[^/]+\.js$/.test(u))).toBe(true);

  // Background triggers of the update check in the signed-in build: focus, visibility, 2 intervals.
  await page.evaluate(() => {
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.clock.fastForward(11 * 60 * 1000);

  // Save and reload: the project is in this browser's storage; no sign-in banner, no update banner.
  await expect(page.getByTestId('save-state')).toHaveAttribute('data-state', 'saved');
  await page.reload();
  await expect(page.getByTestId('example-list')).toBeVisible();
  await expect(page.getByTestId('signin-expired')).toHaveCount(0);

  // Examples: a DC one in 3D, version details, then an ESP32 one (needs our server: refused, no request).
  await page.getByTestId('open-example-led-current').click();
  await page.getByTestId('view-3d').click();
  await expect(page.getByTestId('view3d')).toHaveAttribute('data-status', 'ready', {
    timeout: 120_000,
  });
  await page.getByTestId('app-version').click();
  await expect(page.getByTestId('app-version-details')).toBeVisible();

  await goToProjects(page);
  await page.getByTestId('open-example-esp32-distance-alarm').click();
  await expect(page.getByTestId('canvas')).toBeVisible();
  // Run is aria-disabled here (S2): Playwright only clicks enabled elements, so force the click; the
  // reason is announced (a status, no request).
  await page.getByTestId('sim-run').click({ force: true });
  await expect(page.getByTestId('anon-status')).toContainText('free version');
  await sleep(page, 500);
  await expect(page.getByTestId('sim-status')).not.toHaveAttribute('data-status', 'running');
  await page.clock.fastForward(11 * 60 * 1000);
  await sleep(page, 300);

  expect(glbStatus).toEqual([200]);
  const bad = violations(urls, files(), ORIGIN);
  expect(bad, `requests that are not files of the bundle:\n${bad.join('\n')}`).toEqual([]);
  // The detector saw real traffic (the bundle's own files), so an empty list is not "recorded nothing".
  expect(urls.length).toBeGreaterThan(5);
});

test('links (S4, R8): #example, an unknown id and a #p= round trip make zero server requests', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const urls = record(context);
  await openLink(page, '#example=led-current');
  await expect(page.getByTestId('canvas')).toBeVisible();
  await openLink(page, '#example=not-a-real-example');
  await expect(page.getByTestId('notice')).toHaveAttribute('data-key', 'link.unknown');
  await openLink(page, projectFragment('Zero requests'));
  await page.getByTestId('link-confirm-open').click();
  await expect(page.getByTestId('canvas')).toBeVisible();
  // Copy the link of the open project, then open it again (the whole round trip, still local).
  await page.getByTestId('app-menu-button').click();
  await page.getByTestId('menu-copy-link').click();
  await expect(page.getByTestId('notice')).toHaveAttribute('data-key', 'link.copy.copied');
  const url = await page.evaluate(() => navigator.clipboard.readText());
  await page.goto('about:blank');
  await page.goto(url);
  await expect(page.getByTestId('link-confirm')).toBeVisible();
  await page.getByTestId('link-confirm-cancel').click();
  await sleep(page, 300);
  const bad = violations(urls, files(), ORIGIN);
  expect(bad, `requests that are not files of the bundle:\n${bad.join('\n')}`).toEqual([]);
  expect(urls.length).toBeGreaterThan(5);
});

test('negative: a deliberate fetch from the page is reported', async ({ page, context }) => {
  const urls = record(context);
  await page.goto('/');
  await expect(page.getByTestId('first-run-start')).toBeVisible();
  await page.evaluate(() => fetch('/runtime/health').catch(() => undefined));
  await expect.poll(() => violations(urls, files(), ORIGIN)).toContain(`${ORIGIN}/runtime/health`);
});

test('negative: a deliberate fetch from a Worker is reported', async ({ page, context }) => {
  const urls = record(context);
  await page.goto('/');
  await expect(page.getByTestId('first-run-start')).toBeVisible();
  await page.evaluate(() => {
    const src = `fetch(${JSON.stringify(location.origin + '/build/v1/lookup')}).catch(() => {})`;
    new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  });
  await expect.poll(() => violations(urls, files(), ORIGIN)).toContain(`${ORIGIN}/build/v1/lookup`);
});

test('negative: a request to another origin is reported (or stopped by the page CSP)', async ({
  page,
  context,
}) => {
  // The page's own CSP (connect-src 'self', S3) now stops the call before it is sent: either the
  // request is recorded or the browser reports the violation; silence would be the failure.
  const urls = record(context);
  await page.addInitScript(() => {
    (window as unknown as { __v: string[] }).__v = [];
    document.addEventListener('securitypolicyviolation', (e) =>
      (window as unknown as { __v: string[] }).__v.push(e.blockedURI),
    );
  });
  await page.goto('/');
  await page.evaluate(() =>
    fetch('http://127.0.0.1:9/ping', { mode: 'no-cors' }).catch(() => undefined),
  );
  await expect
    .poll(async () => [
      ...violations(urls, files(), ORIGIN),
      ...(await page.evaluate(() => (window as unknown as { __v: string[] }).__v)),
    ])
    .toContain('http://127.0.0.1:9/ping');
});
