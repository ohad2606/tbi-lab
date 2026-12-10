/**
 * PLAN-UNO Phase 7 S1 acceptance (dev server, VITE_UNO_DEV=1), keyboard only, EN and HE:
 * open the Uno bench, Run: the L LED blinks about every 0.5 s and the status says "Running"; Stop
 * freezes it and says "Stopped"; Reset then Run restarts from off. The polite live region speaks each
 * state change once (never per LED edge); the LED has a text alternative; targets are >= 24 px; no
 * horizontal scroll at 320 CSS px; the bench makes no request to a server of ours.
 */
import { expect, test, type Page } from '@playwright/test';

const T = {
  en: {
    run: 'Running',
    stop: 'Stopped',
    reset: 'Reset. The board is at power-on.',
    on: 'on',
    off: 'off',
  },
  he: {
    run: 'פועל',
    stop: 'נעצר',
    reset: 'בוצע איפוס. הלוח במצב הדלקה ראשוני.',
    on: 'דולק',
    off: 'כבוי',
  },
} as const;

async function tabTo(page: Page, testId: string, max = 80) {
  for (let i = 0; i < max; i++) {
    if ((await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))) === testId)
      return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`could not reach ${testId} by Tab`);
}
const led = (page: Page) => page.getByTestId('uno-led');
const focused = (page: Page) =>
  page.evaluate(() => document.activeElement?.getAttribute('data-testid'));

/** LED states seen over `ms`, polled in the page (no per-poll round trip). */
async function sample(page: Page, ms: number): Promise<string[]> {
  return page.evaluate(
    (n) =>
      new Promise<string[]>((resolve) => {
        const seen: string[] = [];
        const t0 = performance.now();
        const id = setInterval(() => {
          const v = document.querySelector('[data-testid=uno-led]')?.getAttribute('data-on') ?? '?';
          if (seen[seen.length - 1] !== v) seen.push(v);
          if (performance.now() - t0 > n) {
            clearInterval(id);
            resolve(seen);
          }
        }, 20);
      }),
    ms,
  );
}

for (const lang of ['en', 'he'] as const) {
  test(`Run, Stop, Reset by keyboard, ${lang}`, async ({ page }) => {
    const requests: string[] = [];
    page.on('request', (r) => requests.push(r.url()));
    await page.goto('/');
    if (lang === 'he') await page.getByTestId('language-select').selectOption('he');
    const say = T[lang];
    // Record every live-region text (a MutationObserver sees repeats the DOM state would hide).
    await page.evaluate(() => {
      (window as any).__said = [];
      new MutationObserver(() => {
        const el = document.querySelector('[data-testid=uno-announce]');
        const text = el?.textContent?.trim();
        if (text) (window as any).__said.push(text);
      }).observe(document.body, { childList: true, subtree: true, characterData: true });
    });

    await tabTo(page, 'uno-dev-open');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('uno-dev-heading')).toBeFocused();
    await page.keyboard.press('Tab');
    expect(await focused(page)).toBe('uno-run');
    await expect(page.getByTestId('uno-status')).toHaveAttribute('data-status', 'stopped');

    await page.keyboard.press('Enter'); // Run
    await expect(page.getByTestId('uno-status')).toHaveText(say.run, { timeout: 15_000 });
    expect(await focused(page)).toBe('uno-run'); // focus is not lost when Run becomes unavailable
    const seen = await sample(page, 4500);
    expect(seen.filter((v) => v === '1').length, `blink: ${seen}`).toBeGreaterThanOrEqual(1);
    expect(seen.length, `blink: ${seen}`).toBeGreaterThanOrEqual(3);
    // The text alternative follows the LED, in the interface language.
    await expect(page.getByTestId('uno-led-text')).toContainText(/./);

    await page.keyboard.press('Tab');
    expect(await focused(page)).toBe('uno-stop');
    await page.keyboard.press('Enter'); // Stop
    await expect(page.getByTestId('uno-status')).toHaveText(say.stop);
    expect(await focused(page)).toBe('uno-stop');
    const frozen = await sample(page, 1500);
    expect(frozen, 'frozen after Stop').toHaveLength(1);

    await page.keyboard.press('Tab');
    expect(await focused(page)).toBe('uno-reset');
    await page.keyboard.press('Enter'); // Reset
    await expect(led(page)).toHaveAttribute('data-on', '0');
    await expect(page.getByTestId('uno-led-text')).toContainText(say.off);
    await expect(page.getByTestId('uno-announce')).toHaveText(say.reset);

    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Shift+Tab');
    expect(await focused(page)).toBe('uno-run');
    await page.keyboard.press('Enter'); // Run again, from off
    await expect(page.getByTestId('uno-status')).toHaveText(say.run, { timeout: 15_000 });
    const again = await sample(page, 4500);
    expect(again.length, `blink again: ${again}`).toBeGreaterThanOrEqual(3);

    // One announcement per state change: no LED edge text, no repeats of "Running".
    const said: string[] = await page.evaluate(() => (window as any).__said);
    const unique = said.filter((s, i) => s !== said[i - 1]);
    expect(unique.filter((s) => s === say.run)).toHaveLength(2); // two Runs
    expect(unique.every((s) => !/^L:/.test(s))).toBe(true);
    expect(unique.length).toBeLessThanOrEqual(8);

    // Targets >= 24 px; the bench makes no request beyond the dev server's own files.
    for (const id of ['uno-run', 'uno-stop', 'uno-reset']) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box!.width).toBeGreaterThanOrEqual(24);
      expect(box!.height).toBeGreaterThanOrEqual(24);
    }
    const foreign = requests.filter((u) => {
      const x = new URL(u);
      return (
        x.origin !== new URL(page.url()).origin ||
        /^\/(runtime|build|assist|admin-api|oauth2)/.test(x.pathname)
      );
    });
    expect(foreign).toEqual([]);
  });
}

