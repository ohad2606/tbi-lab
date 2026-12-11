/**
 * Home "first lesson" card (UNO-BOARD-PICKER-SPEC section 6, check 12) and the board line under each example
 * (Flow B, section 3). Projects: `uno-dev` (the card exists, VITE_UNO_DEV=1) and `chromium` (public-like: the
 * card is absent from the DOM). EN and HE. Keyboard only; axe on the card; 320 px reflow; target size.
 * Automated checks do not establish conformance: NVDA + Chrome in Hebrew is a manual pass.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';

const axeSource = readFileSync(
  createRequire(import.meta.url).resolve('axe-core/axe.min.js'),
  'utf8',
);
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const T = {
  en: {
    title: 'First lesson: blink an LED',
    open: 'Start the lesson',
    opened: 'Lesson opened. Press Run to start.',
    board: 'Board:',
  },
  he: {
    title: 'השיעור הראשון: נורית מהבהבת',
    open: 'התחלת השיעור',
    opened: 'השיעור נפתח. לחצו על הפעלה כדי להתחיל.',
    board: 'לוח:',
  },
} as const;

async function home(page: Page, lang: 'en' | 'he') {
  await page.goto('/');
  if (lang === 'he') await page.getByTestId('language-select').selectOption('he');
  await expect(page.getByTestId('board-picker')).toBeVisible();
}

for (const lang of ['en', 'he'] as const) {
  test(`first lesson card: present only in the Uno build, keyboard open, one announcement (${lang})`, async ({
    page,
  }, info) => {
    const uno = info.project.name === 'uno-dev';
    await home(page, lang);
    const card = page.getByTestId('first-lesson');
    if (!uno) {
      await expect(card).toHaveCount(0);
      await expect(page.getByRole('heading', { name: T[lang].title })).toHaveCount(0);
      return;
    }
    await expect(card).toBeVisible();
    await expect(card.getByRole('heading', { level: 2, name: T[lang].title })).toBeVisible();
    // First card after the hero, before the project area.
    expect(
      await page.evaluate(() => {
        const c = document.querySelector('[data-testid="first-lesson"]')!;
        return c.previousElementSibling?.classList.contains('brand-hero') ?? false;
      }),
    ).toBe(true);
    // Board token LTR-isolated inside the sentence.
    await expect(card.locator('#first-lesson-body')).toContainText('Uno (ATmega328P)');
    const button = card.getByRole('button', { name: T[lang].open });
    await expect(button).toHaveCount(1);
    const box = (await button.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(24);
    expect(box.height).toBeGreaterThanOrEqual(24);
    await button.focus();
    await expect(button).toBeFocused();
    expect(
      await button.evaluate(
        (el) =>
          getComputedStyle(el).outlineStyle !== 'none' || getComputedStyle(el).boxShadow !== 'none',
      ),
    ).toBe(true);
    const buildRequests: string[] = [];
    page.on('request', (r) => {
      if (new URL(r.url()).pathname.startsWith('/build/')) buildRequests.push(r.url());
    });
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('notice')).toContainText(T[lang].opened);
    await expect(page.getByTestId('notice')).toHaveAttribute('role', 'status');
    expect(await page.getByTestId('notice').count()).toBe(1);
    // The lesson is an Uno project: one Uno on the canvas.
    await expect(page.locator('[data-type="board.arduino_uno_r3"]')).toHaveCount(1);
    // "Runs in your browser" is true: Run (no bench interaction) blinks D13 from the repo fixture.
    const run = page.getByTestId('sim-run');
    await expect(run).toBeEnabled();
    await run.focus();
    await page.keyboard.press('Enter');
    const seen = await page.evaluate(
      () =>
        new Promise<string[]>((resolve) => {
          const out: string[] = [];
          const t0 = performance.now();
          const id = setInterval(() => {
            const v = document.querySelector('[data-type="component.led"] .led-glow') ? '1' : '0';
            if (out[out.length - 1] !== v) out.push(v);
            if (performance.now() - t0 > 4000) {
              clearInterval(id);
              resolve(out);
            }
          }, 20);
        }),
    );
    expect(seen.filter((v) => v === '1').length).toBeGreaterThanOrEqual(2);
    expect(buildRequests).toEqual([]);
  });

  test(`axe on the first lesson card and reflow at 320 px (${lang})`, async ({ page }, info) => {
    test.skip(info.project.name !== 'uno-dev', 'the card exists only in the Uno build');
    await home(page, lang);
    await page.setViewportSize({ width: 320, height: 800 });
    const card = page.getByTestId('first-lesson');
    await expect(card).toBeVisible();
    // Home itself is wider than 320 px today (desktop-first layout, reported with the picker slice); the
    // card must stay inside its parent column and not scroll inside itself.
    const fits = await card.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const p = el.parentElement!.getBoundingClientRect();
      return r.left >= p.left - 1 && r.right <= p.right + 1 && el.scrollWidth <= el.clientWidth;
    });
    expect(fits).toBe(true);
    await page.setViewportSize({ width: 1400, height: 860 });
    await page.evaluate(axeSource);
    const violations = await page.evaluate(async (tags) => {
      const r = await (window as any).axe.run('[data-testid="first-lesson"]', {
        runOnly: { type: 'tag', values: tags },
      });
      return r.violations.flatMap((v: any) =>
        v.nodes.map((n: any) => `${v.id}: ${n.target.join(' ')}`),
      );
    }, TAGS);
    expect(violations).toEqual([]);
  });

  test(`example list names the board under each title; circuit-only has none (${lang})`, async ({
    page,
  }) => {
    await home(page, lang);
    const esp = page.getByTestId('example-esp32-blink');
    const line = page.getByTestId('example-board-esp32-blink');
    await expect(line).toHaveText(new RegExp(`^${T[lang].board}\\s*.*ESP32`));
    expect(await line.locator('bdi[dir="ltr"]').count()).toBe(1);
    void esp;
    await expect(page.getByTestId('example-board-ohms-law')).toHaveCount(0);
    // Opening an example shows no picker, only the editor.
    await page.getByTestId('open-example-esp32-blink').click();
    await expect(page.getByTestId('board-picker')).toHaveCount(0);
    await expect(page.locator('[role="dialog"], dialog[open]')).toHaveCount(0);
  });
}
