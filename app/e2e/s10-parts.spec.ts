/**
 * Sprint 10 parts (PM-6 revision) in the real app: the RGB LED mixes what the circuit drives, the
 * photoresistor follows its simulated light (a live environment control), and the relay's coil
 * moves its contacts between two separate load circuits. Every view shows the same truth.
 */
import { expect, test, type Page } from '@playwright/test';
import { component, goToProjects, storedProjects, waitSaved } from './helpers.js';

test.beforeEach(({ page }) => {
  page.on('pageerror', (e) => {
    throw e;
  });
});

async function openExample(page: Page, id: string) {
  await page.goto('/');
  const library = page.getByTestId('example-list');
  await expect(library.or(page.getByTestId('canvas'))).toBeVisible();
  if (!(await library.isVisible())) await goToProjects(page);
  await page.getByTestId(`open-example-${id}`).click();
  await expect(page.getByTestId('canvas')).toBeVisible();
}
const run = async (page: Page) => {
  await page.getByTestId('sim-run').click();
  await expect(page.getByTestId('sim-status')).toHaveAttribute('data-status', 'running');
};
const channels = (page: Page) =>
  component(page, 'D1')
    .locator('.rgb-glow')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-channel')));

test('RGB LED: the channels the switches enable glow, in every view; a switch flip remixes live', async ({
  page,
}) => {
  await openExample(page, 'rgb-mixer');
  await run(page);
  expect(await channels(page)).toEqual(['red', 'green']);
  await component(page, 'D1').locator('.component-hit').click();
  await expect(page.getByTestId('result-current-red')).toHaveText(/17\.\d+ mA/);
  await expect(page.getByTestId('result-current-blue')).toHaveText('0 A');
  // Flip SW3 while running: a live control, persisted, and the blue channel joins.
  await page.getByTestId('actuator-SW3').click();
  await expect.poll(() => channels(page)).toEqual(['red', 'green', 'blue']);
  await component(page, 'D1').locator('.component-hit').click();
  await expect(page.getByTestId('result-current-blue')).toHaveText(/1\d\.\d+ mA/);
  // Schematic: a labelled block with its common-cathode glyph and part number.
  await page.getByTestId('view-schematic').click();
  await expect(page.locator('[data-part="D1"] [data-glyph="rgb_led.cc"]')).toBeVisible();
  await expect(page.locator('[data-part="D1"]')).toContainText('WP154A4SUREQBFZGC');
  // 3D: the lamp glows in the mix of the solved currents (all three on: near white).
  await page.getByTestId('view-3d').click();
  const view = page.getByTestId('view3d');
  await expect(view).toHaveAttribute('data-status', 'ready', { timeout: 60_000 });
  await expect(view).toHaveAttribute('data-lit', 'D1');
  await expect(view).toHaveAttribute('data-glow', /^D1:#[0-9a-f]{6}$/);
  await page.getByTestId('sim-stop').click();
  await expect(view).toHaveAttribute('data-lit', '');
});

test('photoresistor: the simulated light is a live environment control; the divider follows it (EN/HE)', async ({
  page,
}) => {
  await openExample(page, 'light-sensor');
  await waitSaved(page);
  await run(page);
  const reading = page.getByTestId('probe-reading-R1.a');
  await expect(reading).toContainText('3.728 V');
  await component(page, 'LDR1').locator('.component-hit').click();
  await expect(page.getByTestId('environment-LDR1')).toBeVisible();
  const field = page.getByTestId('param-LDR1-illuminance');
  await expect(field).toBeEnabled(); // live while running
  await field.fill('100');
  await field.press('Enter');
  // 9 V x 10k / (10k + 14.14k x 10^-0.6 = 3.552k) = 6.641 V
  await expect(reading).toContainText('6.641 V');
  await expect(page.getByTestId('result-state-resistance')).toHaveText(/3\.55\d kΩ/);
  // Persisted in the project, as a language-neutral SI value.
  await expect
    .poll(async () => {
      const docs = await storedProjects(page);
      docs.sort((a, b) => b.revision.updatedAt.localeCompare(a.revision.updatedAt));
      return docs[0]!.components.find((c) => c.id === 'LDR1')!.params.illuminance;
    })
    .toEqual({ value: 100, unit: 'lux' });
  // Beyond the characterised 1-100 lx the result says it is extrapolated.
  await field.fill('500');
  await field.press('Enter');
  await expect(page.getByTestId('result-outside-model')).toBeVisible();
  await page.getByTestId('language-select').selectOption('he');
  await expect(page.getByTestId('environment-LDR1')).toContainText('סביבה מדומה');
  await page.getByTestId('language-select').selectOption('en');
});

test('relay: holding the button energizes the coil, NO lights the LED and NC silences the buzzer', async ({
  page,
}) => {
  await openExample(page, 'relay-load');
  await run(page);
  const k = component(page, 'K1');
  const bz = component(page, 'BZ1');
  await expect(k).toHaveAttribute('data-energized', 'false');
  await expect(bz).toHaveAttribute('data-sounding', 'true');
  await expect(page.getByTestId('probe-reading-D1')).toContainText('0 A');
  // Sound is optional presentation: off until the user turns it on; it follows the solved state.
  const sound = page.getByTestId('sound-toggle');
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await expect(sound).toHaveAttribute('data-audible', 'BZ1');
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  const act = page.getByTestId('actuator-SW1');
  const b = (await act.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await expect(k).toHaveAttribute('data-energized', 'true');
  await expect(bz).toHaveAttribute('data-sounding', 'false');
  await expect(page.getByTestId('probe-reading-D1')).toContainText('13.72 mA');
  await expect(sound).toHaveAttribute('data-audible', '');
  await page.mouse.up();
  await expect(k).toHaveAttribute('data-energized', 'false');
  await expect(bz).toHaveAttribute('data-sounding', 'true');
  await sound.click(); // mute
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  // Schematic: the relay block shows its coil and change-over contact glyph and every wired pin.
  await page.getByTestId('view-schematic').click();
  await expect(page.locator('[data-part="K1"] [data-glyph="relay.spdt"]')).toBeVisible();
  for (const pin of ['coil1', 'coil2', 'com', 'no', 'nc'])
    await expect(page.locator(`[data-part="K1"] [data-pin="${pin}"]`)).toBeVisible();
});

test('PIR alarm: clicking the sensor dome puts motion in front of it; the transistor drives the buzzer', async ({
  page,
}) => {
  await openExample(page, 'pir-alarm');
  await waitSaved(page);
  await run(page);
  const u = component(page, 'U1');
  await expect(u).toHaveAttribute('data-output', 'low');
  await expect(component(page, 'BZ1')).toHaveAttribute('data-sounding', 'false');
  await page.getByTestId('actuator-U1').click();
  await expect(u).toHaveAttribute('data-motion', 'true');
  await expect(u).toHaveAttribute('data-output', 'high');
  await expect(component(page, 'BZ1')).toHaveAttribute('data-sounding', 'true');
  await expect(page.getByTestId('probe-reading-U1.out')).toContainText(/2\.0\d+ V/);
  // The motion is the sensor's simulated environment: persisted, shown in its own section.
  // (Select the module at its edge: its centre is the dome, which toggles the motion.)
  await component(page, 'U1')
    .locator('.component-hit')
    .click({ position: { x: 4, y: 4 } });
  await expect(page.getByTestId('param-U1-motion')).toBeChecked();
  await expect
    .poll(async () => {
      const docs = await storedProjects(page);
      docs.sort((a, b) => b.revision.updatedAt.localeCompare(a.revision.updatedAt));
      return docs[0]!.components.find((c) => c.id === 'U1')!.params.motion;
    })
    .toBe(true);
  await page.getByTestId('param-U1-motion').uncheck();
  await expect(u).toHaveAttribute('data-output', 'low');
});

test('LED matrix: a dot lights only where a driven column meets a grounded row (2D and 3D)', async ({
  page,
}) => {
  await openExample(page, 'led-matrix');
  await run(page);
  const dots = () =>
    component(page, 'DS1')
      .locator('.matrix-glow')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-dot')));
  await expect.poll(dots).toEqual(['2.2', '2.7']);
  await page.getByTestId('actuator-SW2').click();
  await expect.poll(dots).toEqual(['2.2', '2.7', '7.2', '7.7']);
  await component(page, 'DS1')
    .locator('.component-hit')
    .click({ position: { x: 4, y: 4 } });
  await expect(page.getByTestId('result-state-lit')).toHaveText('4');
  await page.getByTestId('view-3d').click();
  const view = page.getByTestId('view3d');
  await expect(view).toHaveAttribute('data-status', 'ready', { timeout: 60_000 });
  await expect(view).toHaveAttribute('data-lit', 'DS1');
});

test('capacitor (time-stepped): the LED fades in as C charges; Stop/Run restarts discharged at t = 0', async ({
  page,
}) => {
  await openExample(page, 'rc-fade');
  await run(page);
  const time = page.getByTestId('sim-time');
  await expect(time).toBeVisible();
  /** The LED probe reading in milliamps (the text is e.g. "I(D1) = 4.12 mA"). */
  const ledMa = async () => {
    const text = (await page.getByTestId('probe-reading-D1').textContent()) ?? '';
    const m = /([\d.]+)\s*(m|µ|n)?A/.exec(text);
    if (!m) return NaN;
    const toMa = { m: 1, µ: 1e-3, n: 1e-6 } as Record<string, number>;
    return Number(m[1]) * (m[2] ? toMa[m[2]]! : 1e3);
  };
  const t0 = Number(await time.getAttribute('data-time'));
  expect(t0).toBeLessThan(0.5);
  // Simulated time advances with real time; the LED current rises as the capacitor charges.
  await expect
    .poll(async () => Number(await time.getAttribute('data-time')), { timeout: 15_000 })
    .toBeGreaterThan(1.5);
  await expect.poll(ledMa, { timeout: 10_000 }).toBeGreaterThan(4);
  // Open the switch: the capacitor discharges through the LED.
  await page.getByTestId('actuator-SW1').click();
  await expect.poll(ledMa, { timeout: 15_000 }).toBeLessThan(0.5);
  // Stop discards the state; a new Run starts from t = 0, discharged.
  await page.getByTestId('sim-stop').click();
  await expect(time).toHaveCount(0);
  await page.getByTestId('actuator-SW1').click(); // close it again
  await run(page);
  expect(Number(await page.getByTestId('sim-time').getAttribute('data-time'))).toBeLessThan(0.5);
  await page.getByTestId('sim-stop').click();
});

test('ESP32 projects: parts the runtime cannot simulate are disabled in the palette, with a reason (EN/HE)', async ({
  page,
}) => {
  await openExample(page, 'esp32-blink');
  // Sprint 11 (R1): enabled parts are offered with the board; parts not yet enabled stay disabled.
  for (const t of [
    'component.rgb_led',
    'component.buzzer',
    'sensor.pir_hc_sr501',
    'component.bjt_npn',
    'component.relay',
  ])
    await expect(page.getByTestId(`palette-${t}`)).toBeEnabled();
  const matrix = page.getByTestId('palette-display.led_matrix_8x8');
  await expect(matrix).toBeDisabled();
  await expect(matrix).toHaveAttribute('data-unavailable', 'part_needs_runtime');
  await expect(page.getByTestId('palette-note-text-part_needs_runtime')).toHaveText(
    'Requires runtime support not available for ESP32 yet.',
  );
  await expect(page.getByTestId('palette-component.capacitor')).toBeDisabled();
  // Sprint 11: the capacitor says why (time-dependent behaviour), in EN and HE.
  await expect(page.getByTestId('palette-component.capacitor')).toHaveAttribute(
    'data-unavailable',
    'part_time_dependent',
  );
  await expect(page.getByTestId('palette-note-text-part_time_dependent')).toHaveText(
    'Time-dependent parts are simulated only in circuits without an ESP32.',
  );
  // The original parts stay available.
  await expect(page.getByTestId('palette-component.led')).toBeEnabled();
  await page.getByTestId('language-select').selectOption('he');
  await expect(page.getByTestId('palette-note-text-part_needs_runtime')).toHaveText(
    'דורש תמיכה של סביבת הריצה שעדיין אינה זמינה ל־ESP32.',
  );
  await expect(page.getByTestId('palette-note-text-part_time_dependent')).toHaveText(
    'רכיבים תלויי־זמן מדומים רק במעגלים ללא ESP32.',
  );
  await page.getByTestId('language-select').selectOption('en');
  // A local circuit holding such a part does not offer the board.
  await openExample(page, 'led-matrix');
  await expect(page.getByTestId('palette-display.led_matrix_8x8')).toBeEnabled();
  await expect(page.getByTestId('palette-board.esp32_devkitc_wroom32')).toBeDisabled();
  await expect(page.getByTestId('palette-board.esp32_devkitc_wroom32')).toHaveAttribute(
    'data-unavailable',
    'board_needs_runtime',
  );
  await expect(page.getByTestId('palette-note-board_needs_runtime')).toBeVisible();
  await expect(page.getByTestId('palette-note-part_needs_runtime')).toHaveCount(0);
});

test('example documents load lazily, are prefetched when idle, and then open offline', async ({
  page,
  context,
}) => {
  const fetched: string[] = [];
  page.on('request', (r) => r.url().includes('/assets/documents-') && fetched.push(r.url()));
  await page.goto('/');
  await expect(page.getByTestId('example-list').or(page.getByTestId('canvas'))).toBeVisible();
  // Prefetched after start-up, without opening anything.
  await expect.poll(() => fetched.length, { timeout: 10_000 }).toBe(1);
  if (!(await page.getByTestId('example-list').isVisible())) await goToProjects(page);
  await context.setOffline(true);
  await page.getByTestId('open-example-night-light').click();
  await expect(page.getByTestId('canvas')).toBeVisible();
  await expect(component(page, 'Q1')).toBeVisible();
  await context.setOffline(false);
  expect(fetched.length).toBe(1);
});
