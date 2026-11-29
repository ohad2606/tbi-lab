/**
 * BETA-G3, WCAG 2.5.3 Label in Name: a part on the Circuit view is named by the text drawn beside
 * it (reference, then value or switch state), contiguous and first, followed by its type.
 *
 * axe's `label-content-name-mismatch` is experimental, so it is run by its id. A part whose symbol
 * itself carries text (the ESP32 board's pin names) is not checked by it here: those are not the
 * part's label. This covers the listed examples only.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, test } from '@playwright/test';
import { component, goToProjects } from './helpers.js';

const axeSource = readFileSync(
  createRequire(import.meta.url).resolve('axe-core/axe.min.js'),
  'utf8',
);

const NAMES = {
  en: {
    'rgb-mixer': {
      PSU1: 'PSU1, 5 V / 200 mA, Lab power supply',
      SW1: 'SW1, closed, Toggle switch',
      SW3: 'SW3, open, Toggle switch',
      R1: 'R1, 180 Ω, Resistor',
      D1: 'D1, RGB LED',
    },
    'push-button': { SW1: 'SW1, released, Push button', R1: 'R1, 330 Ω, Resistor' },
    'led-current': { PSU1: 'PSU1, 5 V / 100 mA, Lab power supply', D1: 'D1, LED' },
  },
  he: {
    'rgb-mixer': {
      PSU1: 'PSU1, 5 V / 200 mA, ספק כוח מעבדתי',
      SW1: 'SW1, סגור, מתג',
      SW3: 'SW3, פתוח, מתג',
      R1: 'R1, 180 Ω, נגד',
      D1: 'D1, נורית RGB',
    },
    'push-button': { SW1: 'SW1, משוחרר, לחצן', R1: 'R1, 330 Ω, נגד' },
    'led-current': { PSU1: 'PSU1, 5 V / 100 mA, ספק כוח מעבדתי', D1: 'D1, נורית LED' },
  },
} as const;

for (const lang of ['en', 'he'] as const) {
  for (const [example, names] of Object.entries(NAMES[lang])) {
    test(`${lang} ${example}: each part's name starts with its drawn text`, async ({ page }) => {
      await page.goto('/');
      const library = page.getByTestId('example-list');
      await expect(library.or(page.getByTestId('canvas'))).toBeVisible();
      if (!(await library.isVisible())) await goToProjects(page);
      await page.getByTestId('language-select').selectOption(lang);
      await page.getByTestId(`open-example-${example}`).click();
      await expect(page.locator('[data-hit="component"]').first()).toBeVisible();
      for (const [id, name] of Object.entries(names as Record<string, string>))
        await expect(component(page, id)).toHaveAttribute('aria-label', name);
      await page.evaluate(axeSource);
      const mismatched = await page.evaluate(async () => {
        const r = await (window as any).axe.run(document, {
          runOnly: { type: 'rule', values: ['label-content-name-mismatch'] },
        });
        return r.violations.flatMap((v: any) => v.nodes.map((n: any) => n.target.join(' ')));
      });
      expect(mismatched).toEqual([]);
    });
  }
}

for (const [lang, resistor] of [
  ['en', 'R1, 220 Ω, Resistor'],
  ['he', 'R1, 220 Ω, נגד'],
] as const) {
  test(`${lang} schematic: two-terminal parts are named by their drawn text first`, async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByTestId('language-select').selectOption(lang);
    await page.getByTestId('open-example-led-current').click();
    await page.getByTestId('view-schematic').click();
    await expect(page.locator('[data-part="R1"]')).toHaveAttribute('aria-label', resistor);
    await page.evaluate(axeSource);
    const mismatched = await page.evaluate(async () => {
      const r = await (window as any).axe.run(document, {
        runOnly: { type: 'rule', values: ['label-content-name-mismatch'] },
      });
      return r.violations.flatMap((v: any) => v.nodes.map((n: any) => n.target.join(' ')));
    });
    expect(mismatched).toEqual([]);
  });
}
