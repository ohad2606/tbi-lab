/**
 * Phase 8 S3 (ops PRE-BUILD D18): the public bundle under the sample host headers
 * (deploy/static-public/headers), served by a test server on 127.0.0.1 (TEST_PORTS.csp). A real
 * session (start, run in the engine Worker, 3D view, details, reload) must raise ZERO
 * securitypolicyviolation events and no CSP console error, and make no request to any other origin.
 * The detector is proven by two negatives (an inline script and an eval are blocked and reported).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { extname, join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { TEST_PORTS, origin, portBaseSuffix } from '../../scripts/test-ports';
import { PUBLIC_CSP } from '../publicHtml.config';
import { projectFragment } from './links-helpers.js';

test.use({
  storageState: { cookies: [], origins: [] },
  serviceWorkers: 'block',
  baseURL: origin('csp'),
});

const DIST = join(process.cwd(), `app/.tmp/dist-anon${portBaseSuffix}`);
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.glb': 'model/gltf-binary',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
};

/** The sample's headers (the `/*` block of deploy/static-public/headers), as the host would send them. */
function sampleHeaders(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of readFileSync(
    join(process.cwd(), 'deploy/static-public/headers'),
    'utf8',
  ).split('\n')) {
    const m = /^\s{2}([A-Za-z-]+): (.+)$/.exec(line);
    if (m) out[m[1]!] = m[2]!;
  }
  return out;
}

let server: Server;
const served: string[] = [];
test.beforeAll(async () => {
  const headers = sampleHeaders();
  expect(headers['Content-Security-Policy']).toBe(PUBLIC_CSP);
  server = createServer((req, res) => {
    const path = decodeURIComponent((req.url ?? '/').split('?')[0]!);
    served.push(path);
    const file = join(DIST, path === '/' ? 'index.html' : path);
    if (!file.startsWith(DIST + '/') || !statSync(file, { throwIfNoEntry: false })?.isFile()) {
      res.writeHead(404, headers).end('not found');
      return;
    }
    res.writeHead(200, {
      ...headers,
      'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
    });
    res.end(readFileSync(file));
  });
  await new Promise<void>((ok) => server.listen(TEST_PORTS.csp, '127.0.0.1', ok));
  expect(readdirSync(DIST)).toContain('index.html');
});
test.afterAll(async () => {
  await new Promise<void>((done) => server.close(() => done()));
});

/** Violations of the page (event) plus CSP complaints in the console (also from workers). */
async function watch(page: Page) {
  const consoleCsp: string[] = [];
  page.on('console', (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text())) consoleCsp.push(m.text());
  });
  await page.addInitScript(() => {
    (window as unknown as { __csp: string[] }).__csp = [];
    document.addEventListener('securitypolicyviolation', (e) =>
      (window as unknown as { __csp: string[] }).__csp.push(
        `${e.violatedDirective} ${e.blockedURI}`,
      ),
    );
  });
  return async () => [
    ...(await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp)),
    ...consoleCsp,
  ];
}

test('shared links under the sample headers: decode, question, copy link: 0 violations', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const violations = await watch(page);
  await page.goto('/' + projectFragment('CSP link'));
  await page.getByTestId('link-confirm-open').click();
  await expect(page.getByTestId('canvas')).toBeVisible();
  await page.getByTestId('app-menu-button').click();
  await page.getByTestId('menu-copy-link').click();
  await expect(page.getByTestId('notice')).toHaveAttribute('data-key', 'link.copy.copied');
  expect(await violations()).toEqual([]);
});

test('a real session under the sample headers: 0 violations, no request to another origin', async ({
  page,
  context,
}) => {
  const urls: string[] = [];
  context.on('request', (r) => urls.push(r.url()));
  const violations = await watch(page);
  const resp = await page.goto('/');
  expect(resp?.headers()['content-security-policy']).toBe(PUBLIC_CSP);
  await page.getByTestId('first-run-start').click();
  await expect(page.getByTestId('canvas')).toBeVisible();
  await page.getByTestId('sim-run').click();
  await expect(page.getByTestId('sim-status')).toHaveAttribute('data-status', 'running');
  await page.getByTestId('project-name').fill('CSP check');
  await expect(page.getByTestId('save-state')).toHaveAttribute('data-state', 'saved');
  await page.reload();
  await page.getByTestId('open-example-led-current').click();
  await page.getByTestId('view-3d').click();
  await expect(page.getByTestId('view3d')).toHaveAttribute('data-status', 'ready', {
    timeout: 120_000,
  });
  await page.getByTestId('app-version').click();
  await expect(page.getByTestId('app-version-details')).toBeVisible();

  expect(await violations()).toEqual([]);
  const own = origin('csp');
  const foreign = urls.filter((u) => !u.startsWith(own + '/') && !/^(data|blob):/.test(u));
  expect(foreign).toEqual([]);
  expect(urls.length).toBeGreaterThan(5);
  expect(served.some((p) => /\/assets\/worker-[^/]+\.js$/.test(p))).toBe(true);
});

test('negative: an injected inline script and inline handler are blocked and reported', async ({
  page,
}) => {
  const violations = await watch(page);
  await page.goto('/');
  await expect(page.getByTestId('first-run-start')).toBeVisible();
  await page.evaluate(() => {
    const s = document.createElement('script');
    s.textContent = 'window.__ran = 1';
    document.head.append(s);
    const b = document.createElement('button');
    b.id = 'inj';
    b.setAttribute('onclick', 'window.__ran = 2');
    b.textContent = 'x';
    document.body.append(b);
  });
  await page.locator('#inj').dispatchEvent('click');
  expect(
    await page.evaluate(() => (window as unknown as { __ran?: number }).__ran),
  ).toBeUndefined();
  await expect.poll(async () => (await violations()).length).toBeGreaterThanOrEqual(2);
});

test('negative: a request to another origin is blocked by connect-src', async ({ page }) => {
  const violations = await watch(page);
  await page.goto('/');
  await page.evaluate(() => fetch('http://127.0.0.1:9/ping').catch(() => undefined));
  await expect.poll(async () => (await violations()).join(' ')).toContain('connect-src');
});
