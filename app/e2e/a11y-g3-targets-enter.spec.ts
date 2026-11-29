/**
 * BETA-G3. WCAG 2.5.8: pins and junctions take the pointer over up to 24 CSS px, only into free
 * space (dense pins at a small zoom stay smaller: logged, not claimed). WCAG 4.1.2: Enter acts on
 * a focused part. The 3D view's part button: mouse press-and-hold, and a stopped state that
 * looks stopped.
 */
import { expect, test, type Page } from '@playwright/test';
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

async function run(page: Page) {
  await page.getByTestId('sim-run').click();
  await expect(page.getByTestId('sim-status')).toHaveAttribute('data-status', 'running');
}

/** Every pin and junction circle in screen px, and what its growth would take from others. */
const measure = (page: Page) =>
  page.getByTestId('canvas').evaluate((el) => {
    const svg = el as SVGSVGElement;
    const scale = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
    const targets = [...svg.querySelectorAll('.terminal-hit, .junction-hit')].map((c) => ({
      c: c as SVGCircleElement,
      x: Number(c.getAttribute('cx')),
      y: Number(c.getAttribute('cy')),
      r: Number(c.getAttribute('r')),
      base: c.classList.contains('junction-hit') ? 8 : 9,
    }));
    const px = targets.map((t) => 2 * t.r * scale);
    let grownOverlaps = 0;
    let smaller = 0;
    let spacingFail = 0;
    targets.forEach((a, i) => {
      if (a.r < a.base) smaller++;
      let fails = false;
      targets.forEach((b, j) => {
        if (i === j) return;
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if ((a.r > a.base || b.r > b.base) && a.r + b.r > d + 0.01) grownOverlaps++;
        // 2.5.8 spacing exception: a 24 px circle on an undersized target meets no other.
        const other = px[j]! < 23.95 ? 24 : 12 + px[j]! / 2;
        if (px[i]! < 23.95 && d * scale < other - 0.05) fails = true;
      });
      if (fails) spacingFail++;
    });
    // A grown circle never covers the middle line of a switch lever or of a wire not on it.
    let covered = 0;
    for (const a of targets.filter((t) => t.r > t.base)) {
      for (const line of svg.querySelectorAll<SVGPolylineElement>('.wire-hit')) {
        const p = [...line.points];
        const ends = [p[0]!, p[p.length - 1]!];
        if (ends.some((e) => Math.hypot(e.x - a.x, e.y - a.y) < 0.5)) continue;
        const length = line.getTotalLength();
        for (let s = 0; s <= length; s += 1) {
          const q = line.getPointAtLength(s);
          if (Math.hypot(q.x - a.x, q.y - a.y) < a.r + 5.9) {
            covered++;
            break;
          }
        }
      }
    }
    // Own wires: a grown circle takes at most a third of the end segment it sits on, and most
    // of that segment still answers to something other than that pin.
    const swallowed: string[] = [];
    const matrix = svg.getScreenCTM()!;
    for (const line of svg.querySelectorAll<SVGPolylineElement>('.wire-hit')) {
      const p = [...line.points].filter(
        (q, k, all) => !k || Math.hypot(q.x - all[k - 1]!.x, q.y - all[k - 1]!.y) > 0.01,
      );
      for (const [end, next] of [
        [p[0]!, p[1]],
        [p[p.length - 1]!, p[p.length - 2]],
      ]) {
        if (!next) continue;
        const length = Math.hypot(next.x - end!.x, next.y - end!.y);
        for (const t of targets) {
          if (t.r <= t.base || Math.hypot(end!.x - t.x, end!.y - t.y) >= 0.5) continue;
          let taken = 0;
          for (let n = 1; n <= 19; n++) {
            const u = n / 20;
            const at = new DOMPoint(
              end!.x + (next.x - end!.x) * u,
              end!.y + (next.y - end!.y) * u,
            ).matrixTransform(matrix);
            if (document.elementFromPoint(at.x, at.y) === t.c) taken++;
          }
          if (t.r > length / 3 + 0.01 || taken > 9)
            swallowed.push(`${line.parentElement!.dataset.id} r=${t.r} seg=${length} ${taken}/19`);
        }
      }
    }
    return {
      swallowed,
      scale: Number(scale.toFixed(3)),
      count: targets.length,
      minPx: Number(Math.min(...px).toFixed(1)),
      under24: px.filter((d) => d < 23.95).length,
      spacingFail,
      smaller,
      grownOverlaps,
      covered,
    };
  });

const SPARSE = ['led-current', 'voltage-divider', 'night-light'];
const DENSE = ['esp32-blink', 'esp32-bench', 'esp32-logic-quad-and', 'esp32-distance-alarm'];

