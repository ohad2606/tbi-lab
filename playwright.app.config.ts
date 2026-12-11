import { defineConfig, devices } from '@playwright/test';
import { TEST_PORTS, origin, portBaseSuffix } from './scripts/test-ports';

// A shifted port base (TBI_TEST_PORT_BASE) also gets its own build output, so two suites never share one.
const outDir = (name: string): string => `.tmp/dist-${name}${portBaseSuffix}`;

/**
 * Browser acceptance suite for the production app (Sprint 2+). Separate from the Sprint 0/1
 * experiment specs in playwright.config.ts. Builds the app and serves the production bundle.
 */
// TBI-014: every spec but first-run.spec.ts runs as a returning user (welcome already seen).
// The key is the app's per-device preference (state/app.ts PREF_FIRST_RUN under its namespace).
const SEEN = (origin: string) => ({
  origin,
  localStorage: [{ name: 'tbi-lab.firstRun.v1', value: 'seen' }],
});
export const RETURNING_USER = {
  cookies: [],
  origins: [
    TEST_PORTS.app,
    TEST_PORTS.signout,
    TEST_PORTS.dev,
    TEST_PORTS.feedback,
    TEST_PORTS.unodev,
  ].map((p) => SEEN(`http://127.0.0.1:${p}`)),
};

