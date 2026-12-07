/**
 * G3 / DEC-49 (WCAG 2.5.8): the Connections panel connects two points without dragging. Native
 * selects, a Connect button, one announcement for the made wire, a refusal for the same point.
 */
import { expect, test } from '@playwright/test';
import { createProject, waitForStoredProject } from './helpers.js';

for (const lang of ['en', 'he'] as const)
  test(`G3 connect form (${lang}): connects two pins by form, refuses the same pin`, async ({
    page,
  }) => {
    await page.addInitScript((l) => localStorage.setItem('tbi-lab.locale', l), lang);
    await createProject(page, `connect-form-${lang}`);
    await page.getByTestId('connections-toggle').click();
    const form = page.getByTestId('connect-form');
    await expect(form).toBeVisible();

    for (const id of ['connect-a-part', 'connect-a-pin', 'connect-b-part', 'connect-b-pin']) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box!.height).toBeGreaterThanOrEqual(24);
      expect(box!.width).toBeGreaterThanOrEqual(24);
    }
    const submit = page.getByTestId('connect-submit');

    // Nothing chosen: said in the form's live region, no wire made.
    await submit.click();
    const missing = page.getByTestId('connect-status');
    await expect(missing).toBeVisible();
    await expect(missing).toHaveText(/\S/);
    await page.getByTestId('connect-a-part').selectOption('PSU1');
    await expect(missing).toHaveText('');
    await submit.click();
    await expect(missing).toBeVisible();

    await page.getByTestId('connect-a-part').selectOption('PSU1');
    await page.getByTestId('connect-a-pin').selectOption({ index: 1 });
    await page.getByTestId('connect-b-part').selectOption('GND1');
    await page.getByTestId('connect-b-pin').selectOption({ index: 1 });
    await submit.focus();
    await page.keyboard.press('Enter');
    await waitForStoredProject(page, (d) => d.layout.wires.length === 1, 'one wire');
    await expect(page.getByTestId('connection-status')).not.toHaveText('');
    await expect(submit).toBeFocused();

    // The same pin on both ends is refused by the domain (a notice, nothing added).
    await page.getByTestId('connect-b-part').selectOption('PSU1');
    await page.getByTestId('connect-b-pin').selectOption({ index: 1 });
    await submit.click();
    await expect(missing).toHaveText('');
    await expect(page.getByTestId('notice')).toBeVisible();
    await expect(page.getByTestId('wires-list').getByRole('button')).toHaveCount(1);
  });
