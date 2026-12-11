/**
 * PLAN-UNO Phase 7 S2 part 2 (dev server, VITE_UNO_DEV=1), keyboard only, EN and HE: the student's Uno
 * circuit on the canvas runs and shows its result. Uno + resistor + LED (D13 to GND) + push button
 * (D2 to GND) are placed from the palette and wired with the connect form; the bench runs `blink`:
 * the canvas LED lights and goes out at least twice; `hello` (button_serial): holding Space on the
 * focused button lights the LED, releasing puts it out; Stop freezes the canvas within 1 s; axe finds
 * nothing while running. The run makes no request to a server of ours.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';
import { createProject, waitForStoredProject } from './helpers.js';

const axeSource = readFileSync(
  createRequire(import.meta.url).resolve('axe-core/axe.min.js'),
  'utf8',
);
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function scan(page: Page) {
  await page.evaluate(axeSource);
  return page.evaluate(async (tags) => {
    const r = await (window as any).axe.run(document, { runOnly: { type: 'tag', values: tags } });
    return (
      r.violations
        // Known and accepted (a11y-axe-full.spec.ts EXCEPTIONS, D1): while a run is going, the live
        // current drawn under a part is a result, not its label, and is not added to its name.
        .filter((v: any) => v.id !== 'label-content-name-mismatch')
        .flatMap((v: any) =>
          v.nodes.map(
            (n: any) =>
              `${v.id} (${v.impact}): ${n.target.join(' ')} ${n.any.map((a: any) => a.message).join('|')}`,
          ),
        )
    );
  }, TAGS);
}

const T = {
  en: { run: 'Running', stop: 'Stopped' },
  he: { run: 'פועל', stop: 'נעצר' },
} as const;

/** Lit/dark states of the canvas LED seen over `ms`, polled in the page. */
async function sampleLed(page: Page, ms: number): Promise<string[]> {
  return page.evaluate(
    (n) =>
      new Promise<string[]>((resolve) => {
        const seen: string[] = [];
        const t0 = performance.now();
        const id = setInterval(() => {
          const lit = document.querySelector('[data-type="component.led"] .led-glow') ? '1' : '0';
          if (seen[seen.length - 1] !== lit) seen.push(lit);
          if (performance.now() - t0 > n) {
            clearInterval(id);
            resolve(seen);
          }
        }, 20);
      }),
    ms,
  );
}
const lit = (page: Page) => page.locator('[data-type="component.led"] .led-glow');

for (const lang of ['en', 'he'] as const) {
  test(`the Uno circuit on the canvas runs: blink, button, Stop, axe (${lang})`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const say = T[lang];
    const requests: string[] = [];
    page.on('request', (r) => requests.push(r.url()));
    await page.addInitScript((l) => localStorage.setItem('tbi-lab.locale', l), lang);
    await createProject(page, `uno-run-${lang}`);

    // Palette by keyboard: the Uno, a resistor, an LED, a push button.
    for (const type of [
      'board.arduino_uno_r3',
      'component.resistor',
      'component.led',
      'component.push_button',
    ]) {
      await page.getByTestId(`palette-${type}`).focus();
      await page.keyboard.press('Enter');
      // One part at a time: the next Enter must not land while this one is still being placed.
      const placed = page.locator(`[data-hit="component"][data-type="${type}"]`);
      await expect(placed).toHaveCount(1);
      // ...and focus has arrived on it (the app moves it one frame after placing).
      await expect(placed).toBeFocused();
    }
    // UNO-REL: placing from the palette never connects a part by itself (placeSpot.ts); before,
    // the button's lead could land on the LED cathode, tying D2 to GND. Nothing touches yet.
    await waitForStoredProject(
      page,
      (d) => d.components.length >= 4 && d.connections.length === 0,
      'parts placed, nothing connected',
    );
    const idOf = async (type: string) =>
      (await page.locator(`[data-hit="component"][data-type="${type}"]`).getAttribute('data-id'))!;
    const uno = await idOf('board.arduino_uno_r3');
    const sw = await idOf('component.push_button');
    const led = await idOf('component.led');
    const res = await idOf('component.resistor');

    // Wire with the connect form (native selects: the non-drag path).
    await page.getByTestId('connections-toggle').click();
    const connect = async (a: [string, string], b: [string, string]) => {
      await page.getByTestId('connect-a-part').selectOption(a[0]);
      await page.getByTestId('connect-a-pin').selectOption(a[1]);
      await page.getByTestId('connect-b-part').selectOption(b[0]);
      await page.getByTestId('connect-b-pin').selectOption(b[1]);
      await page.getByTestId('connect-submit').click();
    };
    await connect([uno, 'd13'], [res, 'a']);
    await connect([res, 'b'], [led, 'anode']);
    await connect([led, 'cathode'], [uno, 'gnd']);
    await connect([uno, 'd2'], [sw, 'a']);
    await connect([sw, 'b'], [uno, 'gnd']);
    // Exactly the circuit of the lesson: D2 shares its net only with the button (no short to GND).
    const netOf = (
      d: { connections: { component: string; terminal: string; net: string }[] },
      part: string,
      pin: string,
    ) => d.connections.find((c) => c.component === part && c.terminal === pin)?.net;
    const wired = await waitForStoredProject(
      page,
      (d) => netOf(d, sw, 'b') !== undefined && netOf(d, sw, 'b') === netOf(d, uno, 'gnd'),
      'Uno wired',
    );
    expect(
      wired.connections
        .filter((c) => c.net === netOf(wired, uno, 'd2'))
        .map((c) => `${c.component}.${c.terminal}`)
        .sort(),
    ).toEqual([`${sw}.a`, `${uno}.d2`].sort());

    // Open the bench by keyboard, run blink.
    await page.getByTestId('uno-dev-open').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('uno-dev-heading')).toBeFocused();
    await page.getByTestId('uno-run').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('uno-status')).toHaveText(say.run, { timeout: 15_000 });
    const seen = await sampleLed(page, 4500);
    expect(seen.filter((v) => v === '1').length, `blink: ${seen}`).toBeGreaterThanOrEqual(2);
    expect(seen.length, `blink: ${seen}`).toBeGreaterThanOrEqual(4);
    // Fit the view: a part panned above the canvas still counts as a neighbour in axe's target-size check.
    await page.getByTestId('canvas-fit').click();
    expect(await scan(page), 'axe while running').toEqual([]);

    // Stop: the canvas freezes (dark: nothing is solved) within 1 s.
    await page.getByTestId('uno-stop').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('uno-status')).toHaveText(say.stop);
    await expect(lit(page)).toHaveCount(0, { timeout: 1000 });

    // button_serial: hold Space on the focused button part.
    await page.getByTestId('uno-program-hello').focus();
    await page.keyboard.press('Space');
    await page.getByTestId('uno-run').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('uno-status')).toHaveText(say.run, { timeout: 15_000 });
    await expect(lit(page)).toHaveCount(0); // button released: LED off
    // The sketch read D2 high at start: nothing pressed before the key goes down.
    await expect(page.getByTestId('uno-serial')).toContainText('ready', { timeout: 5000 });
    await expect(page.getByTestId('uno-serial')).not.toContainText('pressed');
    const button = page.locator(`[data-hit="component"][data-id="${sw}"]`);
    await button.focus();
    await page.keyboard.down('Space');
    await expect(lit(page)).toHaveCount(1, { timeout: 5000 });
    await expect(button).toHaveAttribute('data-pressed', 'true');
    await expect(page.getByTestId('uno-serial')).toContainText('pressed', { timeout: 5000 });
    await page.keyboard.up('Space');
    await expect(button).toHaveAttribute('data-pressed', 'false');
    await expect(lit(page)).toHaveCount(0, { timeout: 5000 });
    await expect(page.getByTestId('uno-serial')).toContainText('released', { timeout: 5000 });

    await page.getByTestId('uno-stop').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('uno-status')).toHaveText(say.stop);
    expect(await scan(page), 'axe after stop').toEqual([]);
    expect(
      requests.filter((u) => !u.startsWith('http://127.0.0.1')),
      'no foreign request',
    ).toEqual([]);
  });
}