for (const size of [
  { width: 1280, height: 800 },
  { width: 1024, height: 768 },
]) {
  test(`pin and junction targets at the default fit, ${size.width}x${size.height}`, async ({
    page,
  }) => {
    test.setTimeout(150_000);
    await page.setViewportSize(size);
    for (const id of [...SPARSE, ...DENSE]) {
      await open(page, id);
      // The radii follow the camera, so wait for the opening fit.
      await page.waitForTimeout(1200);
      const m = await measure(page);
      console.log(`${size.width}x${size.height} ${id} ${JSON.stringify(m)}`);
      expect(m, id).toMatchObject({ smaller: 0, grownOverlaps: 0, covered: 0, swallowed: [] });
      if (SPARSE.includes(id)) expect(m.spacingFail, id).toBe(0);
      // Residual (reported, not claimed): short wires and small parts hold some targets under
      // 24 px even here, covered by the spacing exception on the sparse examples only.
      // Both end W3 in a 20-unit segment, which keeps that one pin under 24 px.
      if (size.width === 1280 && (id === 'led-current' || id === 'voltage-divider'))
        expect(m.under24, id).toBeLessThanOrEqual(1);
    }
  });
}

test('a pin takes a press 11 px from its centre, which starts a wire', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await open(page, 'led-current');
  await page.waitForTimeout(1200);
  // The supply's pins have free space around them.
  const pins = page.locator('[data-hit="terminal"][data-component="PSU1"] .terminal-hit');
  const hits = await pins.evaluateAll((all) =>
    all.map((c) => {
      const r = c.getBoundingClientRect();
      const at = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      // 11 px out, in each direction: this pin, or (never) another pin.
      return [
        [11, 0],
        [-11, 0],
        [0, 11],
        [0, -11],
      ].map(([dx, dy]) => document.elementFromPoint(at.x + dx!, at.y + dy!) === c);
    }),
  );
  expect(hits.length).toBeGreaterThan(0);
  for (const h of hits) expect(h).toEqual([true, true, true, true]);
  const box = (await pins.first().boundingBox())!;
  await page.mouse.click(box.x + box.width / 2 + 11, box.y + box.height / 2);
  await expect(page.getByTestId('canvas')).toHaveClass(/mode-wiring/);
});

for (const lang of ['en', 'he'] as const) {
  test(`${lang}: Enter selects a focused part and says so`, async ({ page }) => {
    await open(page, 'led-current', lang);
    const part = page.locator('[data-hit="component"]').first();
    const id = (await part.getAttribute('data-id'))!;
    await part.focus();
    await page.keyboard.press('Escape');
    await expect(part).toHaveAttribute('data-selected', 'false');
    await page.keyboard.press('Enter');
    await expect(part).toHaveAttribute('data-selected', 'true');
    await expect(part).toBeFocused();
    const said = page.getByRole('status').filter({ hasText: id });
    await expect(said).toContainText(lang === 'en' ? 'Properties panel' : 'המאפיינים');
  });
}

test('Enter operates a switch, as Space does', async ({ page }) => {
  await open(page, 'rgb-mixer');
  const sw = component(page, 'SW3');
  await sw.focus();
  const before = await sw.getAttribute('data-closed');
  await page.keyboard.press('Enter');
  await expect(sw).not.toHaveAttribute('data-closed', before!);
  await page.keyboard.press('Enter');
  await expect(sw).toHaveAttribute('data-closed', before!);
});

test('Enter holds a push button while running; stopped it only selects', async ({ page }) => {
  await open(page, 'push-button');
  const button = component(page, 'SW1');
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(button).toHaveAttribute('data-pressed', 'false');
  await expect(button).toHaveAttribute('data-selected', 'true');
  await run(page);
  await button.focus();
  await page.keyboard.down('Enter');
  await expect(button).toHaveAttribute('data-pressed', 'true');
  await page.keyboard.up('Enter');
  await expect(button).toHaveAttribute('data-pressed', 'false');
  await page.keyboard.down('Enter');
  await expect(button).toHaveAttribute('data-pressed', 'true');
  await page.keyboard.press('Tab');
  await expect(button).toHaveAttribute('data-pressed', 'false');
  await page.keyboard.up('Enter');
});

test('3D part button: a stopped one looks stopped; a mouse press holds until release', async ({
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
  await expect(control).toBeFocused();
  await expect(control).toHaveAttribute('aria-disabled', 'true');
  await expect(control).toHaveCSS('border-top-style', 'dashed');
  await expect(control).toHaveCSS('cursor', 'default');
  await expect(control).toHaveCSS('color', 'rgb(75, 85, 99)');
  await run(page);
  await page.getByTestId('view3d-host').focus();
  await page.keyboard.press('Tab');
  await expect(control).toBeFocused();
  await expect(control).toHaveCSS('border-top-style', 'solid');
  await expect(control).toHaveCSS('cursor', 'pointer');
  const box = (await control.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(view).toHaveAttribute('data-controls', /SW1:pressed/);
  // Released outside the button.
  await page.mouse.move(box.x - 80, box.y - 80);
  await page.mouse.up();
  await expect(view).not.toHaveAttribute('data-controls', /SW1:pressed/);
});
