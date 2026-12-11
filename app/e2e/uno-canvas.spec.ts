/**
 * PLAN-UNO Phase 7 S2 part 1 (dev server, VITE_UNO_DEV=1): the Arduino Uno R3 is a part on the canvas.
 * Placed from the palette by keyboard; its pins are exposed by name (EN and HE); an LED + resistor
 * wired to D13 and GND are in the project document; axe finds nothing on the canvas; a 3D view
 * of the project opens without an error.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';
import { createProject, terminal, waitForStoredProject } from './helpers.js';

const axeSource = readFileSync(
  createRequire(import.meta.url).resolve('axe-core/axe.min.js'),
  'utf8',
);
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const I = '[\u2066\u2069]*'; // the LTR isolates around technical tokens
const T = {
  en: {
    d13: new RegExp(
      `^${I}U1${I}, Digital pin 13 \\(${I}D13${I}\\), PWM: no, also drives the on-board LED L\\. Not connected\\.$`,
    ),
    a4: /Analog input A4, also I2C data \(SDA\)\. Not connected\.$/,
  },
  he: {
    d13: new RegExp(
      `^${I}U1${I}, פין דיגיטלי 13 \\(${I}D13${I}\\), PWM: לא, מדליק גם את נורית ה-LED L שעל הלוח\\. לא מחובר\\.$`,
    ),
    a4: /כניסה אנלוגית A4, גם נתוני I2C \(SDA\)\. לא מחובר\.$/,
  },
} as const;

async function scan(page: Page) {
  await page.evaluate(axeSource);
  return page.evaluate(async (tags) => {
    const r = await (window as any).axe.run(document, { runOnly: { type: 'tag', values: tags } });
    return r.violations.flatMap((v: any) =>
      v.nodes.map((n: any) => `${v.id} (${v.impact}): ${n.target.join(' ')}`),
    );
  }, TAGS);
}

for (const lang of ['en', 'he'] as const) {
  test(`Uno on the canvas (${lang}): place by keyboard, named pins, wire D13 and GND, axe`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const t = T[lang];
    await page.addInitScript((l) => localStorage.setItem('tbi-lab.locale', l), lang);
    await createProject(page, `uno-canvas-${lang}`);

    // Keyboard placement: focus the palette entry, Enter (detail 0 places at the view centre).
    const item = page.getByTestId('palette-board.arduino_uno_r3');
    await expect(item).toBeVisible();
    await item.focus();
    await page.keyboard.press('Enter');
    const uno = page.locator('[data-hit="component"][data-type="board.arduino_uno_r3"]');
    await expect(uno).toHaveCount(1);
    const id = (await uno.getAttribute('data-id'))!;
    await expect(uno).toHaveAttribute('aria-describedby', `uno-limits-${id}`);

    // Pin mode (W): every connectable pin is a named button; the names come from the spec.
    await uno.focus();
    await page.keyboard.press('w');
    const pins = page.locator(`[data-hit="terminal"][data-component="${id}"][role="button"]`);
    await expect(pins).toHaveCount(21);
    const label = (term: string) => terminal(page, id, term).getAttribute('aria-label');
    expect(await label('d13')).toMatch(t.d13);
    expect(await label('a4')).toMatch(t.a4);
    await page.keyboard.press('Escape');

    // Silkscreen is drawn: every pad name is on the board (not colour only).
    const drawn = await page.getByTestId('uno-pins').locator('text').allTextContents();
    for (const n of ['~11', 'A0', 'A5', 'GND', 'AREF', 'IOREF', 'RESET', '5V', '3V3', 'VIN'])
      expect(drawn, n).toContain(n);
    await expect(page.locator('[data-pad="ioref"]')).toHaveAttribute('data-simulated', 'false');

    // Fit the view first. Placing the wide Uno pans the view to show it, which can leave another part
    // (the starting ground) straddling the canvas edge by a few px that depend on timing. Its focusable
    // box then reaches into the inspector and axe (which does not clip to the canvas) counts it as
    // covering the move buttons: target-size on move-right (CI run 48815408151, 7 of 15 runs locally).
    await page.getByTestId('canvas-fit').click();
    const edge = await page.evaluate(() => {
      const f = document.querySelector('svg[data-testid="canvas"]')!.getBoundingClientRect();
      return Array.from(document.querySelectorAll('[data-hit="component"]'))
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return r.left < f.left || r.right > f.right || r.top < f.top || r.bottom > f.bottom;
        })
        .map((e) => e.getAttribute('data-id'));
    });
    expect(edge, 'no part straddles the canvas edge').toEqual([]);
    const mv = await page.getByTestId('move-right').boundingBox();
    expect(mv!.width).toBeGreaterThanOrEqual(24);
    expect(mv!.height).toBeGreaterThanOrEqual(24);

    // axe on the page with the Uno on the canvas.
    expect(await scan(page), 'axe').toEqual([]);

    // Forced colors: the drawing follows the system palette (header bars and pad outlines).
    await page.emulateMedia({ forcedColors: 'active' });
    const fills = await page.evaluate(() => {
      const css = (sel: string, prop: 'fill' | 'stroke') =>
        getComputedStyle(document.querySelector(sel)!)[prop];
      return {
        bar: css('.uno-bar', 'fill'),
        pad: css('.uno-pad:not(.uno-pad-unavailable)', 'stroke'),
        off: css('.uno-pad-unavailable', 'stroke'),
      };
    });
    await page.screenshot({ path: '/tmp/uno-forced.png' });
    await page.emulateMedia({ forcedColors: 'none' });
    expect(fills.bar).not.toBe('rgb(29, 35, 43)');
    expect(fills.off).not.toBe('rgb(195, 201, 210)');

    // Resistor + LED from the palette by keyboard, then wired with the connect form (native selects,
    // the non-drag path) to D13 and GND.
    for (const type of ['component.resistor', 'component.led']) {
      await page.getByTestId(`palette-${type}`).focus();
      await page.keyboard.press('Enter');
    }
    await page.getByTestId('connections-toggle').click();
    const connect = async (a: [string, string], b: [string, string]) => {
      await page.getByTestId('connect-a-part').selectOption(a[0]);
      await page.getByTestId('connect-a-pin').selectOption(a[1]);
      await page.getByTestId('connect-b-part').selectOption(b[0]);
      await page.getByTestId('connect-b-pin').selectOption(b[1]);
      await page.getByTestId('connect-submit').click();
    };
    await connect([id, 'd13'], ['R1', 'a']);
    await connect(['R1', 'b'], ['D1', 'anode']);
    await connect(['D1', 'cathode'], [id, 'gnd']);
    const doc = await waitForStoredProject(
      page,
      (d) => d.connections.some((c) => c.component === id && c.terminal === 'gnd'),
      'GND wired',
    );
    const d13Net = doc.connections.find((c) => c.component === id && c.terminal === 'd13')!.net;
    expect(
      doc.connections.some((c) => c.component === 'R1' && c.terminal === 'a' && c.net === d13Net),
    ).toBe(true);

    // The 3D view of this project opens (a simple board stands in for the artwork).
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.getByTestId('view-3d').click();
    await expect(page.getByTestId('view3d')).toHaveAttribute('data-status', 'ready', {
      timeout: 120_000,
    });
    expect(errors).toEqual([]);
  });
}
