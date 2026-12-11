/**
 * PLAN-UNO Phase 7 S1 acceptance (dev server, VITE_UNO_DEV=1), keyboard only, EN and HE:
 * open the Uno bench, Run: the L LED blinks about every 0.5 s and the status says "Running"; Stop
 * freezes it and says "Stopped"; Reset then Run restarts from off. The polite live region speaks each
 * state change once (never per LED edge); the LED has a text alternative; targets are >= 24 px; no
 * horizontal scroll at 320 CSS px; the bench makes no request to a server of ours.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';

const axeSource = readFileSync(
  createRequire(import.meta.url).resolve('axe-core/axe.min.js'),
  'utf8',
);

const T = {
  en: {
    run: 'Running',
    stop: 'Stopped',
    reset: 'Reset. The board is at power-on.',
    on: 'on',
    off: 'off',
  },
  he: {
    run: 'פועל',
    stop: 'נעצר',
    reset: 'בוצע איפוס. הלוח במצב הדלקה ראשוני.',
    on: 'דולק',
    off: 'כבוי',
  },
} as const;

async function tabTo(page: Page, testId: string, max = 80) {
  for (let i = 0; i < max; i++) {
    if ((await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))) === testId)
      return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`could not reach ${testId} by Tab`);
}
const led = (page: Page) => page.getByTestId('uno-led');
const focused = (page: Page) =>
  page.evaluate(() => document.activeElement?.getAttribute('data-testid'));

/** LED states seen over `ms`, polled in the page (no per-poll round trip). */
async function sample(page: Page, ms: number): Promise<string[]> {
  return page.evaluate(
    (n) =>
      new Promise<string[]>((resolve) => {
        const seen: string[] = [];
        const t0 = performance.now();
        const id = setInterval(() => {
          const v = document.querySelector('[data-testid=uno-led]')?.getAttribute('data-on') ?? '?';
          if (seen[seen.length - 1] !== v) seen.push(v);
          if (performance.now() - t0 > n) {
            clearInterval(id);
            resolve(seen);
          }
        }, 20);
      }),
    ms,
  );
}

