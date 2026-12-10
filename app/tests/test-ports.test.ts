import { describe, expect, it } from 'vitest';
import { derivePorts } from '../../scripts/test-ports.js';

describe('derivePorts (TBI_TEST_PORT_BASE)', () => {
  it("gives today's ports when unset or empty", () => {
    for (const raw of [undefined, '', '  ']) {
      expect(derivePorts(raw)).toEqual({
        app: 4173,
        signout: 4174,
        dev: 4175,
        feedback: 4176,
        admin: 4176,
        anon: 4177,
        csp: 4178,
        unodev: 4179,
        site: 4391,
        adminService: 7496,
        reports: 7497,
        build: 7498,
        fake: 7499,
      });
    }
  });

  it('shifts every port by the distance of the base from 4173', () => {
    const p = derivePorts('5173');
    expect(p.app).toBe(5173);
    expect(p.feedback).toBe(5176);
    expect(p.site).toBe(5391);
    expect(p.fake).toBe(8499);
    expect(p.adminService).toBe(8496);
  });

  it('accepts a base below the default', () => {
    expect(derivePorts('3173').fake).toBe(6499);
  });

  it.each(['abc', '12.5', '-1', '80', '4173x', '0x1000', '65535'])(
    'rejects %s with a clear error',
    (raw) => {
      expect(() => derivePorts(raw)).toThrow(
        /TBI_TEST_PORT_BASE must be a whole number from 1024 to \d+/,
      );
    },
  );
});
