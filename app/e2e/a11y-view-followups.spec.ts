/**
 * BETA-G3 follow-ups of the Circuit view (WCAG 2.2 2.4.7, 2.4.11, 4.1.3), English and Hebrew:
 * - a window resize seen during keyboard wiring is not applied later by a panel-only resize;
 * - a window resize during keyboard wiring brings the pin or target back into sight, and that
 *   automatic pan does not count as the user's own: the view still follows the window;
 * - Escape on the probe toggle leaves probe mode; turning it on again drops "off".
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { goToProjects, waitSaved } from './helpers.js';

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => {
    throw e;
  });
});

const canvas = (page: Page) => page.getByTestId('canvas');

/** The camera's corner and zoom, once two readings agree. */
async function camera(page: Page) {
  let last = '';
  await expect
    .poll(
      async () => {
        const now = await canvas(page).evaluate((svg: SVGSVGElement) =>
          [
            svg.viewBox.baseVal.x,
            svg.viewBox.baseVal.y,
            svg.clientWidth / svg.viewBox.baseVal.width,
          ]
            .map((n) => n.toFixed(3))
            .join(' '),
        );
        const same = now === last;
        last = now;
        return same;
      },
      { intervals: [150] },
    )
    .toBe(true);
  return last;
}

async function open(page: Page, lang: 'en' | 'he') {
  await page.goto('/');
  const library = page.getByTestId('example-list');
  await expect(library.or(canvas(page))).toBeVisible();
  if (!(await library.isVisible())) await goToProjects(page);
  await page.getByTestId('language-select').selectOption(lang);
  await page.getByTestId('open-example-voltage-divider').click();
  await expect(canvas(page)).toBeVisible();
  await waitSaved(page);
  await camera(page);
}

/** `target` is wholly inside the drawing and clear of the controls and the hint. */
async function expectClear(page: Page, target: Locator) {
  await expect
    .poll(async () => {
      const t = (await target.boundingBox())!;
      const view = (await canvas(page).boundingBox())!;
      const bad: string[] = [];
      if (
        t.x < view.x - 0.5 ||
        t.y < view.y - 0.5 ||
        t.x + t.width > view.x + view.width + 0.5 ||
        t.y + t.height > view.y + view.height + 0.5
      )
        bad.push('outside');
      for (const over of ['.canvas-wrap .canvas-controls', '[data-testid="canvas-hint"]']) {
        const o = (await page.locator(over).boundingBox())!;
        if (
          t.x < o.x + o.width - 0.5 &&
          o.x < t.x + t.width - 0.5 &&
          t.y < o.y + o.height - 0.5 &&
          o.y < t.y + t.height - 0.5
        )
          bad.push(over);
      }
      return bad;
    })
    .toEqual([]);
}

/** Takes room from the drawing, as a panel or a banner does. */
const wrapStyle = (page: Page, css: string) =>
  canvas(page).evaluate((svg, css) => {
    svg.parentElement!.style.cssText = css;
  }, css);

test('a window resize during keyboard wiring is not replayed by a later panel resize', async ({
  page,
}) => {
  await open(page, 'en');
  await page.locator('[data-hit="component"][data-id="R1"]').focus();
  await page.keyboard.press('w');
  await expect(page.locator('[data-hit="terminal"][data-component="R1"]:focus')).toHaveCount(1);
  const before = await camera(page);
  // Small enough a change that the pin stays in sight: nothing moves.
  const width = () => canvas(page).evaluate((svg) => svg.clientWidth);
  const wide = await width();
  await page.setViewportSize({ width: 1360, height: 860 });
  await expect.poll(width).toBeLessThan(wide);
  expect(await camera(page)).toBe(before);
  await page.keyboard.press('Escape');
  // The panel alone: the drawing must not move under the pointer.
  await wrapStyle(page, 'margin-bottom: 120px');
  expect(await camera(page)).toBe(before);
});

test('a window resize that leaves the canvas size alone is not replayed either', async ({
  page,
}) => {
  await open(page, 'en');
  await wrapStyle(page, 'flex: none; width: 600px; height: 400px');
  await camera(page);
  await page.setViewportSize({ width: 1300, height: 820 });
  const fitted = await camera(page);
  await wrapStyle(page, 'flex: none; width: 600px; height: 300px');
  await expect.poll(() => canvas(page).evaluate((svg) => svg.clientHeight)).toBeLessThan(350);
  expect(await camera(page)).toBe(fitted);
});

for (const lang of ['en', 'he'] as const) {
  test(`${lang}: resize during keyboard wiring reveals the pin and target; not a user pan`, async ({
    page,
  }) => {
    await open(page, lang);
    const full = await camera(page);
    // The part furthest to the right is the first to be lost when the window narrows.
    const id = await page
      .locator('[data-hit="component"]')
      .evaluateAll(
        (parts) =>
          parts
            .map((p) => ({ id: (p as SVGElement).dataset.id!, x: p.getBoundingClientRect().right }))
            .sort((a, b) => b.x - a.x)[0]!.id,
      );
    await page.locator(`[data-hit="component"][data-id="${id}"]`).focus();
    await page.keyboard.press('w');
    const pin = page.locator(`[data-hit="terminal"][data-component="${id}"]:focus`);
    await expect(pin).toHaveCount(1);
    await page.setViewportSize({ width: 700, height: 420 });
    await expectClear(page, pin.locator('.terminal-hit'));
    // Back, then choose a target and narrow again.
    await page.setViewportSize({ width: 1400, height: 860 });
    await camera(page);
    await page.keyboard.press('Enter');
    const target = page.locator('[data-kb-candidate="true"]');
    await expect(target).toHaveCount(1);
    await page.setViewportSize({ width: 701, height: 421 });
    await expectClear(page, target.first());
    // Neither reveal was the user's pan: after wiring, the view follows the window again.
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1400, height: 860 });
    await expect.poll(() => camera(page)).toBe(full);
  });

  test(`${lang}: Escape on the probe toggle leaves the mode; on again drops "off"`, async ({
    page,
  }) => {
    await open(page, lang);
    const probe = page.getByTestId('canvas-probe');
    const status = page.getByTestId('kbwire-status');
    await probe.focus();
    await page.keyboard.press('Enter');
    await expect(probe).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(probe).toHaveAttribute('aria-pressed', 'false');
    await expect(probe).toBeFocused();
    await expect(status).not.toHaveText('');
    await page.keyboard.press('Enter');
    await expect(probe).toHaveAttribute('aria-pressed', 'true');
    await expect(status).toHaveText('');
  });
}