for (const lang of ['en', 'he'] as const) {
  test(`Run, Stop, Reset by keyboard, ${lang}`, async ({ page }) => {
    const requests: string[] = [];
    page.on('request', (r) => requests.push(r.url()));
    await page.goto('/');
    if (lang === 'he') await page.getByTestId('language-select').selectOption('he');
    const say = T[lang];
    // Record every live-region text (a MutationObserver sees repeats the DOM state would hide).
    await page.evaluate(() => {
      (window as any).__said = [];
      new MutationObserver(() => {
        const el = document.querySelector('[data-testid=uno-announce]');
        const text = el?.textContent?.trim();
        if (text) (window as any).__said.push(text);
      }).observe(document.body, { childList: true, subtree: true, characterData: true });
    });

    await tabTo(page, 'uno-dev-open');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('uno-dev-heading')).toBeFocused();
    await tabTo(page, 'uno-run'); // the program chooser comes first (its own test below)
    await expect(page.getByTestId('uno-status')).toHaveAttribute('data-status', 'stopped');

    await page.keyboard.press('Enter'); // Run
    await expect(page.getByTestId('uno-status')).toHaveText(say.run, { timeout: 15_000 });
    expect(await focused(page)).toBe('uno-run'); // focus is not lost when Run becomes unavailable
    const seen = await sample(page, 4500);
    expect(seen.filter((v) => v === '1').length, `blink: ${seen}`).toBeGreaterThanOrEqual(1);
    expect(seen.length, `blink: ${seen}`).toBeGreaterThanOrEqual(3);
    // The text alternative follows the LED, in the interface language.
    await expect(page.getByTestId('uno-led-text')).toContainText(/./);

    await page.keyboard.press('Tab');
    expect(await focused(page)).toBe('uno-stop');
    await page.keyboard.press('Enter'); // Stop
    await expect(page.getByTestId('uno-status')).toHaveText(say.stop);
    expect(await focused(page)).toBe('uno-stop');
    const frozen = await sample(page, 1500);
    expect(frozen, 'frozen after Stop').toHaveLength(1);

    await page.keyboard.press('Tab');
    expect(await focused(page)).toBe('uno-reset');
    await page.keyboard.press('Enter'); // Reset
    await expect(led(page)).toHaveAttribute('data-on', '0');
    await expect(page.getByTestId('uno-led-text')).toContainText(say.off);
    await expect(page.getByTestId('uno-announce')).toHaveText(say.reset);

    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Shift+Tab');
    expect(await focused(page)).toBe('uno-run');
    await page.keyboard.press('Enter'); // Run again, from off
    await expect(page.getByTestId('uno-status')).toHaveText(say.run, { timeout: 15_000 });
    const again = await sample(page, 4500);
    expect(again.length, `blink again: ${again}`).toBeGreaterThanOrEqual(3);

    // One announcement per state change: no LED edge text, no repeats of "Running".
    const said: string[] = await page.evaluate(() => (window as any).__said);
    // Messages of one frame are joined ("Starting. Running", useAnnounce): split them back to events.
    const unique = said
      .filter((s, i) => s !== said[i - 1])
      .flatMap((s) => s.split(/(?<=[^.]) ?\. /).map((x) => x.trim()));
    expect(unique.filter((s) => s === say.run)).toHaveLength(2); // two Runs
    expect(unique.every((s) => !/^L:/.test(s))).toBe(true);
    expect(unique.length).toBeLessThanOrEqual(8);

    // Targets >= 24 px; the bench makes no request beyond the dev server's own files.
    for (const id of ['uno-run', 'uno-stop', 'uno-reset']) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box!.width).toBeGreaterThanOrEqual(24);
      expect(box!.height).toBeGreaterThanOrEqual(24);
    }
    const foreign = requests.filter((u) => {
      const x = new URL(u);
      return (
        x.origin !== new URL(page.url()).origin ||
        /^\/(runtime|build|assist|admin-api|oauth2)/.test(x.pathname)
      );
    });
    expect(foreign).toEqual([]);
  });
}

test('320 CSS px: the bench reflows without horizontal scroll', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await tabTo(page, 'uno-dev-open');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('uno-dev')).toBeVisible();
  // The bench itself reflows into 320 px (the library page around it has its own layout rules).
  const fits = await page.getByTestId('uno-dev').evaluate((el) => ({
    inner: el.scrollWidth - el.clientWidth,
    right: el.getBoundingClientRect().right,
  }));
  expect(fits.inner).toBeLessThanOrEqual(0);
  expect(fits.right).toBeLessThanOrEqual(320);
});

// Phase 7 S1b: a run-stopping fault is an assertive alert (not the polite region), in both languages,
// and Reset speaks only its own message.
const FAULT = {
  en: { text: /damaged line/, reset: 'Reset. The board is at power-on.' },
  he: { text: /שורה פגומה/, reset: 'בוצע איפוס. הלוח במצב הדלקה ראשוני.' },
} as const;
for (const lang of ['en', 'he'] as const) {
  test(`a fault is announced as an alert, Reset speaks once, ${lang}`, async ({ page }) => {
    await page.route('**/blink.hex*', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        body: 'export default "this is not a hex file\\n";',
      }),
    );
    await page.goto('/');
    if (lang === 'he') await page.getByTestId('language-select').selectOption('he');
    await page.evaluate(() => {
      (window as any).__said = [];
      new MutationObserver(() => {
        const text = document.querySelector('[data-testid=uno-announce]')?.textContent?.trim();
        if (text) (window as any).__said.push(text);
      }).observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    await tabTo(page, 'uno-dev-open');
    await page.keyboard.press('Enter');
    await page.getByTestId('uno-run').focus();
    await page.keyboard.press('Enter');
    // ONE persistent alert container (never re-mounted): the fault text lands in it.
    const status = page.getByTestId('uno-fault');
    await expect(status).toHaveAttribute('role', 'alert');
    await expect(status).toHaveText(FAULT[lang].text, { timeout: 15_000 });
    expect(await focused(page)).toBe('uno-run');
    // The polite region did not repeat the fault.
    const said: string[] = await page.evaluate(() => (window as any).__said);
    expect(said.filter((s) => FAULT[lang].text.test(s))).toEqual([]);
    // Non-fault status is not an alert.
    const before = said.length;
    await page.getByTestId('uno-reset').focus();
    await page.keyboard.press('Enter');
    await expect(status).toHaveText('');
    await expect(page.getByTestId('uno-announce')).toHaveText(FAULT[lang].reset);
    const after: string[] = await page.evaluate(() => (window as any).__said);
    expect(after.slice(before).filter((s, i, a) => s !== a[i - 1])).toEqual([FAULT[lang].reset]);
  });
}

