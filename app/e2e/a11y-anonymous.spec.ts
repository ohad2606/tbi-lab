/**
 * Phase 8 S2: accessibility of the free version (public build, no sign-in; the `anonymous` project
 * of playwright.app.config.ts). The note says what the free version is; Run of an ESP32 project and
 * Build of your own code are aria-disabled (still focusable), carry a visible reason, and announce it
 * once, politely, when activated (again when activated again).
 *
 * Checked here: axe (serious/critical) in EN and HE; keyboard reach and activation; ONE announcement
 * per activation, and no alert; the reason is visible text; 320 px reflow; 200% text; contrast of the
 * note text (>= 4.5:1) and of its marker (>= 3:1) in light, dark (the app has no dark theme: the
 * emulation shows it does not turn unreadable) and forced colours. Automated checks do not establish
 * conformance: the Hebrew wording and the announcement need a manual NVDA/Chrome pass.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';
import { origin } from '../../scripts/test-ports.js';

const axeSource = readFileSync(
  createRequire(import.meta.url).resolve('axe-core/axe.min.js'),
  'utf8',
);

// A returning visitor of this build (the welcome dialog was seen), on a fresh device otherwise.
test.use({
  storageState: {
    cookies: [],
    origins: [
      {
        origin: origin('anon'),
        localStorage: [{ name: 'tbi-lab.firstRun.v1', value: 'seen' }],
      },
    ],
  },
});

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function scan(page: Page): Promise<string[]> {
  await page.evaluate(axeSource);
  return page.evaluate(async (tags) => {
    const r = await (window as any).axe.run(document, { runOnly: { type: 'tag', values: tags } });
    return (
      r.violations
        .filter((v: any) => v.impact === 'serious' || v.impact === 'critical')
        // The ESP32 board part's drawn pin names are part of the text axe compares (see a11y-axe-full).
        .filter((v: any) => v.id !== 'label-content-name-mismatch')
        .flatMap((v: any) => v.nodes.map((n: any) => `${v.id}: ${n.target.join(' ')}`))
    );
  }, TAGS);
}

async function openEsp32(page: Page, locale: 'en' | 'he') {
  await page.goto('/');
  await expect(page.getByTestId('example-list')).toBeVisible();
  await page.getByTestId('language-select').selectOption(locale);
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
  await page.getByTestId('open-example-esp32-blink').click();
  await expect(page.getByTestId('canvas')).toBeVisible();
}

/** Texts the polite status region takes, in order (empty clears are not counted). */
async function recordAnnouncements(page: Page) {
  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="anon-status"]')!;
    (window as any).__anon = [];
    new MutationObserver(() => {
      const text = el.textContent ?? '';
      if (text) (window as any).__anon.push(text);
    }).observe(el, { childList: true, characterData: true, subtree: true });
  });
}
const announced = (page: Page): Promise<string[]> => page.evaluate(() => (window as any).__anon);

