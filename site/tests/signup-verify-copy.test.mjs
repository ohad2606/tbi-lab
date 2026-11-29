/**
 * BETA-G1 flip-mode site copy: with `signupVerify` the home, alpha, FAQ and accessibility pages describe the
 * email-confirmation sign-up (design/G1-AUTO-VERIFY-COPY-DRAFT.md section 3) and carry the accessibility wording the
 * owner approved on 2026-11-27. Byte identity with the option off is checked in signup-verify.test.mjs. Privacy and
 * consent texts wait for the lawyer and must not change here.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { buildSite } from '../build.mjs';
import { content } from '../content.mjs';
import { VERIFY_TOKEN_TTL_MS } from '../../runtime/admin/signup/verify.ts';
import {
  VERIFY_ADDRESS_GAP_MS,
  VERIFY_ADDRESS_WINDOW_MS,
  VERIFY_PER_ADDRESS,
  VERIFY_PER_RECORD,
} from '../../runtime/admin/signup/verifyState.ts';

const walk = (d) =>
  readdirSync(d)
    .sort()
    .flatMap((n) => {
      const p = join(d, n);
      return statSync(p).isDirectory() ? walk(p) : [p];
    });
const dirs = [];
const build = (o) => {
  dirs.push(mkdtempSync(join(tmpdir(), 'tbi-vf-copy-')));
  return buildSite(dirs.at(-1), o);
};
const html = (o, l, p = '') => readFileSync(join(o, l, p, 'index.html'), 'utf8');
/** What a reader gets: tags removed (block ends become a space), entities decoded, spaces collapsed. */
const read = (h) =>
  h
    .replace(/<\/(?:p|li|h\d|ul|section|div)>/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
const main = (h) => h.match(/<main[^>]*>([\s\S]*)<\/main>/)[1];
const section = (h, id) =>
  [...h.matchAll(/<section>[\s\S]*?<\/section>/g)]
    .map((m) => m[0])
    .find((s) => s.includes(`id="${id}"`));
const successView = (o, l) =>
  html(o, l, 'signup').match(/<section id="su-success" hidden>[\s\S]*?<\/section>/)[0];
const items = (s) => [...s.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => read(m[1]));
const paragraphs = (s) => [...s.matchAll(/<p>([\s\S]*?)<\/p>/g)].map((m) => read(m[1]));

let off;
let on;
beforeAll(() => {
  off = build({ signupEnabled: true });
  on = build({ signupEnabled: true, signupVerify: true });
  return () => dirs.forEach((d) => rmSync(d, { recursive: true, force: true }));
});

const COPY = {
  en: {
    home: 'TBI Lab is in an early access program. It is free and places are limited. Sign up, confirm your email, and you are in. On busy days it may take longer. Read how it works on the Alpha program page.',
    selectionH: 'How you get access',
    selection: [
      'Sending the form is not enough: you also need to confirm your email address. If a confirmation email from us arrives, open the link in it and press the confirm button.',
      'If your confirmation reaches us and we set up your access, we email you when you can sign in.',
      'Places are limited. On busy days it may take longer.',
      'Only accounts that we have activated can sign in to the Lab.',
    ],
    applyH: 'How to sign up',
    apply: [
      'Fill in the sign-up form on this site with the button below, using the email address of your Google account.',
      'Sign up, confirm your email, and you are in. On busy days it may take longer. We will email you when you can sign in.',
    ],
    accessH: 'How do I get access?',
    access:
      'Fill in the sign-up form with the email address of your Google account. You also need to confirm your email address: if a confirmation email from us arrives, open the link in it and press the confirm button. If your confirmation reaches us and we set up your access, we email you when you can sign in. Places are limited, and on busy days it may take longer. Only activated accounts can sign in.',
    noMailH: 'I didn’t get the confirmation email. What can I do?',
    noMail: [
      'Check your spam folder. A confirmation link works for 24 hours.',
      'You can also reload the sign-up page and send the form again with the same address. This does not always send an email: we send a new link only while a sign-up for this address is still waiting for confirmation, at least ten minutes after the last confirmation email, and no more than three confirmation emails to an address in seven days (five in total for one sign-up). A request that comes too soon or over a limit is not necessarily kept for later. On busy days an email may be late or not be sent.',
      'Still no email? Write to us at support@tbi-tech.net.',
    ],
    a11y: [
      'We develop TBI Lab according to the WCAG 2.2 guidelines at level AA. The full check is not yet complete.',
      'Known limitations right now:',
      'Encountered a barrier? Write to support@tbi-tech.net and we will take care of it.',
    ],
    limits: [
      'A screen at least 1024 pixels wide is required.',
      'Testing with a screen reader has not yet been done.',
    ],
    checkedH: 'What was checked on this website',
    notCheckedH: 'What was not checked on this website',
    manual: [
      /reviewed manually/i,
      /Applying does not give access/i,
      /Approved applicants/i,
      /gradually/i,
      /waiting list/i,
      /Google Forms/i,
    ],
  },
  he: {
    home: 'TBI Lab נמצא בתוכנית גישה מוקדמת. זה ללא עלות ומספר המקומות מוגבל. נרשמים, מאשרים את המייל ונכנסים. בימים עמוסים זה עלול לקחת יותר זמן. איך זה עובד מוסבר בעמוד תוכנית אלפא.',
    selectionH: 'איך מקבלים גישה',
    selection: [
      'שליחת הטופס לבדה לא מספיקה: צריך גם לאשר את כתובת המייל. אם יגיע אליכם מאיתנו מייל אישור, פתחו את הקישור שבו ולחצו על כפתור האישור.',
      'אם האישור יגיע אלינו ונפעיל לכם את הגישה, נשלח מייל כשאפשר להיכנס.',
      'מספר המקומות מוגבל. בימים עמוסים זה עלול לקחת יותר זמן.',
      'רק חשבונות שהפעלנו יכולים להיכנס למעבדה.',
    ],
    applyH: 'איך נרשמים',
    apply: [
      'ממלאים את טופס ההרשמה באתר בכפתור שלמטה, עם כתובת המייל של חשבון Google שלכם.',
      'נרשמים, מאשרים את המייל ונכנסים. בימים עמוסים זה עלול לקחת יותר זמן. נשלח מייל כשאפשר להיכנס.',
    ],
    accessH: 'איך מקבלים גישה?',
    access:
      'ממלאים את טופס ההרשמה עם כתובת המייל של חשבון Google שלכם. צריך גם לאשר את כתובת המייל: אם יגיע אליכם מאיתנו מייל אישור, פתחו את הקישור שבו ולחצו על כפתור האישור. אם האישור יגיע אלינו ונפעיל לכם את הגישה, נשלח מייל כשאפשר להיכנס. מספר המקומות מוגבל, ובימים עמוסים זה עלול לקחת יותר זמן. רק חשבונות שהופעלו יכולים להיכנס.',
    noMailH: 'לא קיבלתי את מייל האישור. מה עושים?',
    noMail: [
      'בדקו בתיקיית הספאם. קישור אישור תקף ל-24 שעות.',
      'אפשר גם לטעון מחדש את דף ההרשמה ולשלוח שוב את הטופס עם אותה כתובת. זה לא תמיד מביא לשליחת מייל: אנחנו שולחים קישור חדש רק כל עוד יש לכתובת הזו הרשמה שמחכה לאישור, לפחות עשר דקות אחרי מייל האישור האחרון, ולא יותר משלושה מיילי אישור לכתובת בשבעה ימים (חמישה בסך הכול להרשמה אחת). בקשה שמגיעה מוקדם מדי או מעבר למגבלה לא בהכרח תישמר להמשך. בימים עמוסים מייל עלול להתעכב או לא להישלח.',
      'המייל עדיין לא הגיע? כתבו לנו ל-support@tbi-tech.net.',
    ],
    // Owner directive 2026-11-27 07:40, item 2: verbatim.
    a11y: [
      'אנחנו מפתחים את TBI Lab לפי הנחיות WCAG 2.2 ברמה AA. הבדיקה המלאה עדיין לא הושלמה.',
      'מגבלות ידועות כרגע:',
      'נתקלתם בחסם? כתבו ל-support@tbi-tech.net ונטפל בזה.',
    ],
    limits: ['נדרש מסך ברוחב 1024 פיקסלים לפחות.', 'בדיקה עם קורא מסך עדיין לא בוצעה.'],
    checkedH: 'מה נבדק באתר הזה',
    notCheckedH: 'מה לא נבדק באתר הזה',
    manual: [
      /ידנית/,
      /אינה מקנה גישה/,
      /מי שיאושר/,
      /בהדרגה/,
      /רשימת (ה)?המתנה/,
      /מועמדות/,
      /Google Forms/,
    ],
  },
};
const CHANGED = ['', 'alpha', 'faq', 'accessibility'];
const h2 = (s) => read(s.match(/<h2[^>]*>([\s\S]*?)<\/h2>/)[1]);

describe.each(['he', 'en'])('signupVerify copy: %s', (l) => {
  const c = COPY[l];
  it('accessibility: the description covers the product statement in meta and Open Graph', () => {
    const h = html(on, l, 'accessibility');
    const meta = h.match(/<meta name="description" content="([^"]*)">/)[1];
    expect(meta).toContain('TBI Lab');
    expect(meta).toBe(content[l].signupVerify.descriptions.accessibility);
    expect(h).toContain(`<meta property="og:description" content="${meta}">`);
  });
  it('home: early-access paragraph', () => {
    expect(paragraphs(section(html(on, l), 'status'))).toEqual([c.home]);
  });
  it('alpha: both headings, the access list and the own-form steps', () => {
    const h = html(on, l, 'alpha');
    const sel = section(h, 'selection');
    expect(h2(sel)).toBe(c.selectionH);
    expect(items(sel)).toEqual(c.selection);
    const how = section(h, 'how-to-apply');
    expect(h2(how)).toBe(c.applyH);
    expect(paragraphs(how).slice(0, 2)).toEqual(c.apply);
    expect(how).toContain(`class="btn btn-primary" href="/${l}/signup/"`);
  });
  it('faq: the access answer and the no-email item right after it', () => {
    const h = html(on, l, 'faq');
    for (const [id, head, text] of [
      ['q-access', c.accessH, [c.access]],
      ['q-no-email', c.noMailH, c.noMail],
    ]) {
      const s = section(h, id);
      expect(h2(s)).toBe(head);
      expect(paragraphs(s)).toEqual(text);
    }
    const ids = [...h.matchAll(/<h2 id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids).toEqual([
      'q-free',
      'q-access',
      'q-no-email',
      'q-need',
      'q-board',
      'q-data',
      'q-lang',
    ]);
  });
  it('faq: the 24 hours in the answer is the link validity in the code', () => {
    expect(VERIFY_TOKEN_TTL_MS).toBe(24 * 3_600_000);
  });
  it('accessibility: the approved wording, a real list and a mailto link, in this order', () => {
    const h = html(on, l, 'accessibility');
    const s = section(h, 'statement');
    expect(s).toMatch(/<p>[\s\S]*<\/p>\s*<p>[\s\S]*<\/p>\s*<ul>[\s\S]*<\/ul>\s*<p>[\s\S]*<\/p>/);
    expect(paragraphs(s)).toEqual(c.a11y);
    expect(items(s)).toEqual(c.limits);
    expect(s).toContain(
      '<a href="mailto:support@tbi-tech.net"><span dir="ltr">support@tbi-tech.net</span></a>',
    );
    if (l === 'he')
      for (const t of ['TBI Lab', 'WCAG 2.2', 'AA'])
        expect(s).toContain(`<span dir="ltr" lang="en">${t}</span>`);
    const ids = [...h.matchAll(/<h2 id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids).toEqual(['statement', 'checked', 'not-checked']);
  });
  it('accessibility: the website checks stay, labelled as such; nothing contradicts or claims compliance', () => {
    const h = main(html(on, l, 'accessibility'));
    expect(h2(section(h, 'checked'))).toBe(c.checkedH);
    expect(h2(section(h, 'not-checked'))).toBe(c.notCheckedH);
    for (const id of ['checked', 'not-checked']) {
      const old = section(html(off, l, 'accessibility'), id);
      const body = (s) => s.replace(/<h2[\s\S]*?<\/h2>/, '');
      expect(body(section(h, id))).toBe(body(old));
    }
    expect(read(h)).not.toMatch(/separate product|מוצר נפרד/);
    expect(read(h)).not.toMatch(
      /compl(?:ies|iant|iance)|we (?:meet|conform)|עומדים בתקן|תואם לתקן/i,
    );
  });
  it('no page outside privacy and the sign-up form text still describes manual approval', () => {
    for (const p of [...CHANGED, 'product']) {
      const t = read(html(on, l, p));
      for (const re of c.manual) expect(t, `${p} ${re}`).not.toMatch(re);
    }
  });
});

describe('signupVerify copy: success and no-answer texts', () => {
  it('HE success: we activate the access (the verb of the alpha and FAQ pages)', () => {
    expect(content.he.signupVerify.successP[1]).toContain('נפעיל לכם את הגישה');
    expect(JSON.stringify(content.he)).not.toContain('נפתח לכם גישה');
  });
  it('a request with no answer does not claim the server was not reached', () => {
    for (const l of ['he', 'en']) {
      const { signup, signupVerify: v } = content[l];
      for (const text of [signup.msgNetwork, v.resultNetworkH, v.resultNetworkP, v.resendNetwork])
        expect(text).not.toMatch(/could not reach|לא הצלחנו להתחבר/i);
      expect(v.resendNetwork).toBeTruthy();
    }
  });
  it('the texts for an unclear answer never claim the request was not sent or received', () => {
    for (const l of ['he', 'en']) {
      const { signup, signupVerify: v } = content[l];
      const texts = [signup.summaryUnknownH, signup.msgUnknown, v.resultUnknownH];
      for (const text of [...texts, v.resultUnknownP, v.resendUnknown]) {
        expect(text).toBeTruthy();
        expect(text).not.toMatch(/not (sent|received)|could not|לא (נשלח|התקבלה (הבקשה|האישור))/i);
      }
    }
  });
  it('the sign-up form heading for no answer does not say the request was not sent', () => {
    expect(content.en.signup.summaryNetworkH).toBe('No answer from the server');
    expect(content.he.signup.summaryNetworkH).toBe('אין תשובה מהשרת');
  });
});

/**
 * The server answers a sign-up with success also when it mails nothing (address already confirmed, the gap between
 * mails, the per-address / per-sign-up / daily caps, the mail pause, a failed send), so no text may promise a
 * confirmation email.
 */
describe('signupVerify copy: no text promises a confirmation email', () => {
  const VIEW = {
    en: {
      h: 'We received your details',
      p: [
        'Signing up is complete only after you confirm your email address. If a confirmation email from us arrives, open the link in it and press the confirm button.',
        'If your confirmation reaches us and we set up your access, we email you when you can sign in. We have limited capacity, so on busy days it may take longer.',
        'No email? Check your spam folder. You can also reload this page and send the form again.',
        'Sending the form again does not always send an email: we send a new link only while a sign-up for this address is still waiting for confirmation, at least ten minutes after the last confirmation email, and no more than three confirmation emails to an address in seven days (five in total for one sign-up). A request that comes too soon or over a limit is not necessarily kept for later.',
        'On busy days an email may be late or not be sent. Questions? Write to us at support@tbi-tech.net.',
      ],
      hint: 'During the Alpha you sign in with a Google account, using exactly this address. When we send a confirmation link, it goes to this address.',
    },
    he: {
      h: 'קיבלנו את הפרטים',
      p: [
        'ההרשמה תושלם רק אחרי שתאשרו את כתובת המייל. אם יגיע אליכם מאיתנו מייל אישור, פתחו את הקישור שבו ולחצו על כפתור האישור.',
        'אם האישור יגיע אלינו ונפעיל לכם את הגישה, נשלח מייל כשאפשר להיכנס. הקיבולת שלנו מוגבלת, ולכן בימים עמוסים זה עלול לקחת יותר זמן.',
        'המייל לא הגיע? בדקו בתיקיית הספאם. אפשר גם לטעון את הדף מחדש ולשלוח שוב את הטופס.',
        'שליחה חוזרת של הטופס לא תמיד מביאה לשליחת מייל: אנחנו שולחים קישור חדש רק כל עוד יש לכתובת הזו הרשמה שמחכה לאישור, לפחות עשר דקות אחרי מייל האישור האחרון, ולא יותר משלושה מיילי אישור לכתובת בשבעה ימים (חמישה בסך הכול להרשמה אחת). בקשה שמגיעה מוקדם מדי או מעבר למגבלה לא בהכרח תישמר להמשך.',
        'בימים עמוסים מייל עלול להתעכב או לא להישלח. יש שאלה? כתבו לנו ל-support@tbi-tech.net.',
      ],
      hint: 'ב-Alpha נכנסים עם חשבון Google בלבד, עם הכתובת הזו בדיוק. כשאנחנו שולחים קישור לאישור, הוא נשלח לכתובת הזו.',
    },
  };
  const promises = {
    en: /check your email to confirm|we will send (?:a|an|the) (?:new )?confirmation|we will send a confirmation|link we (?:email|send) you|we will send a confirmation link to it/i,
    he: /בדקו את המייל כדי לאשר|נשלח מייל אישור|נשלח אליה קישור|בקישור שנשלח אליכם|הקישור שנשלח למייל/,
  };

  it.each(['he', 'en'])('%s: the success view says what we know, then what to do if', (l) => {
    const s = successView(on, l);
    expect(h2(s)).toBe(VIEW[l].h);
    expect(s).toContain('<h2 id="su-success-h" tabindex="-1">');
    expect(paragraphs(s)).toEqual(VIEW[l].p);
    expect(s.match(/<p>[\s\S]*?<\/p>/g).at(-1)).toContain('href="mailto:support@tbi-tech.net"');
    expect(read(s)).not.toMatch(promises[l]);
  });

  it.each(['he', 'en'])('%s: the email hint, before sending, in both forms', (l) => {
    const h = html(on, l, 'signup');
    for (const id of ['su-hint-email', 'vf-hint-email']) {
      const hint = h.match(new RegExp(`<p class="hint-text" id="${id}">([\\s\\S]*?)</p>`))[1];
      expect(read(hint), id).toBe(VIEW[l].hint);
    }
  });

  it.each(['he', 'en'])('%s: no changed page or sign-up view carries a promise', (l) => {
    for (const p of [...CHANGED, 'signup'])
      expect(read(main(html(on, l, p))), p || 'home').not.toMatch(promises[l]);
  });
});

/**
 * The public server answers "received" to every well-formed unexpired token: it cannot check the signature, so a
 * forged, used or later rejected token gets no email, and a real one is lost if its marker cannot be written.
 */
describe('signupVerify copy: the received view is true for every "received" answer', () => {
  const RECEIVED = {
    en: {
      h: 'We received your request to confirm',
      p: 'This does not yet mean that your address is confirmed. We email you when you can sign in only if the link is valid, a sign-up is waiting for it and we set up your access. This can take a while, and an email may be late or not be sent. No email? Write to us at support@tbi-tech.net.',
    },
    he: {
      h: 'קיבלנו את הבקשה לאשר את הכתובת',
      p: 'זה עדיין לא אומר שהכתובת אומתה. נשלח מייל כשאפשר להיכנס רק אם הקישור תקף, יש הרשמה שמחכה לו ונפעיל לכם את הגישה. זה עלול לקחת זמן, ומייל עלול להתעכב או לא להישלח. המייל לא הגיע? כתבו לנו ל-support@tbi-tech.net.',
    },
  };
  /** The one element the client script copies for this key. */
  const element = (h, key) => {
    const found = [...h.matchAll(new RegExp(`^<span data-vf="${key}">(.*)</span>$`, 'gm'))].map(
      (m) => m[1],
    );
    expect(found, key).toHaveLength(1);
    return found[0];
  };

  it.each(['he', 'en'])('%s: exact heading and text, with the support link', (l) => {
    const h = html(on, l, 'signup');
    expect(read(element(h, 'resultReceivedH'))).toBe(RECEIVED[l].h);
    const p = element(h, 'resultReceivedP');
    expect(read(p)).toBe(RECEIVED[l].p);
    expect(p).toContain('href="mailto:support@tbi-tech.net"');
  });
});

describe('signupVerify copy: scope', () => {
  it('changes exactly the home, alpha, FAQ, accessibility and sign-up pages and the module', () => {
    const changed = walk(on)
      .map((f) => relative(on, f))
      .filter((f) => !readFileSync(join(on, f)).equals(readFileSync(join(off, f))));
    expect(changed.sort()).toEqual(
      [
        'assets/signup.mjs',
        ...['he', 'en'].flatMap((l) => [...CHANGED, 'signup'].map((p) => join(l, p, 'index.html'))),
      ].sort(),
    );
  });
  it('privacy pages and the in-form privacy and consent text are untouched (lawyer, G4)', () => {
    for (const l of ['he', 'en']) {
      expect(html(on, l, 'privacy')).toBe(html(off, l, 'privacy'));
      const legal = (h) => h.match(/<h2 class="small-h">[\s\S]*?<p><button type="submit"/)[0];
      expect(legal(html(on, l, 'signup'))).toBe(legal(html(off, l, 'signup')));
    }
  });
  it('the --signup-verify preview shows the same site as the flip (no Google Forms mixed in)', () => {
    const preview = build({ signupPreview: true, signupVerify: true });
    const files = walk(on).map((f) => relative(on, f));
    expect(walk(preview).map((f) => relative(preview, f))).toEqual(files);
    for (const f of files)
      expect(readFileSync(join(preview, f)).equals(readFileSync(join(on, f))), f).toBe(true);
  });
  it('every section override points at a section that exists (HE and EN)', () => {
    for (const l of ['he', 'en'])
      for (const [page, patch] of Object.entries(content[l].signupVerify.pages)) {
        const ids = content[l].pages[page].sections.map((s) => s.id);
        for (const id of Object.keys(patch)) expect(ids, `${l}/${page}`).toContain(id);
      }
  });
});

describe('asking for a new link: the limits are said where the person asks', () => {
  const exact = {
    en: 'we send a new link only while a sign-up for this address is still waiting for confirmation, at least ten minutes after the last confirmation email, and no more than three confirmation emails to an address in seven days (five in total for one sign-up).',
    he: 'אנחנו שולחים קישור חדש רק כל עוד יש לכתובת הזו הרשמה שמחכה לאישור, לפחות עשר דקות אחרי מייל האישור האחרון, ולא יותר משלושה מיילי אישור לכתובת בשבעה ימים (חמישה בסך הכול להרשמה אחת).',
  };
  it('the numbers in the words are the server limits', () => {
    expect([
      VERIFY_ADDRESS_GAP_MS / 60_000,
      VERIFY_PER_ADDRESS,
      VERIFY_ADDRESS_WINDOW_MS / 86_400_000,
      VERIFY_PER_RECORD,
    ]).toEqual([10, 3, 7, 5]);
  });
  const noPromise = { en: /we will send/i, he: /נשלח אליה/ };
  const notAlways = { en: 'does not always send an email', he: 'לא תמיד מביא' };

  it.each(['he', 'en'])('%s: the form note and the answer state them and promise no mail', (l) => {
    const v = content[l].signupVerify;
    for (const text of [v.resendNote, v.resultSentP]) {
      expect(text.toLowerCase()).toContain(exact[l].toLowerCase());
      expect(text).not.toMatch(noPromise[l]);
    }
    for (const text of [v.resendHelp, v.resultSentP])
      expect(text).toContain('support@tbi-tech.net');
  });

  it.each(['he', 'en'])(
    '%s: "send the form again" states the same limits and the support address',
    (l) => {
      const success = content[l].signupVerify.successP.slice(2).join(' ');
      const faqPage = content[l].signupVerify.pages.faq;
      const faq = faqPage['q-access'].next.find((s) => s.id === 'q-no-email').p;
      for (const text of [success, faq.join(' ')]) {
        expect(text.toLowerCase()).toContain(exact[l].toLowerCase());
        expect(text).toContain(notAlways[l]);
        expect(text).toContain('support@tbi-tech.net');
        expect(text).not.toMatch(noPromise[l]);
      }
      // Scoped: the resend form on the same page carries the same limits.
      expect(read(successView(on, l)).toLowerCase()).toContain(exact[l].toLowerCase());
      expect(section(html(on, l, 'faq'), 'q-no-email')).toContain(
        'href="mailto:support@tbi-tech.net"',
      );
    },
  );

  it.each(['he', 'en'])('%s: the note is inside the resend form and describes its button', (l) => {
    const h = html(on, l, 'signup');
    const form = h.match(/<form id="vf-resend"[\s\S]*?<\/form>/)[0];
    expect(form).toMatch(/<p class="hint-text" id="vf-resend-note">/);
    expect(form.indexOf('id="vf-resend-note"')).toBeLessThan(form.indexOf('id="vf-resend-button"'));
    expect(form).toMatch(/id="vf-resend-button"[^>]*aria-describedby="vf-resend-note"/);
    // The support sentence stays readable on the page but outside the button's description.
    const note = form.match(/<p class="hint-text" id="vf-resend-note">[\s\S]*?<\/p>/)[0];
    expect(note).not.toContain('mailto:');
    expect(form.match(/<p class="hint-text" id="vf-resend-help">[\s\S]*?<\/p>/)[0]).toContain(
      'href="mailto:support@tbi-tech.net"',
    );
  });
});
