import { deflateRawSync } from 'node:zlib';
import { createPackage, createProject, type ProjectDocument } from '@tbi-lab/domain';
import { expect, type Page } from '@playwright/test';

const b64url = (b: Buffer) =>
  b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** A `#p=` fragment for a fresh project with this name (built in Node, like a teacher's tool would). */
export function projectFragment(name: string, id = 'prj_sharedorigin'): string {
  const doc: ProjectDocument = createProject({
    projectId: id,
    deviceId: 'teacher',
    name,
    appVersion: '0.2.0',
  });
  const text = JSON.stringify(
    createPackage(doc, { appVersion: '0.2.0', exportedAt: '2026-12-11T10:00:00Z' }),
  );
  return `#p=${b64url(deflateRawSync(Buffer.from(text)))}`;
}

/** Open a link as a NEW page load (an address typed or a link clicked from elsewhere). */
export async function openLink(page: Page, fragment: string): Promise<void> {
  await page.goto('about:blank');
  await page.goto(`/${fragment}`);
}

/** Choose the interface language on the Projects screen (kept per device), then come back blank. */
export async function setLocale(page: Page, locale: 'en' | 'he'): Promise<void> {
  await page.goto('/');
  await expect(page.getByTestId('language-select')).toBeVisible();
  await page.getByTestId('language-select').selectOption(locale);
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
}