// Phase 7 S3 part 1: program chooser and serial monitor, keyboard only, EN and HE.
const S = {
  en: {
    changedStopped: 'Program changed to Blink. The run was stopped. Press Run.',
    baud: /9600/,
    sent: /Sent: .?A.?\s*$/,
    cleared: 'Serial monitor cleared.',
    nothing: 'Nothing to send: type some text first.',
    spoken: /^Serial: /,
  },
  he: {
    changedStopped: 'התוכנית הוחלפה להבהוב. ההרצה נעצרה. לחצו על „הרצה”.',
    baud: /9600/,
    sent: /נשלח: .?A.?\s*$/,
    cleared: 'הצג הטורי נוקה.',
    nothing: 'אין מה לשלוח: כתבו קודם טקסט.',
    spoken: /^טורי: /,
  },
} as const;
for (const lang of ['en', 'he'] as const) {
  test(`Hello Serial: chooser, monitor, send and reading aloud by keyboard, ${lang}`, async ({
    page,
  }) => {
    const say = S[lang];
    await page.goto('/');
    if (lang === 'he') await page.getByTestId('language-select').selectOption('he');
    await page.evaluate(() => {
      (window as any).__said = [];
      new MutationObserver(() => {
        for (const id of ['uno-announce', 'uno-serial-announce', 'uno-serial-speech']) {
          const text = document.querySelector(`[data-testid=${id}]`)?.textContent?.trim();
          if (text) (window as any).__said.push(text);
        }
      }).observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    await tabTo(page, 'uno-dev-open');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('uno-dev-heading')).toBeFocused();
    await page.keyboard.press('Tab');
    expect(await focused(page)).toBe('uno-program-blink');
    await page.keyboard.press('ArrowDown'); // radio group: arrows choose
    await expect(page.getByTestId('uno-program-hello')).toBeChecked();
    expect(await focused(page)).toBe('uno-program-hello');
    await tabTo(page, 'uno-run');
    await page.keyboard.press('Enter');
    const log = page.getByTestId('uno-serial-log');
    await expect(log).toContainText('ready', { timeout: 15_000 });
    await expect(page.getByTestId('uno-serial-baud')).toContainText(say.baud);
    // The log is readable by moving into it, and is not a live region by default.
    await expect(log).toHaveAttribute('aria-live', 'off');
    await expect(page.getByTestId('uno-serial-speak')).toHaveAttribute('aria-pressed', 'false');
    await expect(log).toContainText(/t \d+ \d+/, { timeout: 5_000 }); // the 1 s time line

    // Send a character with the keyboard: the sketch answers "got A".
    await tabTo(page, 'uno-serial-input');
    await page.keyboard.press('Enter'); // empty field: said, not silent
    await expect(page.getByTestId('uno-serial-announce')).toHaveText(say.nothing);
    await page.keyboard.type('A');
    await page.keyboard.press('Enter');
    await expect(log).toContainText('got A', { timeout: 5_000 });
    expect(await focused(page)).toBe('uno-serial-input'); // focus stays in the field
    await expect(page.getByTestId('uno-serial-announce')).toHaveText(say.sent);

    // Reading aloud: off until switched on, then at most one message per second.
    let said: string[] = await page.evaluate(() => (window as any).__said);
    expect(said.filter((x) => say.spoken.test(x))).toEqual([]);
    await page.getByTestId('uno-serial-speak').focus();
    await page.keyboard.press('Space');
    await expect(page.getByTestId('uno-serial-speak')).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(3500);
    said = await page.evaluate(() => (window as any).__said);
    // The observer fires for each DOM write of one message: count messages, not mutations.
    const spoken = said.filter((x) => say.spoken.test(x)).filter((x, i, a) => x !== a[i - 1]);
    expect(spoken.length).toBeGreaterThanOrEqual(1);
    expect(spoken.length).toBeLessThanOrEqual(4);
    await page.keyboard.press('Space');
    await expect(page.getByTestId('uno-serial-speak')).toHaveAttribute('aria-pressed', 'false');

    // Clear: focus stays on the Clear button.
    await page.getByTestId('uno-serial-clear').focus();
    await page.keyboard.press('Enter');
    expect(await focused(page)).toBe('uno-serial-clear');
    await expect(page.getByTestId('uno-serial-announce')).toHaveText(say.cleared);

    // Changing the program while it runs stops it and says so; focus stays on the radio.
    await page.getByTestId('uno-program-hello').focus();
    await page.keyboard.press('ArrowUp');
    await expect(page.getByTestId('uno-program-blink')).toBeChecked();
    await expect(page.getByTestId('uno-status')).toHaveAttribute('data-status', 'stopped');
    await expect(page.getByTestId('uno-announce')).toHaveText(say.changedStopped);
    expect(await focused(page)).toBe('uno-program-blink');

    const radio = await page.getByTestId('uno-program-blink').boundingBox();
    expect(radio!.width).toBeGreaterThanOrEqual(24);
    expect(radio!.height).toBeGreaterThanOrEqual(24);
    // Read-aloud text has its own region, apart from "Sent"/"Cleared".
    await expect(page.getByTestId('uno-serial-speech')).toHaveAttribute('aria-live', 'polite');
    for (const id of ['uno-serial-speak', 'uno-serial-send', 'uno-serial-clear']) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box!.width).toBeGreaterThanOrEqual(24);
      expect(box!.height).toBeGreaterThanOrEqual(24);
    }
  });
}

