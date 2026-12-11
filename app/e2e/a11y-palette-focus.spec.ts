/**
 * PLAN-UNO S4 part 2 (WCAG 2.4.3): placing a part from the palette with the keyboard moves focus to the part.
 * When the palette button that had focus is removed from the page by the placement itself, focus must not
 * drop to <body>: it goes to the placed part. A student who already moved on to another item keeps it.
 */
import { expect, test } from '@playwright/test';
import { createProject } from './helpers.js';

test('focus goes to the placed part when the palette button vanished (not to body)', async ({
  page,
}) => {
  await createProject(page, 'palette-focus');
  const result = await page.evaluate(
    () =>
      new Promise<{ tag: string; type: string | null }>((resolve) => {
        const btn = document.querySelector<HTMLButtonElement>(
          '[data-testid="palette-component.resistor"]',
        )!;
        btn.focus();
        btn.click(); // detail 0, like Enter: places at once and arms the focus move
        btn.remove(); // the placement re-rendered the palette: the focused button is gone
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            const a = document.activeElement;
            resolve({ tag: a?.tagName ?? '', type: a?.getAttribute('data-type') ?? null });
          }),
        );
      }),
  );
  expect(result.tag).not.toBe('BODY');
  expect(result.type).toBe('component.resistor');
});

test('keyboard placement of every kind leaves focus on the new part, never on body', async ({
  page,
}) => {
  await createProject(page, 'palette-focus-2');
  for (const type of ['component.led', 'component.resistor']) {
    await page.getByTestId(`palette-${type}`).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator(`[data-hit="component"][data-type="${type}"]:focus`)).toHaveCount(1);
  }
});
