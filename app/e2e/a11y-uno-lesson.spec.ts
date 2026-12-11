/**
 * THE MILESTONE DEMO (PLAN-UNO stream D, Phase 7 S4 parts 1 and 2; docs/lessons/uno-milestone-demo.md):
 * "a student runs blink + button + potentiometer + servo on the Uno, keyboard only, in Hebrew, on a weak
 * PC". Dev server (VITE_UNO_DEV=1), the LESSON RUN, Hebrew (the demo) and English, keyboard
 * only (parts come from the palette with Enter; the connect form's selects are set by the test, the
 * equivalent of typing in a native select, and its button is pressed with Enter), main thread throttled 4x (CDP Emulation.setCPUThrottlingRate; the Worker is NOT slowed, KNOWLEDGE).
 * ONE canvas circuit is built from the palette and the connect form: LED + 220 ohm on D13, push button
 * D2-GND, potentiometer on A0 (ends on GND and a 5 V lab supply, which also holds A3 as the fixture reads it), servo SG90 on D9 (5 V, GND). The four
 * fixtures (blink, button/hello, analog_serial, servo_sweep) are then chosen and run in turn on that same
 * circuit. Checked: each program does what it should; every status is spoken ONCE; the fault region is one
 * persistent role=alert that never speaks during a good run; the button press and release are each said once
 * (not per pad edge); Stop reaches "stopped" within 1 s; the run makes no request to a server of ours.
 * S4 part 2: the potentiometer ON THE CANVAS is operated with the keyboard during the analog run (End, Home,
 * arrows on its Inspector slider): the reading the Uno prints and the slider's spoken value change.
 * Command: npx playwright test -c playwright.app.config.ts --project=uno-dev a11y-uno-lesson
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';
import { createProject, waitForStoredProject } from './helpers.js';

const axeSource = readFileSync(
  createRequire(import.meta.url).resolve('axe-core/axe.min.js'),
  'utf8',
);

const T = {
  en: {
    run: 'Running',
    stop: 'Stopped',
    pressed: /^Button .*SW1.* pressed\.\s*$/,
    released: /^Button .*SW1.* released\.\s*$/,
    changed: /^Program changed to /,
  },
  he: {
    run: 'פועל',
    stop: 'נעצר',
    pressed: /^הכפתור .*SW1.* נלחץ\.\s*$/,
    released: /^הכפתור .*SW1.* שוחרר\.\s*$/,
    changed: /^התוכנית הוחלפה ל/,
  },
} as const;

const PARTS = [
  'board.arduino_uno_r3',
  'component.resistor',
  'component.led',
  'component.push_button',
  'component.potentiometer',
  'component.servo_sg90',
];

for (const lang of ['he', 'en'] as const) {
  test(`lesson run: four fixtures on one canvas circuit, 4x throttle, keyboard only (${lang})`, async ({
    page,
  }) => {
    test.setTimeout(420_000);
    const say = T[lang];
    const requests: string[] = [];
    page.on('request', (r) => requests.push(r.url()));
    await page.addInitScript((l) => localStorage.setItem('tbi-lab.locale', l), lang);
    await createProject(page, `uno-lesson-${lang}`);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

    for (const type of PARTS) {
      await page.getByTestId(`palette-${type}`).focus();
      await page.keyboard.press('Enter');
      await expect(page.locator(`[data-hit="component"][data-type="${type}"]`)).toHaveCount(1);
    }
    const idOf = async (type: string) =>
      (await page.locator(`[data-hit="component"][data-type="${type}"]`).getAttribute('data-id'))!;
    const id = {
      uno: await idOf('board.arduino_uno_r3'),
      res: await idOf('component.resistor'),
      led: await idOf('component.led'),
      sw: await idOf('component.push_button'),
      pot: await idOf('component.potentiometer'),
      servo: await idOf('component.servo_sg90'),
      psu: await idOf('instrument.lab_psu'), // a new project already holds PSU1
    };
    expect(id.sw).toBe('SW1');

    await page.getByTestId('connections-toggle').click();
    const connect = async (a: [string, string], b: [string, string]) => {
      await page.getByTestId('connect-a-part').selectOption(a[0]);
      await page.getByTestId('connect-a-pin').selectOption(a[1]);
      await page.getByTestId('connect-b-part').selectOption(b[0]);
      await page.getByTestId('connect-b-pin').selectOption(b[1]);
      await page.getByTestId('connect-submit').focus();
      await page.keyboard.press('Enter');
    };
    const u = id.uno;
    await connect([u, 'd13'], [id.res, 'a']);
    await connect([id.res, 'b'], [id.led, 'anode']);
    await connect([id.led, 'cathode'], [u, 'gnd']);
    await connect([u, 'd2'], [id.sw, 'a']);
    await connect([id.sw, 'b'], [u, 'gnd']);
    await connect([id.psu, 'negative'], [u, 'gnd']);
    await connect([id.psu, 'positive'], [id.pot, 'b']);
    await connect([id.pot, 'a'], [u, 'gnd']);
    await connect([id.pot, 'wiper'], [u, 'a0']);
    // analog_serial also reads A3: with nothing on it the run stops (honest), so it sits on the 5 V rail.
    await connect([id.psu, 'positive'], [u, 'a3']);
    await connect([id.psu, 'positive'], [id.servo, 'vcc']);
    await connect([id.servo, 'gnd'], [u, 'gnd']);
    await connect([id.servo, 'signal'], [u, 'd9']);
    await waitForStoredProject(
      page,
      (d) =>
        ['d13', 'd2', 'a0', 'd9'].every((p) =>
          d.connections.some((c) => c.component === u && c.terminal === p),
        ) &&
        d.connections.some((c) => c.component === id.servo && c.terminal === 'signal') &&
        d.connections.some((c) => c.component === id.pot && c.terminal === 'wiper') &&
        d.connections.length >= 19,
      'four-part circuit wired',
    );

    // Everything the live regions say, with the time: polite status region and the fault alert.
    await page.evaluate(() => {
      const w = window as any;
      w.__said = [];
      w.__alerts = [];
      const read = () => {
        const polite = document.querySelector('[data-testid=uno-announce]')?.textContent?.trim();
        if (polite) w.__said.push(polite);
        const alert = document.querySelector('[data-testid=uno-fault]')?.textContent?.trim();
        if (alert) w.__alerts.push(alert);
      };
      new MutationObserver(read).observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    });
    await page.getByTestId('canvas-fit').click();

    await page.getByTestId('uno-dev-open').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('uno-dev-heading')).toBeFocused();
    await expect(page.getByTestId('uno-fault')).toHaveAttribute('role', 'alert');
    await expect(page.getByTestId('uno-fault')).toHaveCount(1);
    // The pot and servo are on the canvas: the bench's own slider is not offered.
    await page.getByTestId('uno-program-analog_serial').focus();
    await page.keyboard.press('Space');
    await expect(page.getByTestId('uno-pot-box')).toHaveCount(0);
    // One live-region message is pending at a time (useAnnounce): let each be said before the next change.
    await expect(page.getByTestId('uno-announce')).toHaveText(say.changed);
    await page.getByTestId('uno-program-blink').focus();
    await page.keyboard.press('Space');
    await expect(page.getByTestId('uno-announce')).toHaveText(say.changed);

    const run = async () => {
      await page.getByTestId('uno-run').focus();
      await page.keyboard.press('Enter');
      const status = page.getByTestId('uno-status');
      await expect(status).toHaveAttribute('data-status', /running|failed/, { timeout: 30_000 });
      // A fault is named in the failure message (the alert text), not just "failed".
      expect(await page.getByTestId('uno-fault').innerText(), 'no fault while running').toBe('');
      await expect(status).toHaveText(say.run);
    };
    const stop = async () => {
      await page.getByTestId('uno-stop').focus();
      const t0 = Date.now();
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('uno-status')).toHaveText(say.stop, { timeout: 1000 });
      const ms = Date.now() - t0;
      expect(ms, 'Stop within 1 s').toBeLessThan(1000);
      // The live region is filled one frame after the status text (useAnnounce): wait until it said it.
      await expect(page.getByTestId('uno-announce')).toHaveText(say.stop);
      return ms;
    };
    const choose = async (program: string) => {
      await page.getByTestId(`uno-program-${program}`).focus();
      await page.keyboard.press('Space');
      await expect(page.getByTestId(`uno-program-${program}`)).toBeChecked();
      await expect(page.getByTestId('uno-announce')).toHaveText(say.changed);
    };
    const stops: number[] = [];

    // 1. blink
    await run();
    await expect(page.locator('[data-type="component.led"] .led-glow')).toHaveCount(1, {
      timeout: 15_000,
    });
    await expect(page.locator('[data-type="component.led"] .led-glow')).toHaveCount(0, {
      timeout: 15_000,
    });
    stops.push(await stop());

    // 2. button (hello): held Space on the canvas button, once pressed and once released
    await choose('hello');
    await run();
    await expect(page.getByTestId('uno-serial')).toContainText('ready', { timeout: 20_000 });
    const button = page.locator(`[data-hit="component"][data-id="${id.sw}"]`);
    await button.focus();
    await page.keyboard.down('Space');
    await expect(page.getByTestId('uno-serial')).toContainText('pressed', { timeout: 20_000 });
    await expect(page.getByTestId('uno-announce')).toHaveText(say.pressed);
    await page.keyboard.up('Space');
    await expect(page.getByTestId('uno-serial')).toContainText('released', { timeout: 20_000 });
    await expect(page.getByTestId('uno-announce')).toHaveText(say.released);
    stops.push(await stop());

    // 3. analog_serial: the potentiometer on A0 (50 %) reads about half scale
    await choose('analog_serial');
    await run();
    await expect(page.getByTestId('uno-serial-log')).toContainText(/\b5[01]\d \d+ \d+/, {
      timeout: 30_000,
    });

    // 3b. P7 live pot: the potentiometer ON THE CANVAS, keyboard only, WHILE the analog program runs.
    // Selecting it (Enter on the focused part) opens its Inspector; the position slider takes End / Home /
    // arrows and speaks its value (aria-valuetext). UnoSimHost.control sends it to the running board, so
    // the printed A0 follows with no Stop / Run in between.
    const lastA0 = async () =>
      page.getByTestId('uno-serial-log').evaluate((el) => {
        const all = [...(el as HTMLElement).innerText.matchAll(/^(\d+) \d+ \d+\s*$/gm)];
        return all.length ? Number(all[all.length - 1]![1]) : -1;
      });
    await page.locator(`[data-hit="component"][data-id="${id.pot}"]`).focus();
    await page.keyboard.press('Enter');
    const slider = page.getByTestId(`param-${id.pot}-position-slider`);
    await slider.focus();
    // The slider's description says where the live reading is (the Serial log, reached with Tab).
    const describedBy = (await slider.getAttribute('aria-describedby'))!;
    await expect(page.locator(`#${describedBy}`)).toContainText(
      lang === 'en' ? /Serial/ : /הצג הטורי/,
    );
    await expect(page.locator(`#${describedBy}`)).toContainText(/Tab/);
    const spoken = [await slider.getAttribute('aria-valuetext')];
    await page.keyboard.press('End');
    await expect(slider).not.toHaveAttribute('aria-valuetext', spoken[0] ?? '');
    spoken.push(await slider.getAttribute('aria-valuetext'));
    await expect(slider).toBeFocused();
    await expect.poll(lastA0, { timeout: 30_000 }).toBeGreaterThanOrEqual(1020);
    await page.keyboard.press('Home');
    await expect(slider).not.toHaveAttribute('aria-valuetext', spoken[1] ?? '');
    await expect.poll(lastA0, { timeout: 30_000 }).toBeLessThanOrEqual(3);
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
    expect(await slider.getAttribute('aria-valuetext')).not.toBe(spoken[0]); // 3 steps from Home
    await expect(slider).toBeFocused();
    await page.keyboard.press('Home');
    await expect.poll(lastA0, { timeout: 30_000 }).toBeLessThanOrEqual(3);
    stops.push(await stop());

    // 4. servo_sweep: the servo on D9 turns
    await choose('servo_sweep');
    await run();
    await expect(page.getByTestId('uno-servo-text')).not.toHaveText(/^\s*$/);
    await expect
      .poll(async () => page.getByTestId('uno-servo-horn').getAttribute('data-deg'), {
        timeout: 30_000,
      })
      .toMatch(/^-?\d+(\.\d+)?$/);
    stops.push(await stop());

    // Spoken once each: four Running, four Stopped (the pot moves live: no restart), five program changes: exactly one per event.
    const said: string[] = await page.evaluate(() => (window as any).__said);
    const dedup = said.filter((s, i, a) => s !== a[i - 1]);
    const count = (re: RegExp | string) =>
      // Messages that land in one frame are joined ("Starting. Running", useAnnounce): count a status
      // inside a joined message as one event too.
      dedup
        .flatMap((s) => (typeof re === 'string' ? s.split(/(?<=[^.]) ?\. /) : [s]))
        .filter((s) => (typeof re === 'string' ? s.trim() === re : re.test(s))).length;
    expect(count(say.run), `Running said: ${dedup.join(' | ')}`).toBe(4);
    expect(count(say.stop), `Stopped said: ${dedup.join(' | ')}`).toBe(4);
    expect(count(say.pressed)).toBe(1);
    expect(count(say.released)).toBe(1);
    expect(count(say.changed)).toBe(5); // analog + blink (the slider check) and the three in the flow
    // No fault in a good lesson: the alert region never spoke, and it is still the one container.
    expect(await page.evaluate(() => (window as any).__alerts)).toEqual([]);
    await expect(page.getByTestId('uno-fault')).toHaveCount(1);
    // axe on the lesson view (the bench panel) after the four runs.
    await page.evaluate(axeSource);
    const found = await page.evaluate(async () => {
      const r = await (window as any).axe.run(document.querySelector('[data-testid=uno-dev]'), {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
      });
      return r.violations.flatMap((v: any) =>
        v.nodes.map((n: any) => `${v.id}: ${n.target.join(' ')}`),
      );
    });
    expect(found).toEqual([]);
    console.log(`stop-ms ${lang}: ${stops.join(',')}`);
    expect(
      requests.filter((u) => !u.startsWith('http://127.0.0.1')),
      'no foreign request',
    ).toEqual([]);
  });
}
