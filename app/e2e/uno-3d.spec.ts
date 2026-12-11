/**
 * PLAN-UNO Phase 7 D5 (dev server, VITE_UNO_DEV=1): the Uno R3 board in the 3D view. Placed from the
 * palette by keyboard, wired to a resistor with the connect form, then drawn in 3D (full tier in EN,
 * reduced tier in HE): the board's navy mask is on screen, its meshes are counted, the L LED lights
 * through the live hook, the wire's end stands on the right header, and the 3D view's chrome has no
 * axe finding. Screenshots go to UNO3D_SHOTS when set (evidence only).
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';
import { createProject } from './helpers.js';

const axeSource = readFileSync(
  createRequire(import.meta.url).resolve('axe-core/axe.min.js'),
  'utf8',
);
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function scan(page: Page, include: string) {
  await page.evaluate(axeSource);
  return page.evaluate(
    async ({ tags, include }) => {
      const r = await (window as any).axe.run(
        { include: [[include]] },
        { runOnly: { type: 'tag', values: tags } },
      );
      return r.violations.flatMap((v: any) =>
        v.nodes.map((n: any) => `${v.id} (${v.impact}): ${n.target.join(' ')}`),
      );
    },
    { tags: TAGS, include },
  );
}

type Viewer = {
  screenOf(p: [number, number, number]): { x: number; y: number };
  setLive(l: Record<string, number>): void;
  stats(): { triangles: number; quality: string; materials: number };
};
const viewer = <T>(page: Page, fn: (v: Viewer) => T) =>
  page.evaluate(
    `(${fn.toString()})(document.querySelector('[data-testid="view3d-host"]').tbiViewer)`,
  ) as Promise<T>;

/** Share of the pixels of a screenshot region that look like the navy mask (blue clearly above red and green). */
async function navyShare(
  page: Page,
  clip: { x: number; y: number; width: number; height: number },
) {
  const png = (await page.screenshot({ clip })).toString('base64');
  return page.evaluate(async (b64) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const c = new OffscreenCanvas(img.width, img.height);
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, img.width, img.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4)
      if (d[i + 2]! > d[i]! + 22 && d[i + 2]! > d[i + 1]! + 8) n++;
    return n / (d.length / 4);
  }, png);
}

const NAME = {
  en: { group: /^3D view of [\u2066-\u2069]*uno-3d-en[\u2066-\u2069]*$/ },
  he: { group: /^תצוגת תלת־ממד של [\u2066-\u2069]*uno-3d-he[\u2066-\u2069]*$/ },
} as const;

const DESC = {
  en: /^Parts shown: .*[\u2066-\u2069]*U1[\u2066-\u2069]* Uno \(ATmega328P\)/,
  he: /^רכיבים בתצוגה: .*[\u2066-\u2069]*U1[\u2066-\u2069]* Uno \(ATmega328P\)/,
} as const;

for (const [lang, quality] of [
  ['en', 'full'],
  ['he', 'reduced'],
] as const) {
  test(`Uno board in 3D (${lang}, ${quality} tier): renders, wire on D13, L LED lights, axe`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    page.on('pageerror', (e) => {
      throw e;
    });
    await page.addInitScript(
      ([l, q]) => {
        localStorage.setItem('tbi-lab.locale', l!);
        localStorage.setItem('tbi-lab.3d.quality', q!);
        localStorage.setItem('tbi-lab.3d.inspect', '1');
      },
      [lang, quality],
    );
    await createProject(page, `uno-3d-${lang}`);

    // The board by keyboard, and a resistor on D13 (connect form: the non-drag path).
    for (const type of ['board.arduino_uno_r3', 'component.resistor']) {
      await page.getByTestId(`palette-${type}`).focus();
      await page.keyboard.press('Enter');
    }
    await page.getByTestId('connections-toggle').click();
    await page.getByTestId('connect-a-part').selectOption('U1');
    await page.getByTestId('connect-a-pin').selectOption('d13');
    await page.getByTestId('connect-b-part').selectOption('R1');
    await page.getByTestId('connect-b-pin').selectOption('a');
    await page.getByTestId('connect-submit').click();

    await page.getByTestId('view-3d').click();
    const view = page.getByTestId('view3d');
    await expect(view).toHaveAttribute('data-status', 'ready', { timeout: 120_000 });
    await expect(view).toHaveAttribute('data-quality', quality);
    await expect(view).toHaveAttribute('data-components', /(^| )U1 R1$/);
    await expect(view).toHaveAttribute('data-wires', '1');
    await expect(view.getByRole('group', { name: NAME[lang].group })).toBeVisible();
    // The text alternative names the board (description of the group; the name keeps the project name).
    await expect(view.getByRole('group', { name: NAME[lang].group })).toHaveAccessibleDescription(
      DESC[lang],
    );
    await expect
      .poll(async () => Number(await view.getAttribute('data-triangles')), { timeout: 60_000 })
      .toBeGreaterThan(1500);
    // No route problem is reported for the wire on the header.
    await expect(page.getByTestId('view3d-route-limit')).toHaveCount(0);

    // The board is drawn: navy mask covers a good part of the view in the top view.
    await page.getByTestId('view3d-view-top').click();
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
    );
    const box = (await page.getByTestId('view3d-host').boundingBox())!;
    const share = await navyShare(page, {
      x: box.x + box.width * 0.25,
      y: box.y + box.height * 0.25,
      width: box.width * 0.5,
      height: box.height * 0.5,
    });
    expect(share, 'navy mask share').toBeGreaterThan(0.12);

    // The L LED lights through the existing live hook (level 0..1 per component id).
    const dark = await page.screenshot();
    await viewer(page, (v) => v.setLive({ U1: 1 }));
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
    );
    const lit = await page.screenshot();
    expect(Buffer.compare(dark, lit)).not.toBe(0);
    await viewer(page, (v) => v.setLive({}));

    if (process.env.UNO3D_SHOTS)
      await page.screenshot({ path: `${process.env.UNO3D_SHOTS}/uno-3d-${lang}-${quality}.png` });

    // Axe on the 3D view's chrome (controls, presets, diagnostics).
    expect(await scan(page, '[data-testid="view3d"]'), 'axe on the 3D view').toEqual([]);

    // Leaving and coming back keeps the board.
    await page.getByTestId('view-circuit').click();
    await page.getByTestId('view-3d').click();
    await expect(view).toHaveAttribute('data-status', 'ready', { timeout: 60_000 });
    await expect(view).toHaveAttribute('data-components', /(^| )U1 R1$/);
  });
}