// Phase 7 S3 part 2: potentiometer slider on A0 with analog_serial, keyboard only, EN and HE.
const P = {
  en: { valuetext: (v: string) => `${v} volts`, label: /Potentiometer on .?A0/ },
  he: { valuetext: (v: string) => `${v} וולט`, label: /פוטנציומטר על .?A0/ },
} as const;
for (const lang of ['en', 'he'] as const) {
  test(`Potentiometer slider moves what the Uno reads, keyboard only, ${lang}`, async ({
    page,
  }) => {
    const say = P[lang];
    await page.goto('/');
    if (lang === 'he') await page.getByTestId('language-select').selectOption('he');
    await tabTo(page, 'uno-dev-open');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('uno-dev-heading')).toBeFocused();
    // The slider is hidden for programs that read no analog pin.
    await expect(page.getByTestId('uno-pot')).toHaveCount(0);
    await page.getByTestId('uno-program-analog_serial').focus();
    await page.keyboard.press('Space');
    await expect(page.getByTestId('uno-program-analog_serial')).toBeChecked();
    const pot = page.getByTestId('uno-pot');
    await expect(pot).toBeVisible();
    await expect(pot).toHaveAccessibleName(say.label);
    await expect(pot).toHaveAttribute('aria-valuetext', say.valuetext('2.5'));
    await expect(page.getByTestId('uno-pot-readout')).toContainText('512');

    // The value never reaches a live region while it is moved.
    await page.evaluate(() => {
      (window as any).__said = [];
      new MutationObserver(() => {
        for (const el of document.querySelectorAll('[aria-live], [role=status], [role=alert]')) {
          if (el.closest('[data-testid=uno-pot-box]')) (window as any).__said.push('POT-LIVE');
        }
      }).observe(document.body, { childList: true, subtree: true, characterData: true });
    });

    await tabTo(page, 'uno-run');
    await page.keyboard.press('Enter');
    const log = page.getByTestId('uno-serial-log');
    /** The newest complete "<A0> <A3> <us>" line in the monitor. */
    const lastA0 = async () => {
      const text = (await log.innerText()).trim().split('\n');
      for (let i = text.length - 2; i >= 0; i--) {
        const m = /^(\d+) (\d+) \d+$/.exec(text[i]!.trim());
        if (m) return { a0: Number(m[1]), a3: Number(m[2]) };
      }
      return null;
    };
    await expect.poll(lastA0, { timeout: 15_000 }).not.toBeNull();
    expect(Math.abs((await lastA0())!.a0 - 512)).toBeLessThanOrEqual(1);
    expect((await lastA0())!.a3).toBe(1023);

    // Keyboard: Home, End, arrows and Page keys. Focus returns to the slider by Shift+Tab path.
    await pot.focus();
    await expect(pot).toBeFocused();
    const outline = await pot.evaluate((el) => getComputedStyle(el).outlineWidth);
    expect(parseFloat(outline)).toBeGreaterThanOrEqual(2);
    const reads = async (volts: string, count: number) => {
      await expect(pot).toHaveAttribute('aria-valuetext', say.valuetext(volts));
      await expect
        .poll(async () => Math.abs(((await lastA0())?.a0 ?? -99) - count), { timeout: 5_000 })
        .toBeLessThanOrEqual(1);
    };
    await page.keyboard.press('Home');
    await reads('0.0', 0);
    await page.keyboard.press('End');
    await reads('5.0', 1023);
    await page.keyboard.press('ArrowLeft'); // one step down: 4.9 V
    await reads('4.9', 1003);
    await page.keyboard.press('PageDown'); // 0.5 V
    await reads('4.4', 900);
    await page.keyboard.press('PageUp');
    await reads('4.9', 1003);
    for (let i = 0; i < 24; i++) await page.keyboard.press('ArrowLeft');
    await reads('2.5', 512);
    expect(await page.evaluate(() => (window as any).__said)).toEqual([]);

    // Size and reflow: 24 CSS px tall, no horizontal scroll at 320 px.
    const box = await pot.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(24);
    await page.setViewportSize({ width: 320, height: 800 });
    const overflow = await page
      .getByTestId('uno-dev')
      .evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

for (const lang of ['en', 'he'] as const) {
  test(`axe finds no violation on the Uno bench with the pot slider, ${lang}`, async ({ page }) => {
    await page.goto('/');
    if (lang === 'he') await page.getByTestId('language-select').selectOption('he');
    await tabTo(page, 'uno-dev-open');
    await page.keyboard.press('Enter');
    await page.getByTestId('uno-program-analog_serial').focus();
    await page.keyboard.press('Space');
    await expect(page.getByTestId('uno-pot')).toBeVisible();
    await page.evaluate(axeSource);
    const found = await page.evaluate(async () => {
      const r = await (window as any).axe.run(document.querySelector('[data-testid=uno-dev]'), {
        runOnly: {
          type: 'tag',
          values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
        },
      });
      return r.violations.flatMap((v: any) =>
        v.nodes.map((n: any) => `${v.id}: ${n.target.join(' ')}`),
      );
    });
    expect(found).toEqual([]);
  });
}

// Phase 7 S3 follow-up: typed input the board did not get is shown and said (never silent), EN and HE.
// The real board drains typed bytes faster than a page can type them, and the stopped case only arises
// from a start/stop race (the field itself refuses to send while stopped), so the worker's own message
// `serialInputDropped` is posted to the real Worker object the page created; everything from there on
// (run host, monitor, live region) is the real code. The counter model is unit-tested.
const D = {
  en: {
    stopped: /^\u2066?12\u2069? bytes were not delivered: the board was not running\.$/,
    full: /\u2066?3000\u2069? bytes were not delivered: the board's input buffer was full \(\u20664096\u2069 bytes\)\./,
  },
  he: {
    stopped: /^\u2066?12\u2069? בתים לא נמסרו ללוח: הלוח לא היה פעיל\.$/,
    full: /\u2066?3000\u2069? בתים לא נמסרו ללוח: מאגר הקלט של הלוח היה מלא/,
  },
} as const;
for (const lang of ['en', 'he'] as const) {
  test(`input the board did not receive is shown and spoken at most once a second, ${lang}`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const Real = Worker;
      (window as any).__workers = [];
      (window as any).Worker = class extends Real {
        constructor(url: string | URL, opts?: WorkerOptions) {
          super(url, opts);
          (window as any).__workers.push(this);
        }
      };
    });
    await page.goto('/');
    if (lang === 'he') await page.getByTestId('language-select').selectOption('he');
    await page.evaluate(() => {
      (window as any).__said = [];
      new MutationObserver(() => {
        const text = document
          .querySelector('[data-testid=uno-serial-drop-announce]')
          ?.textContent?.trim();
        if (text) (window as any).__said.push(text);
      }).observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    const post = (stopped: number, overflow: number) =>
      page.evaluate(
        ([s, o]) => {
          const w = (window as any).__workers.at(-1) as Worker;
          w.dispatchEvent(
            new MessageEvent('message', {
              data: { type: 'serialInputDropped', stopped: s, overflow: o, timeNs: 1 },
            }),
          );
        },
        [stopped, overflow],
      );
    await tabTo(page, 'uno-dev-open');
    await page.keyboard.press('Enter');
    await tabTo(page, 'uno-run');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('uno-stop')).toBeEnabled();
    // The run's worker can start a moment after Stop is enabled (CI run 48720535946, he): wait for it.
    await expect
      .poll(() => page.evaluate(() => ((window as any).__workers as Worker[]).length))
      .toBeGreaterThan(0);
    const notice = page.getByTestId('uno-serial-notdelivered');
    await expect(notice).toHaveCount(0); // zero: nothing shown
    await tabTo(page, 'uno-serial-input');

    await post(12, 0);
    await expect(notice).toHaveText(D[lang].stopped);
    await expect
      .poll(() => page.evaluate(() => (window as any).__said as string[]))
      .toContainEqual(expect.stringMatching(D[lang].stopped));
    expect(await focused(page)).toBe('uno-serial-input'); // focus never moves by itself

    // A paste that overflows again and again: the sentence follows, the speech is throttled.
    const t0 = Date.now();
    for (let i = 1; i <= 12; i++) {
      await post(12, i * 250);
      await page.waitForTimeout(200);
    }
    const secs = (Date.now() - t0) / 1000;
    await expect(notice).toContainText(D[lang].full);
    const said = await page.evaluate(() => (window as any).__said as string[]);
    const spoken = said.filter((x) => /\d/.test(x)).filter((x, i, a) => x !== a[i - 1]);
    expect(spoken.length).toBeGreaterThanOrEqual(1);
    expect(spoken.length).toBeLessThanOrEqual(Math.ceil(secs) + 1);
    await expect(page.getByTestId('uno-serial-drop-announce')).toHaveAttribute(
      'aria-live',
      'polite',
    );
    // Its own region (not the read-aloud one), and the input's description includes the notice.
    await expect(page.getByTestId('uno-serial-speech')).toHaveText('');
    await expect(page.getByTestId('uno-serial-input')).toHaveAttribute(
      'aria-describedby',
      'uno-serial-send-hint uno-serial-notdelivered',
    );

    // axe with the notice on screen.
    await page.evaluate(axeSource);
    const found = await page.evaluate(async () => {
      const r = await (window as any).axe.run(document.querySelector('[data-testid=uno-dev]'), {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
      });
      return r.violations.flatMap((v: any) =>
        v.nodes.map((n: any) => `${v.id}: ${n.target.join(' ')}`),
      );
    });
    expect(found).toEqual([]);

    // Readable after Stop; a new Run clears the counts.
    await page.getByTestId('uno-stop').click();
    await expect(notice).toBeVisible();
    await page.getByTestId('uno-run').click();
    await expect(notice).toHaveCount(0);
  });
}