for (const lang of ['en', 'he'] as const) {
  test(`an LED without a resistor stops the run with a text naming D13 (${lang})`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.addInitScript((l) => localStorage.setItem('tbi-lab.locale', l), lang);
    await createProject(page, 'uno-run-noresistor');
    for (const type of ['board.arduino_uno_r3', 'component.led']) {
      await page.getByTestId(`palette-${type}`).focus();
      await page.keyboard.press('Enter');
    }
    const idOf = async (type: string) =>
      (await page.locator(`[data-hit="component"][data-type="${type}"]`).getAttribute('data-id'))!;
    const uno = await idOf('board.arduino_uno_r3');
    const led = await idOf('component.led');
    await page.getByTestId('connections-toggle').click();
    const connect = async (a: [string, string], b: [string, string]) => {
      await page.getByTestId('connect-a-part').selectOption(a[0]);
      await page.getByTestId('connect-a-pin').selectOption(a[1]);
      await page.getByTestId('connect-b-part').selectOption(b[0]);
      await page.getByTestId('connect-b-pin').selectOption(b[1]);
      await page.getByTestId('connect-submit').click();
    };
    await connect([uno, 'd13'], [led, 'anode']);
    await connect([led, 'cathode'], [uno, 'gnd']);
    await waitForStoredProject(
      page,
      (d) => d.connections.filter((c) => c.component === uno).length >= 2,
      'wired',
    );
    await page.getByTestId('uno-dev-open').focus();
    await page.keyboard.press('Enter');
    await page.getByTestId('uno-run').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('uno-status')).toHaveAttribute('data-status', 'failed', {
      timeout: 15_000,
    });
    const status = page.getByTestId('uno-fault');
    await expect(status).toContainText('D13');
    await expect(status).toContainText('40 mA');
    await expect(status).toContainText(lang === 'he' ? 'נגד' : 'resistor');
  });
}

test('placing from the palette does not steal focus the student has already moved on', async ({
  page,
}) => {
  await createProject(page, 'quick-palette');
  // The part's focus move runs on the next frame; the student has already moved to the next item.
  const active = await page.evaluate(
    () =>
      new Promise<string | null>((resolve) => {
        const pick = (type: string) =>
          document.querySelector<HTMLButtonElement>(`[data-testid="palette-${type}"]`)!;
        pick('component.resistor').focus();
        pick('component.resistor').click(); // detail 0, like Enter
        pick('component.led').focus();
        requestAnimationFrame(() =>
          requestAnimationFrame(() =>
            resolve(document.activeElement?.getAttribute('data-testid') ?? null),
          ),
        );
      }),
  );
  expect(active).toBe('palette-component.led');
  await expect(page.locator('[data-hit="component"][data-type="component.resistor"]')).toHaveCount(
    1,
  );
});