for (const locale of ['en', 'he'] as const) {
  test.describe(locale, () => {
    test('note and visible reasons; axe; no alert', async ({ page }) => {
      await page.goto('/');
      await expect(page.getByTestId('example-list')).toBeVisible();
      await page.getByTestId('language-select').selectOption(locale);
      // Home: the note only, no reasons yet (nothing is open).
      const note = page.getByTestId('anon-note');
      await expect(note).toBeVisible();
      await expect(note).toHaveAttribute('role', 'note');
      await expect(page.getByTestId('anon-reason-anon.esp32Blocked')).toHaveCount(0);
      expect(await scan(page), 'home').toEqual([]);

      await page.getByTestId('open-example-esp32-blink').click();
      await expect(page.getByTestId('canvas')).toBeVisible();
      await expect(page.getByTestId('anon-reason-anon.esp32Blocked')).toBeVisible();
      await expect(page.getByTestId('anon-reason-anon.buildBlocked')).toBeVisible();
      // Nothing is announced or alerted on load.
      await expect(page.getByTestId('anon-status')).toHaveText('');
      await expect(page.locator('[role="alert"]')).toHaveCount(0);
      expect(await scan(page), 'editor').toEqual([]);

      // Hebrew wording: the reason says "free version" and "needs sign-in"; ESP32 stays isolated LTR.
      const reason = await page.getByTestId('anon-reason-anon.esp32Blocked').innerText();
      if (locale === 'he') expect(reason).toContain('לא זמין בגרסה החינמית, דורש התחברות');
      else expect(reason).toContain('Not available in the free version, needs sign-in');
      expect(reason).toContain('ESP32');
    });

    test('blocked Run and Build: aria-disabled, focusable by keyboard, one announcement per activation', async ({
      page,
    }) => {
      await openEsp32(page, locale);
      await recordAnnouncements(page);
      // Every request from here on (keyboard path included) is recorded; there must be none.
      const requests: string[] = [];
      page.context().on('request', (r) => requests.push(r.url()));
      const run = page.getByTestId('sim-run');
      const build = page.getByTestId('toolbar-build');
      // The description IS the visible reason text (aria-describedby points at the visible list
      // item; no hidden copy).
      const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
      const runReason = (
        await page.getByTestId('anon-reason-anon.esp32Blocked').innerText()
      ).trim();
      const buildReason = (
        await page.getByTestId('anon-reason-anon.buildBlocked').innerText()
      ).trim();
      await expect(run).toHaveAccessibleDescription(new RegExp(esc(runReason)));
      await expect(build).toHaveAccessibleDescription(new RegExp(esc(buildReason)));
      await expect(page.getByTestId('sim-run-blocked')).toHaveCount(0);
      await expect(page.getByTestId('toolbar-build-blocked')).toHaveCount(0);
      for (const b of [run, build]) {
        await expect(b).toHaveAttribute('aria-disabled', 'true');
        await expect(b).not.toHaveAttribute('disabled', /.*/);
      }
      // Keyboard reach: Tab from the Build button lands on Run (they are neighbours in the toolbar).
      await build.focus();
      await expect(build).toBeFocused();
      await page.keyboard.press('Enter');
      await expect.poll(() => announced(page)).toHaveLength(1);
      expect((await announced(page))[0]).toContain(
        locale === 'he' ? 'קומפילציה' : 'compiling your own code',
      );
      await page.waitForTimeout(400);
      expect(await announced(page)).toHaveLength(1); // exactly one, not repeated
      await expect(build).toBeFocused(); // focus stays on the control

      await page.keyboard.press('Tab'); // next focusable: Run (or the status); reach Run by Tab only
      for (let i = 0; i < 6 && !(await run.evaluate((e) => e === document.activeElement)); i++)
        await page.keyboard.press('Tab');
      await expect(run).toBeFocused();
      await page.keyboard.press('Space');
      await expect.poll(() => announced(page)).toHaveLength(2);
      expect((await announced(page))[1]).toContain(
        locale === 'he' ? 'שרת שלנו' : 'run on our server',
      );
      // Again: the same reason is announced again (cleared, then set).
      await page.keyboard.press('Enter');
      await expect.poll(() => announced(page)).toHaveLength(3);
      expect((await announced(page))[2]).toBe((await announced(page))[1]);
      await expect(run).toBeFocused();
      await expect(page.locator('[role="alert"]')).toHaveCount(0);
      await expect(page.getByTestId('sim-status')).toHaveAttribute('data-status', 'stopped');
      await page.waitForTimeout(300);
      expect(requests, `requests during keyboard activation:\n${requests.join('\n')}`).toEqual([]);
    });

    test('the Code view Build button says the same and announces', async ({ page }) => {
      await openEsp32(page, locale);
      await page.getByTestId('view-code').click();
      const build = page.getByTestId('build-button');
      await expect(build).toHaveAttribute('aria-disabled', 'true');
      await expect(page.locator('#build-unavailable-note')).toBeVisible();
      await expect(build).toHaveAccessibleDescription(/.+/);
      await recordAnnouncements(page);
      await build.focus();
      await page.keyboard.press('Enter');
      await expect.poll(() => announced(page)).toHaveLength(1);
      await expect(build).toBeFocused();
    });
  });
}