// Phase 7 S3 part 3: servo_sweep. The horn text follows the angle, the live region speaks it at most once a
// second and never repeats an unchanged angle, and Stop clears it. Keyboard only, EN and HE.
const SV = {
  en: { angle: /^Servo: ⁦?\d+⁩? degrees$/, idle: 'Servo: not running' },
  he: { angle: /^סרוו: ⁦?\d+⁩? מעלות$/, idle: 'סרוו: לא פועל' },
} as const;
for (const lang of ['en', 'he'] as const) {
  test(`servo_sweep: angle text changes, spoken sparingly, Stop clears it, ${lang}`, async ({
    page,
  }) => {
    await page.goto('/');
    if (lang === 'he') await page.getByTestId('language-select').selectOption('he');
    await page.evaluate(() => {
      (window as any).__said = [];
      new MutationObserver(() => {
        const text = document.querySelector('[data-testid=uno-announce]')?.textContent?.trim();
        if (text) (window as any).__said.push([performance.now(), text]);
      }).observe(document.body, { childList: true, subtree: true, characterData: true });
      (window as any).__texts = [];
      setInterval(() => {
        const text = document.querySelector('[data-testid=uno-servo-text]')?.textContent ?? '';
        const a = (window as any).__texts;
        if (text && a[a.length - 1] !== text) a.push(text);
      }, 20);
    });
    await tabTo(page, 'uno-dev-open');
    await page.keyboard.press('Enter');
    await page.getByTestId('uno-program-servo_sweep').focus();
    await page.keyboard.press('Space');
    await expect(page.getByTestId('uno-servo-text')).toHaveText(SV[lang].idle);
    await tabTo(page, 'uno-run');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('uno-servo-text')).toHaveText(SV[lang].angle, {
      timeout: 15_000,
    });
    // Let the 0.8 s sweep and a couple of seconds of holding pass.
    await page.waitForTimeout(3500);
    const texts: string[] = await page.evaluate(() => (window as any).__texts);
    const angles = texts.filter((x) => SV[lang].angle.test(x));
    expect(new Set(angles).size, `angle texts: ${texts}`).toBeGreaterThanOrEqual(2);
    // The drawing follows the text: the horn carries the same number.
    const deg = await page.getByTestId('uno-servo-horn').getAttribute('data-deg');
    expect(await page.getByTestId('uno-servo-text').textContent()).toContain(deg!);

    const said: [number, string][] = await page.evaluate(() => (window as any).__said);
    const servoSaid = said.filter(([, x]) => SV[lang].angle.test(x));
    expect(servoSaid.length).toBeGreaterThanOrEqual(1);
    for (let i = 1; i < servoSaid.length; i++) {
      expect(
        servoSaid[i]![0] - servoSaid[i - 1]![0],
        'at most one a second',
      ).toBeGreaterThanOrEqual(900);
      expect(servoSaid[i]![1].trim(), 'no repeat of an unchanged angle').not.toBe(
        servoSaid[i - 1]![1].trim(),
      );
    }

    await page.getByTestId('uno-stop').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('uno-servo-text')).toHaveText(SV[lang].idle);
    expect(await focused(page)).toBe('uno-stop');
  });

  test(`axe finds no violation on the Uno bench with the servo, ${lang}`, async ({ page }) => {
    await page.goto('/');
    if (lang === 'he') await page.getByTestId('language-select').selectOption('he');
    await tabTo(page, 'uno-dev-open');
    await page.keyboard.press('Enter');
    await page.getByTestId('uno-program-servo_sweep').focus();
    await page.keyboard.press('Space');
    await expect(page.getByTestId('uno-servo-box')).toBeVisible();
    await page.evaluate(axeSource);
    const found = await page.evaluate(async () => {
      const r = await (window as any).axe.run(document.querySelector('[data-testid=uno-dev]'), {
        runOnly: {
          type: 'tag',
          values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
        },
      });
      return r.violations.flatMap((v: any) =>
        v.nodes.map((n: any) => `${v.id}: ${n.target.join(' ')}`),
      );
    });
    expect(found).toEqual([]);
  });
}
