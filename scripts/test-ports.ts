/**
 * The fixed local ports of the Playwright suites (app, admin, site) and the fake services they start.
 * TBI_TEST_PORT_BASE moves all of them together so two suites can run side by side on one machine:
 * it is the port of the routine app build (default 4173); every other port keeps its distance from it.
 * Unset (or empty) gives today's ports exactly, which is what CI uses. Every config, spec and fixture
 * reads this module; none hard-codes a port.
 */
export const DEFAULT_PORT_BASE = 4173;

/** Today's ports, as distances from DEFAULT_PORT_BASE are derived from these. */
const DEFAULTS = {
  app: 4173, // routine build (app suite)
  signout: 4174, // protected-preview build: sign-out, reports, admin UI
  dev: 4175, // VITE_TBI_ENV=dev build
  feedback: 4176, // feedback-only build (app suite); the admin app preview (admin suite)
  admin: 4176,
  anon: 4177, // anonymous (public) build, preview with no proxy (app suite)
  csp: 4178, // static server with the sample CSP headers for the public bundle (anonymous-csp.spec.ts)
  unodev: 4179, // dev server with VITE_UNO_DEV=1 (Phase 7 S1, app suite)
  site: 4391, // public static site
  adminService: 7496,
  reports: 7497,
  build: 7498,
  fake: 7499, // fake Session Host
} as const;

export type TestPorts = { [K in keyof typeof DEFAULTS]: number };

const MAX_PORT = 65535;
const MAX_DEFAULT = Math.max(...Object.values(DEFAULTS));
const MIN_BASE = 1024;

/** Derive every port from a base value (a string from the environment, or undefined). Throws on bad input. */
export function derivePorts(raw: string | undefined): TestPorts {
  const text = raw?.trim() ?? '';
  const delta = text === '' ? 0 : parseBase(text) - DEFAULT_PORT_BASE;
  const out = {} as Record<string, number>;
  for (const [k, v] of Object.entries(DEFAULTS)) out[k] = v + delta;
  return out as TestPorts;
}

function parseBase(text: string): number {
  const max = MAX_PORT - (MAX_DEFAULT - DEFAULT_PORT_BASE);
  const n = Number(text);
  if (!/^\d+$/.test(text) || !Number.isInteger(n) || n < MIN_BASE || n > max) {
    throw new Error(
      `TBI_TEST_PORT_BASE must be a whole number from ${MIN_BASE} to ${max} (the port of the routine app build; default ${DEFAULT_PORT_BASE}), got "${text}"`,
    );
  }
  return n;
}

export const TEST_PORTS: TestPorts = derivePorts(process.env.TBI_TEST_PORT_BASE);

/** http://127.0.0.1:<port> for one of the named ports. */
export const origin = (name: keyof TestPorts): string => `http://127.0.0.1:${TEST_PORTS[name]}`;

/** '' with the default base; '-p<base>' otherwise (to keep build output directories apart). */
export const portBaseSuffix: string =
  TEST_PORTS.app === DEFAULT_PORT_BASE ? '' : `-p${TEST_PORTS.app}`;