test('a DC project runs without sign-in and shows no reasons', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('open-example-led-current').click();
  await expect(page.getByTestId('canvas')).toBeVisible();
  await expect(page.getByTestId('anon-note')).toBeVisible();
  await expect(page.getByTestId('anon-reason-anon.esp32Blocked')).toHaveCount(0);
  await expect(page.getByTestId('sim-run')).not.toHaveAttribute('aria-disabled', 'true');
  await page.getByTestId('sim-run').click();
  await expect(page.getByTestId('sim-status')).toHaveAttribute('data-status', 'running');
});

test.describe('reflow and text size', () => {
  for (const locale of ['en', 'he'] as const) {
    test(`320 CSS px: the note and reasons are fully visible (${locale})`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await openEsp32(page, locale);
      const r = await page.evaluate(() => {
        const note = document.querySelector('[data-testid="anon-note"]') as HTMLElement;
        const b = note.getBoundingClientRect();
        const items = [...note.querySelectorAll('p, li')].map((e) => {
          const x = (e as HTMLElement).getBoundingClientRect();
          return {
            l: x.left,
            r: x.right,
            over: (e as HTMLElement).scrollWidth - (e as HTMLElement).clientWidth,
          };
        });
        return { left: b.left, right: b.right, over: note.scrollWidth - note.clientWidth, items };
      });
      expect(r.left).toBeGreaterThanOrEqual(0);
      expect(r.right).toBeLessThanOrEqual(320.5);
      expect(r.over).toBeLessThanOrEqual(0);
      for (const i of r.items) {
        expect(i.l).toBeGreaterThanOrEqual(0);
        expect(i.r).toBeLessThanOrEqual(320.5);
        expect(i.over).toBeLessThanOrEqual(0);
      }
    });

    test(`200% text: the note is not clipped (${locale})`, async ({ page }) => {
      await page.setViewportSize({ width: 1024, height: 700 });
      await openEsp32(page, locale);
      // CSSOM (style-src-attr), not an injected <style>: the public page's CSP forbids inline style elements.
      await page.evaluate(() =>
        document.documentElement.style.setProperty('font-size', '30px', 'important'),
      );
      const r = await page.evaluate(() => {
        const note = document.querySelector('[data-testid="anon-note"]') as HTMLElement;
        const cs = getComputedStyle(note);
        return {
          clipped: note.scrollHeight - note.clientHeight,
          over: note.scrollWidth - note.clientWidth,
          overflow: cs.overflow,
          right: note.getBoundingClientRect().right,
          vw: document.documentElement.clientWidth,
        };
      });
      expect(r.clipped).toBeLessThanOrEqual(0);
      expect(r.over).toBeLessThanOrEqual(0);
      expect(r.right).toBeLessThanOrEqual(r.vw + 0.5);
      // The blocked controls are still reachable at this size.
      await expect(page.getByTestId('sim-run')).toBeAttached();
    });
  }
});

/** WCAG relative luminance contrast of two CSS rgb() strings. */
function ratio(a: string, b: string): number {
  const lum = (c: string) => {
    const [r, g, bl] = (c.match(/[\d.]+/g) ?? []).slice(0, 3).map((n) => {
      const v = Number(n) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

test.describe('contrast', () => {
  for (const scheme of ['light', 'dark'] as const) {
    test(`note text >= 4.5:1 and marker >= 3:1 (${scheme} colour scheme)`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await openEsp32(page, 'en');
      const c = await page.evaluate(() => {
        const note = document.querySelector('[data-testid="anon-note"]') as HTMLElement;
        const cs = getComputedStyle(note);
        const text = getComputedStyle(note.querySelector('p')!).color;
        return {
          text,
          bg: cs.backgroundColor,
          bar: cs.borderInlineStartColor,
          width: cs.borderInlineStartWidth,
        };
      });
      expect(ratio(c.text, c.bg)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(c.bar, c.bg)).toBeGreaterThanOrEqual(3);
      expect(parseFloat(c.width)).toBeGreaterThanOrEqual(3);
      expect(await scan(page)).toEqual([]);
    });
  }

  test('forced colours: the note stays visible with a border', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await openEsp32(page, 'en');
    await expect(page.getByTestId('anon-note')).toBeVisible();
    const bar = await page
      .getByTestId('anon-note')
      .evaluate((e) => getComputedStyle(e).borderInlineStartStyle);
    expect(bar).toBe('solid');
  });
});