export default defineConfig({
  testDir: './app/e2e',
  testMatch: '**/*.spec.ts',
  // The dev host has a single CPU core: run serially.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [['list']],
  timeout: 60_000,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: origin('app'),
    viewport: { width: 1400, height: 860 },
    storageState: RETURNING_USER,
  },
  projects: [
    {
      name: 'chromium',
      // The anonymous build has its own spec(s) and server (project below).
      testIgnore: [
        '**/anonymous-*.spec.ts',
        '**/a11y-anonymous.spec.ts',
        '**/a11y-links.spec.ts',
        '**/a11y-uno-dev.spec.ts',
        '**/uno-canvas.spec.ts',
        '**/uno-canvas-run.spec.ts',
        '**/a11y-uno-lesson.spec.ts',
        '**/uno-3d.spec.ts',
      ],
      use: { ...devices['Desktop Chrome'], viewport: { width: 1400, height: 860 } },
    },
    {
      // Phase 8 S1: the public (anonymous) bundle on a plain static preview; zero server requests.
      name: 'anonymous',
      testMatch: ['**/anonymous-*.spec.ts', '**/a11y-anonymous.spec.ts', '**/a11y-links.spec.ts'],
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1400, height: 860 },
        baseURL: origin('anon'),
      },
    },
    {
      // Phase 7 S1: the Vite DEV server with VITE_UNO_DEV=1 (the Uno run exists only there).
      name: 'uno-dev',
      testMatch: [
        '**/a11y-board-picker.spec.ts',
        '**/a11y-board-change.spec.ts',
        '**/a11y-first-lesson.spec.ts',
        '**/a11y-uno-dev.spec.ts',
        '**/uno-canvas.spec.ts',
        '**/uno-canvas-run.spec.ts',
        '**/a11y-uno-lesson.spec.ts',
        '**/uno-3d.spec.ts',
      ],
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1400, height: 860 },
        baseURL: origin('unodev'),
      },
    },
  ],
  webServer: [
    {
      // Phase 7 S1: development server with the Uno flag; nothing else in the suite sets it.
      command:
        'npm run dev --workspace @tbi-lab/app -- --host 127.0.0.1 --port ' +
        TEST_PORTS.unodev +
        ' --strictPort',
      url: origin('unodev'),
      env: {
        VITE_UNO_DEV: '1',
        TBI_RUNTIME_PROXY: process.env.TBI_RUNTIME_PROXY ?? origin('fake'),
        TBI_BUILD_PROXY: process.env.TBI_BUILD_PROXY ?? origin('build'),
        TBI_TEST_GATE: '1',
      },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      // Phase 8 S1: the anonymous (public) build, served as a static site (vite.config.ts: no proxy
      // in this mode, so nothing behind it). Built by the real `build:public` script, which scans
      // its output (allow-list env, no source maps, no server routes). Its own output directory.
      command:
        'node scripts/build-public.mjs ' +
        outDir('anon') +
        ' && npm run preview --workspace @tbi-lab/app -- --outDir ' +
        outDir('anon') +
        ' --host 127.0.0.1 --port ' +
        TEST_PORTS.anon +
        ' --strictPort',
      url: origin('anon'),
      env: { VITE_ACCESS_MODE: 'anonymous' },
      reuseExistingServer: !process.env.CI,
      timeout: 240_000,
    },
    {
      // Routine CI has no QEMU: ESP32 sessions go to a fake Session Host that serves the real
      // R2 transport and the real engine with a scripted MCU (app/e2e/fixtures). Heavy real-QEMU
      // acceptance points the preview at a real Session Host instead (TBI_RUNTIME_PROXY).
      command: 'npx vite-node app/e2e/fixtures/fake-session-host.ts',
      url: origin('fake') + '/health',
      env: { PORT: String(TEST_PORTS.fake) },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      // Stop it with SIGTERM (not the default kill) so it removes its temporary stores.
      gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
    },
    {
      command:
        'npm run build --workspace @tbi-lab/app -- --outDir ' +
        (portBaseSuffix ? outDir('main') : 'dist') +
        ' && npm run preview --workspace @tbi-lab/app -- --host 127.0.0.1' +
        (portBaseSuffix ? ' --outDir ' + outDir('main') : ''),
      url: origin('app'),
      env: {
        TBI_RUNTIME_PROXY: process.env.TBI_RUNTIME_PROXY ?? origin('fake'),
        TBI_BUILD_PROXY: process.env.TBI_BUILD_PROXY ?? origin('build'),
        TBI_TEST_GATE: '1', // the proxy plays the authenticating gate (vite.config.ts)
      },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      // The same source built as a protected preview is: with a sign-out destination
      // (signout.spec.ts) and, Sprint 14, the in-app problem reports (s14-report-problem.spec.ts);
      // Sprint 23B, the extended feedback and the owner's administration (s23-*.spec.ts).
      // Its own output directory; the routine build above has neither.
      command:
        'npm run build --workspace @tbi-lab/app -- --outDir ' +
        outDir('signout') +
        ' && npm run preview --workspace @tbi-lab/app -- --outDir ' +
        outDir('signout') +
        ' --host 127.0.0.1 --port ' +
        TEST_PORTS.signout +
        ' --strictPort',
      url: origin('signout'),
      env: {
        VITE_SIGN_OUT_URL: '/oauth2/sign_out',
        VITE_PROBLEM_REPORTS: '1',
        VITE_ADMIN_UI: 'full',
        TBI_RUNTIME_PROXY: process.env.TBI_RUNTIME_PROXY ?? origin('fake'),
        // Sprint 23C: the admin service (the real one, with a fake helper; fake-admin.ts).
        TBI_ADMIN_PROXY: origin('adminService'),
        TBI_BUILD_PROXY: process.env.TBI_BUILD_PROXY ?? origin('build'),
        TBI_TEST_GATE: '1', // the proxy plays the authenticating gate (vite.config.ts)
      },
      reuseExistingServer: !process.env.CI,
      timeout: 240_000,
    },
    {
      // 2026-10-29: the same source built as DEV-Lab is (VITE_TBI_ENV=dev, the dev-lab release
      // profile): DEV strip, title, top-bar label, icons and manifest (dev-brand-tablet.spec.ts).
      command:
        'npm run build --workspace @tbi-lab/app -- --outDir ' +
        outDir('dev') +
        ' && npm run preview --workspace @tbi-lab/app -- --outDir ' +
        outDir('dev') +
        ' --host 127.0.0.1 --port ' +
        TEST_PORTS.dev +
        ' --strictPort',
      url: origin('dev'),
      env: {
        VITE_TBI_ENV: 'dev',
        TBI_RUNTIME_PROXY: process.env.TBI_RUNTIME_PROXY ?? origin('fake'),
        TBI_BUILD_PROXY: process.env.TBI_BUILD_PROXY ?? origin('build'),
        TBI_TEST_GATE: '1', // the proxy plays the authenticating gate (vite.config.ts)
      },
      reuseExistingServer: !process.env.CI,
      timeout: 240_000,
    },
    {
      // Sprint 23C: the feedback-only release (rc6-feedback): feedback on, the
      // administration with the Feedback tab only (VITE_ADMIN_UI=reports), against the fake
      // Session Host's reports-mode listener (s23c-feedback-only.spec.ts).
      command:
        'npm run build --workspace @tbi-lab/app -- --outDir ' +
        outDir('feedback') +
        ' && npm run preview --workspace @tbi-lab/app -- --outDir ' +
        outDir('feedback') +
        ' --host 127.0.0.1 --port ' +
        TEST_PORTS.feedback +
        ' --strictPort',
      url: origin('feedback'),
      env: {
        VITE_SIGN_OUT_URL: '/oauth2/sign_out',
        VITE_PROBLEM_REPORTS: '1',
        VITE_ADMIN_UI: 'reports',
        TBI_RUNTIME_PROXY: process.env.TBI_FEEDBACK_RUNTIME_PROXY ?? origin('reports'),
        TBI_BUILD_PROXY: process.env.TBI_BUILD_PROXY ?? origin('build'),
        TBI_TEST_GATE: '1',
      },
      reuseExistingServer: !process.env.CI,
      timeout: 360_000,
    },
  ],
});
