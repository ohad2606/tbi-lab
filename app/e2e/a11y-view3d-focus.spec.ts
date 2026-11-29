/**
 * WCAG 2.4.7: the 3D view's control for the selected part (view3d-control) is visually hidden
 * until it has keyboard focus; then it is a visible button with the focus ring that covers
 * neither the view controls nor the message box. EN and HE; tall, 1024x600 and short views.
 */
import { expect, test, type Page } from '@playwright/test';
import { goToProjects } from './helpers.js';

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => {
    throw e;
  });
  await page.addInitScript(() => localStorage.setItem('tbi-lab.3d.inspect', '1'));
});

/** Opens the example in 3D, selects the part (stopped: a click selects) and runs. */
async function selectIn3d(page: Page, lang: 'en' | 'he', example: string, part: string) {
  await page.goto('/');
  const library = page.getByTestId('example-list');
  await expect(library.or(page.getByTestId('canvas'))).toBeVisible();
  if (!(await library.isVisible())) await goToProjects(page);
  await page.getByTestId('language-select').selectOption(lang);
  await page.getByTestId(`open-example-${example}`).click();
  await page.getByTestId('view-3d').click();
  const view = page.getByTestId('view3d');
  await expect(view).toHaveAttribute('data-status', 'ready', { timeout: 120_000 });
  await page.getByTestId('view3d-view-top').click();
  const at = await actuatorAt(page, part);
  await page.mouse.click(at.x, at.y);
  await expect(view).toHaveAttribute('data-selected', `C:${part}`);
  await page.getByTestId('sim-run').click();
  await expect(page.getByTestId('sim-status')).toHaveAttribute('data-status', 'running');
  return view;
}
const actuatorAt = (page: Page, id: string) =>
  page.evaluate((part) => {
    const host = document.querySelector('[data-testid="view3d-host"]') as unknown as {
      tbiViewer: { screenOf(p: [number, number, number]): { x: number; y: number } };
      tbiActuators: { id: string; box: Record<string, number> }[];
    };
    const b = host.tbiActuators.find((a) => a.id === part)!.box;
    return host.tbiViewer.screenOf([(b.x0! + b.x1!) / 2, b.top!, (b.z0! + b.z1!) / 2]);
  }, id);

/**
 * The canvas box and the actuator's screen position once the 3D view has finished reacting to a
 * resize: the CSS box changes before the camera does, so read until two frames-apart reads agree.
 */
async function settled(page: Page, part: string) {
  const read = async () => [
    await page.locator('.view3d-canvas').boundingBox(),
    await actuatorAt(page, part),
  ];
  let last = await read();
  await expect
    .poll(async () => {
      await page.evaluate(
        () =>
          new Promise<void>((done) => {
            let frames = 10;
            const tick = () => (--frames ? requestAnimationFrame(tick) : done());
            requestAnimationFrame(tick);
          }),
      );
      const previous = JSON.stringify(last);
      last = await read();
      return JSON.stringify(last) === previous;
    })
    .toBe(true);
  return last;
}

/** What the focused control looks like, and what it overlaps. */
const measure = (page: Page) =>
  page.getByTestId('view3d-control').evaluate((el) => {
    const r = el.getBoundingClientRect();
    const view = el.parentElement!.getBoundingClientRect();
    const style = getComputedStyle(el);
    const ring = 5; // 2 px offset + 3 px outline
    const covered = [
      ...el.parentElement!.querySelectorAll(
        '.view3d-controls button, .view3d-presets button, .view3d-mode, .view-note',
      ),
    ]
      .filter((o) => {
        const b = o.getBoundingClientRect();
        return (
          b.width > 0 &&
          r.left - ring < b.right &&
          r.right + ring > b.left &&
          r.top - ring < b.bottom &&
          r.bottom + ring > b.top
        );
      })
      .map((o) => o.getAttribute('aria-label') ?? o.className);
    return {
      width: r.width,
      height: r.height,
      inside:
        r.left - ring >= Math.max(0, view.left) &&
        r.top - ring >= Math.max(0, view.top) &&
        r.right + ring <= Math.min(innerWidth, view.right) &&
        r.bottom + ring <= Math.min(innerHeight, view.bottom),
      onTop: el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)),
      clipped: el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1,
      outline: `${style.outlineStyle} ${style.outlineWidth}`,
      covered,
    };
  });

for (const lang of ['en', 'he'] as const) {
  test(`${lang}: Tab shows the 3D part control, clear of the view controls and the note`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const view = await selectIn3d(page, lang, 'rgb-mixer', 'SW3');
    const control = page.getByTestId('view3d-control');
    await expect(control).toHaveCSS('clip-path', 'inset(50%)');
    const name = await control.getAttribute('aria-label');

    for (const size of [
      { width: 1400, height: 860 },
      { width: 1024, height: 600 },
      { width: 1024, height: 460 },
      { width: 1024, height: 370 },
    ]) {
      await page.setViewportSize(size);
      await page.getByTestId('view3d-host').focus();
      const before = await settled(page, 'SW3');
      await page.keyboard.press('Tab');
      await expect(control).toBeFocused();
      const label = `${size.width}x${size.height}`;
      if (size.height === 370) await expect(page.locator('.view3d-wrap')).toHaveClass(/view-short/);
      await expect
        .poll(() => measure(page), { message: label })
        .toMatchObject({
          inside: true,
          onTop: true,
          clipped: false,
          outline: 'solid 3px',
          covered: [],
        });
      const m = await measure(page);
      expect(m.width, label).toBeGreaterThan(60);
      expect(m.height, label).toBeGreaterThanOrEqual(24);
      expect(await settled(page, 'SW3'), label).toEqual(before);
      await expect(control).toHaveRole('switch');
      await expect(control).toHaveAttribute('aria-label', name!);
      await page.screenshot({ path: test.info().outputPath(`${label}.png`) });
      await page.keyboard.press('Shift+Tab');
      await expect(control).toHaveCSS('clip-path', 'inset(50%)');
    }

    // Space, Enter and a mouse press on the visible button each toggle once.
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space');
    await expect(view).toHaveAttribute('data-controls', /SW3:closed/);
    await page.keyboard.press('Enter');
    await expect(view).toHaveAttribute('data-controls', /SW3:open/);
    await control.click();
    await expect(view).toHaveAttribute('data-controls', /SW3:closed/);
    await expect(control).toBeFocused();
    expect((await control.boundingBox())!.width).toBeGreaterThan(60);
  });
}

test('push button: held by key while focused, released on blur; a mouse press never sticks', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const view = await selectIn3d(page, 'en', 'push-button', 'SW1');
  const control = page.getByTestId('view3d-control');
  await page.getByTestId('view3d-host').focus();
  await page.keyboard.press('Tab');
  await expect(control).toBeFocused();
  await expect.poll(() => measure(page)).toMatchObject({ inside: true, covered: [] });
  await page.keyboard.down('Space');
  await expect(view).toHaveAttribute('data-controls', /SW1:pressed/);
  await page.keyboard.press('Shift+Tab');
  await expect(view).not.toHaveAttribute('data-controls', /SW1:pressed/);
  await page.keyboard.up('Space');
  await page.keyboard.press('Tab');
  await control.click();
  await expect(control).toBeFocused();
  await expect(view).not.toHaveAttribute('data-controls', /SW1:pressed/);
});
