/**
 * The deploy templates (deploy/dev-lab/s8/*.service.in): paths the service manager opens for a
 * unit (environment files, stdout/stderr files) are never inside a directory a sandboxed unit can
 * write, and the runtime unit's command keeps exactly the QEMU arguments it had. Text checks only.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const S8 = join(import.meta.dirname, '..', '..', '..', 'deploy', 'dev-lab', 's8');
const read = (name: string) => readFileSync(join(S8, name), 'utf8');
const settings = (text: string) =>
  text.split('\n').filter((l) => l.length > 0 && !l.startsWith('#'));
const QEMU_UNIT = settings(read('tbi-qemu@.service.in'));
const one = (key: string) => {
  const lines = QEMU_UNIT.filter((l) => l.startsWith(`${key}=`));
  expect(lines, key).toHaveLength(1);
  return lines[0]!.slice(key.length + 1);
};

/** The QEMU command line of the template before the stderr redirect moved into it. */
const QEMU_ARGS =
  '/opt/tbi-runtime/bin/qemu-system-xtensa -L /opt/tbi-runtime/share/qemu -machine esp32 -display none -monitor none -no-reboot -drive file=/session/flash.bin,if=mtd,format=raw -icount shift=3,sleep=off -chardev tbi-serial,id=tbiser -serial chardev:tbiser -device tbi-bridge,syncpath=/session/bridge.sock,tick-us=';

describe('runtime unit template (tbi-qemu@.service.in)', () => {
  it('ExecStart: a shell that execs QEMU with the same arguments, stderr redirected in the view', () => {
    const exec = one('ExecStart');
    const head = "/usr/bin/sh -c 'exec ";
    expect(exec.startsWith(head)).toBe(true);
    // `$$` is systemd's literal `$`: the shell expands the tick from the unit's environment
    expect(exec).toBe(`${head}${QEMU_ARGS}$\${TBI_TICK_US} 2>/session/runtime.stderr'`);
    // no specifier in the command: the instance only reaches the unit through its paths
    expect(exec).not.toContain('%');
  });

  it('stdout and stderr are discarded by the service manager; no stdin setting', () => {
    expect(one('StandardOutput')).toBe('null');
    expect(one('StandardError')).toBe('null');
    expect(QEMU_UNIT.some((l) => l.startsWith('StandardInput'))).toBe(false);
  });

  it('the environment file is in the Session Host state directory, never bound into the view', () => {
    expect(one('EnvironmentFile')).toBe('/var/lib/@N@-runtime/state/runtime-env/%i.env');
    const binds = QEMU_UNIT.filter((l) => /^Bind(ReadOnly)?Paths=/.test(l));
    expect(binds.length).toBeGreaterThan(0);
    for (const b of binds) {
      expect(b).not.toContain('runtime-env');
      expect(b).not.toContain('/state');
    }
  });

  it('uses only the placeholders switch-runtime.sh renders (@N@, @U@, @RUNTIME@)', () => {
    const found = new Set(read('tbi-qemu@.service.in').match(/@[A-Z_]+@/g) ?? []);
    expect([...found].sort()).toEqual(['@N@', '@RUNTIME@', '@U@']);
    expect(read('switch-runtime.sh')).toContain(
      `sed -e "s|@N@|$N|g" -e "s|@U@|$U|g" -e "s|@RUNTIME@|$prefix|g"`,
    );
  });

  it('no `%` specifier but %i in the commands', () => {
    for (const l of QEMU_UNIT.filter((x) => /^Exec[A-Za-z]*=/.test(x)))
      expect(l.replace(/%i/g, '')).not.toContain('%');
  });
});

describe('every template: manager-opened paths are outside sandbox-writable directories', () => {
  const templates = readdirSync(S8).filter((n) => n.endsWith('.service.in'));
  it.each(templates)('%s', (name) => {
    for (const l of settings(read(name))) {
      const opened =
        /^EnvironmentFile=/.test(l) ||
        /^Standard(Output|Error|Input)=(file|append|truncate):/.test(l);
      if (!opened) continue;
      expect(l, l).not.toMatch(/\/sessions\//);
      expect(l, l).not.toMatch(/\/jobs\//);
      expect(l, l).not.toMatch(/\/build-jobs\//);
    }
  });
});

describe('switch-runtime.sh', () => {
  const script = read('switch-runtime.sh');
  it('refuses a template whose EnvironmentFile differs from the installed unit, before any change', () => {
    const refusal = script.indexOf('refused: layout change: use install.sh');
    expect(refusal).toBeGreaterThan(0);
    // after the mutation gate, before the backup and the unit rewrite
    expect(script.indexOf('TBI_ALLOW_SERVICE_MUTATION')).toBeLessThan(refusal);
    expect(refusal).toBeLessThan(script.indexOf('sudo install -d -m 0700 "$backup"'));
    expect(refusal).toBeLessThan(script.indexOf('sudo mv -f "$unit.tmp" "$unit"'));
    expect(script).toContain(`grep '^EnvironmentFile='`);
  });
});