test('320 CSS px: the bench reflows without horizontal scroll', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await tabTo(page, 'uno-dev-open');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('uno-dev')).toBeVisible();
  // The bench itself reflows into 320 px (the library page around it has its own layout rules).
  const fits = await page.getByTestId('uno-dev').evaluate((el) => ({
    inner: el.scrollWidth - el.clientWidth,
    right: el.getBoundingClientRect().right,
  }));
  expect(fits.inner).toBeLessThanOrEqual(0);
  expect(fits.right).toBeLessThanOrEqual(320);
});

// Phase 7 S1b: a run-stopping fault is an assertive alert (not the polite region), in both languages,
// and Reset speaks only its own message.
const FAULT = {
  en: { text: /damaged line/, reset: 'Reset. The board is at power-on.' },
  he: { text: /שורה פגומה/, reset: 'בוצע איפוס. הלוח במצב הדלקה ראשוני.' },
} as const;
for (const lang of ['en', 'he'] as const) {
  test(`a fault is announced as an alert, Reset speaks once, ${lang}`, async ({ page }) => {
    await page.route('**/blink.hex*', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        body: 'export default "this is not a hex file\\n";',
      }),
    );
    await page.goto('/');
    if (lang === 'he') await page.getByTestId('language-select').selectOption('he');
    await page.evaluate(() => {
      (window as any).__said = [];
      new MutationObserver(() => {
        const text = document.querySelector('[data-testid=uno-announce]')?.textContent?.trim();
        if (text) (window as any).__said.push(text);
      }).observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    await tabTo(page, 'uno-dev-open');
    await page.keyboard.press('Enter');
    await page.getByTestId('uno-run').focus();
    await page.keyboard.press('Enter');
    const status = page.getByTestId('uno-status');
    await expect(status).toHaveAttribute('role', 'alert', { timeout: 15_000 });
    await expect(status).toHaveText(FAULT[lang].text);
    expect(await focused(page)).toBe('uno-run');
    // The polite region did not repeat the fault.
    const said: string[] = await page.evaluate(() => (window as any).__said);
    expect(said.filter((s) => FAULT[lang].text.test(s))).toEqual([]);
    // Non-fault status is not an alert.
    const before = said.length;
    await page.getByTestId('uno-reset').focus();
    await page.keyboard.press('Enter');
    await expect(status).not.toHaveAttribute('role', 'alert');
    await expect(page.getByTestId('uno-announce')).toHaveText(FAULT[lang].reset);
    const after: string[] = await page.evaluate(() => (window as any).__said);
    expect(after.slice(before).filter((s, i, a) => s !== a[i - 1])).toEqual([FAULT[lang].reset]);
  });
}
