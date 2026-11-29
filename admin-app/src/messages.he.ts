import type { ConsoleMessageKey } from './messages.en.js';

/** TBI Lab Admin's own Hebrew texts, typed against the English key set. */
export const consoleHe: Record<ConsoleMessageKey, string> = {
  'console.appName': 'TBI Lab Admin',
  'console.skip': 'דילוג לתוכן',
  'console.nav.label': 'אזורים',
  'console.nav.today': 'היום',
  'console.nav.testers': 'בודקים',
  'console.nav.add': 'הוספת בודק/ת',
  'console.nav.feedback': 'משוב',
  'console.nav.activity': 'יומן שינויים',
  'console.nav.settings': 'הגדרות',
  'console.nav.more': 'עוד',
  'console.refresh': 'רענון',
  'console.back': 'חזור',

  'console.access.signedOut.title': 'אינך מחובר/ת',
  'console.access.signedOut.text': 'פג תוקף הכניסה, או שעדיין לא נכנסת.',
  'console.access.signIn': 'כניסה מחדש',
  'console.access.forbidden.title': 'אין גישה',
  'console.access.forbidden.text':
    'חשבון Google זה אינו יכול להשתמש ב-TBI Lab Admin. אפשר להתנתק ולהיכנס בחשבון אחר.',
  'console.access.signOut': 'התנתקות',

  'console.today.heading': 'היום',
  'console.today.capacity': 'סימולציות פעילות עכשיו',
  'console.today.testers': 'מקומות לבודקים',
  'console.today.active': 'בודקים פעילים היום',
  'console.today.usageHeading': 'פעילות היום',
  'console.today.unmatched': 'כולל פעילות של חשבונות שאינם ברשימה.',
  'console.today.updated': 'השימוש נספר עד {time}.',
  'console.today.feedback': 'משוב',
  'console.today.unread': '{unread} חדשים מתוך {total}',
  'console.today.changes': 'שינויים אחרונים',
  'console.today.allChanges': 'פתיחת יומן השינויים',

  'console.metric.signIns': 'כניסות',
  'console.metric.builds': 'בניות',
  'console.metric.prebuilt': 'העלאות קבצים בנויים',
  'console.metric.runs': 'הרצות',
  'console.metric.simSeconds': 'דקות סימולציה',
  'console.metric.refusals': 'סירובים',

  'console.usage.unavailable': 'היסטוריית השימוש אינה זמינה כרגע.',
  'console.audit.unavailable': 'יומן השינויים אינו זמין כרגע.',
  'console.capacity.unavailable': 'לא זמין כרגע.',
  'console.accounts.unavailable': 'רשימת הבודקים אינה זמינה כרגע.',
  'console.reports.unavailable': 'המשוב אינו זמין כרגע.',

  'console.testers.heading': 'בודקים',
  'console.testers.search': 'חיפוש לפי שם או כתובת מוסתרת',
  'console.testers.sorted': 'הפעילות האחרונה ראשונה.',
  'console.testers.none': 'אין בודקים מתאימים.',
  'console.testers.lastActivity': 'פעילות אחרונה',
  'console.testers.noActivity': 'עדיין אין פעילות',
  'console.testers.open': 'פרטים',
  'console.testers.open.label': 'פרטים של {account}',

  'console.tester.title': 'בודק/ת',
  'console.tester.notFound': 'הבודק/ת אינו/ה ברשימה.',
  'console.tester.usage': '30 הימים האחרונים',
  'console.tester.chart.label': '{metric} ליום, 30 הימים האחרונים: {total} בסך הכול',
  'console.tester.chart.metric': 'תרשים',
  'console.tester.lastSeen': 'נראה/תה לאחרונה',
  'console.tester.details': 'חשבון',
  'console.tester.checking': 'בודק אוטומטית…',

  'console.unknownAccount': 'חשבון לא מוכר',

  'console.add.heading': 'הוספת בודק/ת',
  'console.add.open': 'פתיחת הבודק/ת',

  'console.feedback.heading': 'משוב',
  'console.report.title': 'דיווח',
  'console.feedback.new': 'חדש',
  'console.feedback.newNote': 'חדש: עדיין לא נפתח במכשיר זה.',
  'console.feedback.kind.other': 'משוב מסוג אחר',
  'console.feedback.category.other': 'תחום אחר',

  'console.activity.heading': 'יומן שינויים',
  'console.activity.when': 'זמן',
  'console.activity.action': 'שינוי',
  'console.activity.account': 'חשבון',
  'console.activity.result': 'תוצאה',
  'console.activity.empty': 'עדיין לא נרשמו שינויים.',
  'console.activity.count': '({count})',
  'console.audit.action.add': 'בודק/ת נוסף/ה',
  'console.audit.action.disable': 'בודק/ת הושבת/ה',
  'console.audit.action.reactivate': 'בודק/ת הופעל/ה מחדש',
  'console.audit.action.rename': 'שם שונה',
  'console.audit.action.refused': 'בקשה נדחתה',
  'console.audit.action.record_identity': 'חשבון Google נרשם',
  'console.audit.action.identity_mismatch': 'חשבון Google אחר',
  'console.audit.action.unknown_identity': 'כניסה של חשבון לא מוכר',
  'console.audit.action.sign_ins': 'כניסות נרשמו',
  'console.audit.action.prune_backups': 'גיבויים ישנים נמחקו',

  'console.audit.action.other': 'שינוי אחר',
  'console.result.done': 'בוצע',
  'console.result.ok': 'הושלם',
  'console.result.forbidden': 'לא הותר',
  'console.result.invalid': 'בקשה לא תקינה',
  'console.result.rate_limited': 'יותר מדי בקשות',
  'console.result.cap_reached': 'כל המקומות תפוסים',
  'console.result.exists': 'כבר קיים',
  'console.result.unknown_target': 'החשבון לא נמצא',
  'console.result.last_owner': 'הבעלים נשמר',
  'console.result.conflict': 'השתנה בינתיים',
  'console.result.error': 'נכשל',
  'console.result.unparseable': 'לא קריא',
  'console.result.held': 'נשמר',
  'console.result.other': 'תוצאה אחרת',

  'console.settings.heading': 'הגדרות',
  'console.settings.language': 'שפה',
  'console.settings.signOut': 'התנתקות',
  'console.settings.signOutHint': 'מסיים את הכניסה ל-TBI Lab Admin בדפדפן זה.',
  'console.nav.signups': 'בקשות הצטרפות',
  'console.signups.heading': 'בקשות הצטרפות פתוחות',
  'console.signups.intro':
    'אנשים שביקשו להצטרף, ובקשות שאושרו ועדיין לא נשלח להן מייל. באישור ננסה להוסיף את החשבון ואז לשלוח את מייל הפתיחה, מיד או בהמשך.',
  'console.signups.count.one': 'בקשה אחת ממתינה לך',
  'console.signups.count.other': '{count} בקשות ממתינות לך',
  'console.signups.count.queuedOnly':
    'אין בקשות שדורשות פעולה ממך. מיילים שממתינים לשליחה: {count}',
  'console.signups.count.held': 'מיילים מוחזקים: {count}',
  'console.signups.count.noAction': 'אין בקשות שדורשות פעולה ממך',
  'console.signups.count.auto.one': 'בקשה אחת ממתינה לאישור אוטומטי',
  'console.signups.count.auto.other': '{count} בקשות ממתינות לאישור אוטומטי',
  'console.signups.empty': 'אין בקשות הצטרפות פתוחות.',
  'console.signups.unavailable': 'בקשות ההצטרפות אינן זמינות כרגע.',
  'console.signups.refresh': 'רענון הבקשות',
  'console.signups.requested': 'התבקש ב-{time}',
  'console.signups.role': 'תפקיד',
  'console.signups.language': 'שפה',
  'console.signups.lang.he': 'עברית',
  'console.signups.lang.en': 'אנגלית',
  'console.signups.lang.other': 'אחרת',
  'console.signups.status.accountUnconfirmed': 'אין אישור שהחשבון נוסף',
  'console.signups.status.pending': 'ממתינה להחלטה שלך',
  'console.signups.status.autoWait': 'ממתינה לאישור אוטומטי',
  'console.signups.status.emailFailed': 'החשבון נוסף, אבל המייל לא נשלח. אפשר לשלוח שוב.',
  'console.signups.status.emailFailed.addrChanged':
    'החשבון נוסף, אבל לא נשלח מייל: הכתובת בבקשה אינה הכתובת שעבורה נוסף החשבון. שליחה חוזרת לא תעזור. אתרו את הבודק במסך „בודקים”; אם הבקשה שגויה, מחקו אותה תחת „בקשות שמורות ומחיקה”.',
  'console.signups.status.emailFailed.unbound':
    'החשבון נוסף, אבל המייל עוכב: אין אצלנו רישום של החשבון עבור הכתובת הזו. לחצו על „שליחת המייל שוב”: הפעולה בודקת את החשבון ורושמת אותו. אם זה נכשל שוב, עיינו ביומן השרת.',
  'console.signups.status.emailFailed.unproven':
    'מייל האישור האוטומטי עוכב: אישור הכתובת לא נמצא. אם אתם מאשרים את האדם הזה, לחצו על „שליחת המייל שוב”; המייל יישלח על סמך האישור שלכם.',
  'console.signups.status.emailFailed.stateUnsafe':
    'החשבון נוסף, אבל המייל עוכב: תיקיית המצב של ההרשמה בשרת אינה בטוחה. שליחה חוזרת תיכשל עד שזה יתוקן. עיינו ביומן השרת, תקנו את התיקייה ואז לחצו על „שליחת המייל שוב”.',
  'console.signups.status.emailFailed.config':
    'החשבון נוסף, אבל המייל לא נשלח: שירות המייל לא מוגדר נכון בשרת (המפתח חסר או שלא ניתן להשתמש בו). שליחה חוזרת תיכשל עד שזה יתוקן. עיינו ביומן השרת ואז לחצו על „שליחת המייל שוב”.',
  'console.signups.status.emailFailed.refused':
    'החשבון נוסף, אבל שירות המייל סירב לבקשה. בדקו את הגדרות המייל ואת יומן השרת, ואז לחצו על „שליחת המייל שוב”.',
  'console.signups.status.emailFailed.temporary':
    'החשבון נוסף, אבל שליחת המייל לא אושרה: ייתכן ששירות המייל אינו זמין זמנית. נסו שוב מאוחר יותר באמצעות „שליחת המייל שוב”.',
  'console.signups.status.accountPending': 'אושרה, אבל החשבון עדיין לא מוכן. אשרו שוב כדי להשלים.',
  'console.signups.status.emailQueued': 'החשבון נוסף. המייל בתור ועדיין לא נשלח.',
  'console.signups.status.emailHeld':
    'החשבון נוסף. המייל מוחזק ולא נשלח: האישור האוטומטי מושהה, או שלא ניתן היה לבדוק בבטחה את מצב ההשהיה.',
  'console.signups.status.emailMailCap':
    'החשבון נוסף. המייל ממתין בגלל מגבלת המיילים; בדרך כלל הוא נשלח אוטומטית בהמשך.',
  'console.signups.heardFrom': 'איך שמעו עלינו',
  'console.signups.origin.web': 'טופס אינטרנט',
  'console.signups.autoApproved': 'אושרה אוטומטית',
  'console.signups.auto.heading': 'סטטוס אישור אוטומטי',
  'console.signups.auto.off': 'האישור האוטומטי כבוי.',
  'console.signups.auto.unknown': 'מצב האישור האוטומטי אינו ידוע.',
  'console.signups.auto.checking': 'בודקים את סטטוס האישור האוטומטי…',
  'console.signups.auto.checked': 'בדיקת סטטוס האישור האוטומטי הסתיימה.',
  'console.signups.auto.unavailable': 'סטטוס האישור האוטומטי אינו זמין כרגע.',
  'console.signups.auto.today': 'אישורים אוטומטיים היום: {count} מתוך {cap}',
  'console.signups.auto.capReached': 'הגעתם לתקרה היומית. בקשות חדשות ימתינו למחר.',
  'console.signups.auto.state.label': 'מצב',
  'console.signups.auto.state.running': 'פעיל',
  'console.signups.auto.state.paused': 'מושהה (מתג עצירה)',
  'console.signups.auto.state.notRunning': 'לא פועל',
  'console.signups.auto.state.unknown': 'לא ידוע',
  'console.signups.auto.reason': 'סיבה: {code}',
  'console.signups.auto.backlog': 'בקשות ישנות שממתינות לך: {count}',
  'console.signups.auto.value.unknown': 'לא ידוע',
  'console.signups.verify.not_sent': 'לא רשומה שליחה של מייל אימות',
  'console.signups.verify.sent': 'ממתינה לאימות כתובת המייל (מייל האימות נשלח: {time})',
  'console.signups.verify.confirmed_waiting_limit':
    'כתובת המייל אומתה. במכסת האישורים האוטומטיים של היום לא נשאר מקום לבקשה הזאת. אפשר שהיא תאושר אוטומטית באחד הימים הבאים, ואפשר גם לאשר אותה כבר עכשיו.',
  'console.signups.verify.confirmed': 'כתובת המייל אומתה',
  'console.signups.verify.confirmed_queued': 'כתובת המייל אומתה, ממתינה לאישור האוטומטי',
  'console.signups.verify.confirmed_review': 'כתובת המייל אומתה, ממתינה להחלטה שלך',
  'console.signups.verify.address_changed': 'הכתובת השתנתה ונדרשת בדיקה: הכתובת הנוכחית לא אומתה',
  'console.signups.verify.unknown': 'מצב אימות כתובת המייל לא ידוע',
  'console.signups.list.heading': 'בקשות לטיפול',
  'console.signups.unconfirmed.heading': 'כתובת המייל טרם אומתה: {count}',
  'console.signups.unconfirmed.counted': 'מופיעות תחת „כתובת המייל טרם אומתה”: {count}',
  'console.signups.confirmApprove.title': 'לאשר את הבקשה של {name}?',
  'console.signups.confirmApprove.unconfirmed':
    'כתובת המייל טרם אומתה. באישור הבקשה ננסה בכל זאת להוסיף את החשבון, ואם יתווסף ננסה לשלוח מייל לכתובת הזו, מיד או בהמשך.',
  'console.signups.confirmApprove.changed':
    'הכתובת השתנתה, והכתובת הנוכחית לא אומתה. באישור הבקשה ננסה בכל זאת להוסיף את החשבון, ואם יתווסף ננסה לשלוח מייל לכתובת הזו, מיד או בהמשך.',
  'console.signups.confirmApprove.unknown':
    'לא הצלחנו לבדוק אם כתובת המייל אומתה. באישור הבקשה ננסה בכל זאת להוסיף את החשבון, ואם יתווסף ננסה לשלוח מייל לכתובת הזו, מיד או בהמשך.',
  'console.signups.confirmApprove.ok': 'לאשר בכל זאת',
  'console.signups.safeguards.heading': 'אימות כתובות מייל ומגבלות דיוור',
  'console.signups.safeguards.verifyToday': 'מיילי אימות היום: {count} מתוך {limit}',
  'console.signups.safeguards.verifyWaiting': 'בקשות עם כתובת מייל מאומתת שעדיין ממתינות: {count}',
  'console.signups.safeguards.mailDay': 'מכסת המיילים היום: {count} מתוך {limit}',
  'console.signups.safeguards.mail30d': 'מכסת המיילים ב-30 הימים האחרונים: {count} מתוך {limit}',
  'console.signups.safeguards.paused.yes':
    'מושהה: מתג העצירה עוצר את מיילי האימות ואת האישור האוטומטי.',
  'console.signups.safeguards.paused.no': 'לא מושהה.',
  'console.signups.safeguards.paused.unknown': 'מצב ההשהיה לא ידוע.',
  'console.signups.sendAfter': 'המייל לא יישלח לפני: {time}. ייתכן שיישלח מאוחר יותר.',
  'console.signups.status.working': 'מבצע…',
  'console.signups.approve': 'אישור',
  'console.signups.reject': 'דחייה',
  'console.signups.resend': 'שליחת המייל שוב',
  'console.signups.approveFor': 'אישור הבקשה של {name}',
  'console.signups.rejectFor': 'דחייה: הבקשה של {name}',
  'console.signups.resendFor': 'שליחת המייל שוב אל {name}',
  'console.signups.confirm.title': 'לדחות את הבקשה של {name}?',
  'console.signups.confirm.body': 'לא יישלח מייל לאדם הזה. הבקשה תיסגר.',
  'console.signups.confirm.ok': 'דחיית הבקשה',
  'console.signups.done.approve': 'הבקשה של {name} אושרה: החשבון נוסף והמייל נשלח.',
  'console.signups.done.approve.already_done': 'הבקשה של {name} כבר אושרה קודם.',
  'console.signups.done.approve.email_not_resent': 'החשבון של {name} קיים. המייל לא נשלח שוב.',
  'console.signups.done.approve.email_queued':
    'הבקשה של {name} אושרה: החשבון נוסף. המייל עדיין לא נשלח. מועד השליחה הוא אחרי שעות השקט; אם לא יהיה אפשר לשלוח אותו אז, הבקשה תישאר ברשימה.',
  'console.signups.done.resend.email_queued':
    'המייל אל {name} עדיין לא נשלח. מועד השליחה הוא אחרי שעות השקט; אם לא יהיה אפשר לשלוח אותו אז, הבקשה תישאר ברשימה.',
  'console.signups.done.approve.email_queued_cap':
    'הבקשה של {name} אושרה: החשבון נוסף. המייל ממתין בגלל מגבלת המיילים, ובדרך כלל הוא נשלח אוטומטית בהמשך.',
  'console.signups.done.approve.email_queued_wait':
    'הבקשה של {name} אושרה: החשבון נוסף. המייל בתור ועדיין לא נשלח.',
  'console.signups.done.resend.email_queued_cap':
    'המייל אל {name} ממתין בגלל מגבלת המיילים, ובדרך כלל הוא נשלח אוטומטית בהמשך.',
  'console.signups.done.resend.email_held_paused':
    'המייל אל {name} מוחזק: האישור האוטומטי מושהה, או שלא ניתן היה לבדוק בבטחה את מצב ההשהיה. המייל עדיין לא נשלח. אפשר יהיה לשלוח אותו רק כשהאישור האוטומטי אינו מושהה ובדיקת מצב ההשהיה פועלת.',
  'console.signups.done.approve.email_held_paused':
    'המייל אל {name} מוחזק: האישור האוטומטי מושהה, או שלא ניתן היה לבדוק בבטחה את מצב ההשהיה. המייל עדיין לא נשלח. אפשר יהיה לשלוח אותו רק כשהאישור האוטומטי אינו מושהה ובדיקת מצב ההשהיה פועלת.',
  'console.signups.done.approve.unknown':
    'הבקשה של {name} השתנתה באופן שהדף הזה לא מכיר. לחצו על „רענון הבקשות” כדי לראות את מצבה הנוכחי.',
  'console.signups.done.reject.unknown':
    'הבקשה של {name} השתנתה באופן שהדף הזה לא מכיר. לחצו על „רענון הבקשות” כדי לראות את מצבה הנוכחי.',
  'console.signups.done.resend.unknown':
    'הבקשה של {name} השתנתה באופן שהדף הזה לא מכיר. לחצו על „רענון הבקשות” כדי לראות את מצבה הנוכחי.',
  'console.signups.done.resend.email_queued_wait': 'המייל אל {name} בתור ועדיין לא נשלח.',
  'console.signups.done.reject': 'הבקשה של {name} נדחתה. לא נשלח מייל.',
  'console.signups.done.resend': 'המייל אל {name} נשלח.',
  'console.signups.err.account_pending': 'החשבון של {name} עדיין לא מוכן. נסו שוב בעוד רגע.',
  'console.signups.err.bad_state': 'הבקשה של {name} כבר טופלה. רעננו את הרשימה.',
  'console.signups.err.email_failed_use_resend':
    'החשבון של {name} נוסף, אבל שליחת המייל נכשלה קודם. לחצו על „שליחת המייל שוב”.',
  'console.signups.err.cap_reached': 'כל מקומות הבודקים תפוסים. השביתו בודק ואז אשרו את {name}.',
  'console.signups.err.account_error': 'לא הצלחנו להוסיף את החשבון של {name}. נסו שוב מאוחר יותר.',
  'console.signups.err.email_failed':
    'החשבון של {name} נוסף, אבל שליחת המייל נכשלה. לחצו על „שליחת המייל שוב”.',
  'console.signups.err.email_failed.addrChanged':
    'החשבון של {name} נוסף, אבל לא נשלח מייל: הכתובת בבקשה אינה הכתובת שעבורה נוסף החשבון. שליחה חוזרת לא תעזור. אתרו את הבודק במסך „בודקים”; אם הבקשה שגויה, מחקו אותה תחת „בקשות שמורות ומחיקה”.',
  'console.signups.err.email_failed.unbound':
    'החשבון של {name} נוסף, אבל המייל עוכב: אין אצלנו רישום של החשבון עבור הכתובת הזו. לחצו שוב על „שליחת המייל שוב”; אם זה נכשל שוב, עיינו ביומן השרת.',
  'console.signups.err.email_failed.unproven':
    'המייל אל {name} עוכב: אישור הכתובת לא נמצא. אם אתם מאשרים את האדם הזה, לחצו על „שליחת המייל שוב” כדי לשלוח אותו על סמך האישור שלכם.',
  'console.signups.err.email_failed.stateUnsafe':
    'המייל אל {name} עוכב: תיקיית המצב של ההרשמה בשרת אינה בטוחה. שליחה חוזרת תיכשל עד שזה יתוקן. עיינו ביומן השרת.',
  'console.signups.err.email_failed.config':
    'המייל אל {name} לא נשלח: שירות המייל לא מוגדר נכון בשרת. שליחה חוזרת תיכשל עד שזה יתוקן. עיינו ביומן השרת.',
  'console.signups.err.email_failed.refused':
    'שירות המייל סירב לבקשה לשלוח מייל אל {name}. בדקו את הגדרות המייל ואת יומן השרת, ואז לחצו על „שליחת המייל שוב”.',
  'console.signups.err.email_failed.temporary':
    'שליחת המייל אל {name} לא אושרה: ייתכן ששירות המייל אינו זמין זמנית. נסו שוב מאוחר יותר באמצעות „שליחת המייל שוב”.',
  'console.signups.err.not_found': 'הבקשה של {name} כבר לא קיימת.',
  'console.signups.err.mail_cap':
    'החשבון של {name} נוסף. המייל ממתין בגלל מגבלת המיילים, ובדרך כלל הוא נשלח אוטומטית בהמשך. אם הוא נשאר ממתין, בדקו את יומן השרת. המונים ליום ול-30 יום מופיעים תחת „אימות כתובות מייל ומגבלות דיוור”.',
  'console.signups.err.mail_cap.held':
    'החשבון של {name} נוסף. המייל לא נשלח בגלל מגבלת המיילים, והוא מוחזק כעת: האישור האוטומטי מושהה, או שלא ניתן היה לבדוק בבטחה את מצב ההשהיה. אפשר יהיה לשלוח אותו רק כשהאישור האוטומטי אינו מושהה ובדיקת מצב ההשהיה פועלת.',
  'console.signups.err.unbound_state':
    'אזהרה: הבקשה של {name} מסומנת כמאושרת, אבל אין ברישומים שלנו אישור שהחשבון נוסף. לא נשלח מייל. בדקו במסך „בודקים” אם החשבון של {name} קיים, ורק אז נסו שוב. אם האזהרה חוזרת, בדקו אם יש מקום פנוי לבודקים ועיינו ביומן השרת.',
  'console.signups.err.not_found.unconfirmed':
    'הבקשה של {name}: לא הצלחנו לאשר מה קרה. ניהול ההרשמה אולי כבוי או לא זמין בשרת, וייתכן שהבקשה עדיין שמורה. אפשר ללחוץ על רענון הבקשות.',
  'console.signups.reloadNeeded': 'נדרש רענון',
  'console.signups.openStale':
    'טעינת הבקשות הפתוחות מחדש נכשלה וייתכן שהרשימה לא מעודכנת. אפשר ללחוץ על רענון הבקשות.',
  'console.signups.all.heading': 'בקשות שמורות ומחיקה',
  'console.signups.all.intro':
    'כל הבקשות שעדיין שמורות אצלנו, בכל סטטוס. כאן מוחקים את הבקשה של אדם שביקש זאת.',
  'console.signups.all.show': 'הצגת כל הבקשות השמורות',
  'console.signups.all.hide': 'הסתרת הבקשות השמורות',
  'console.signups.all.filter': 'סינון לפי אימייל',
  'console.signups.all.count': 'מוצגות {shown} מתוך {total} בקשות שמורות',
  'console.signups.all.none': 'אין בקשות שמורות.',
  'console.signups.all.noMatch': 'אין בקשה שמורה שמתאימה לאימייל הזה.',
  'console.signups.all.unavailable': 'בקשות ההצטרפות אינן זמינות כרגע.',
  'console.signups.all.stale':
    'טעינת הרשימה מחדש נכשלה וייתכן שהיא לא מעודכנת. אפשר ללחוץ על רענון הבקשות.',
  'console.signups.all.id': 'מזהה בקשה',
  'console.signups.all.accountAdded': 'נוסף חשבון',
  'console.signups.all.status.pending': 'ממתינה להחלטה',
  'console.signups.all.status.approved': 'אושרה, טרם הושלמה',
  'console.signups.all.status.rejected': 'נדחתה',
  'console.signups.all.status.email_queued': 'המייל ממתין לשליחה',
  'console.signups.all.status.email_held': 'המייל מוחזק',
  'console.signups.all.status.email_sent': 'המייל נשלח',
  'console.signups.all.status.email_failed': 'שליחת המייל נכשלה',
  'console.signups.all.status.other': 'סטטוס לא ידוע',
  'console.signups.delete': 'מחיקה',
  'console.signups.delete.for': 'מחיקה: בקשה {id} של {address}',
  'console.signups.delete.working': 'מוחקים…',
  'console.signups.delete.confirm.title': 'למחוק את הבקשה הזאת?',
  'console.signups.delete.confirm.target': 'בקשה {id} של {address}',
  'console.signups.delete.confirm.body':
    'הבקשה השמורה (שם, אימייל ותשובות) תוסר. אי אפשר לבטל את הפעולה.',
  'console.signups.delete.confirm.account':
    'לבקשה הזאת כבר נוסף חשבון, והוא נשאר גם אחרי המחיקה. כדי לסיים את הגישה שלו, פתחו את מסך הבודקים ובחרו השבתה.',
  'console.signups.delete.confirm.inFlight':
    'אזהרה: הוספת החשבון של הבקשה הזאת עדיין עשויה להסתיים אחרי המחיקה. בדקו את מסך הבודקים בעוד כמה דקות, ואם החשבון מופיע שם, השביתו אותו.',
  'console.signups.delete.confirm.noWarning': 'אזהרת החשבון כבר לא רלוונטית לבקשה הזאת.',
  'console.signups.delete.confirm.testers': 'מעבר למסך הבודקים',
  'console.signups.delete.confirm.ok': 'מחיקת הבקשה',
  'console.signups.delete.done': 'בקשה {id}: נמחקה.',
  'console.signups.delete.gone': 'בקשה {id}: היא כבר לא קיימת.',
  'console.signups.delete.unconfirmed':
    'בקשה {id}: לא הצלחנו לאשר את המחיקה. ייתכן שהבקשה עדיין שמורה.',
  'console.signups.delete.rateLimited': 'בקשה {id}: לא נמחקה. יותר מדי בקשות; המתינו דקה ונסו שוב.',
  'console.signups.delete.rateLimitedFor':
    'בקשה {id}: לא נמחקה. יותר מדי בקשות; נסו שוב מאוחר יותר. שניות להמתנה: {seconds}.',
  'console.signups.delete.failed.server':
    'בקשה {id}: המחיקה לא הושלמה. לחצו על „רענון הבקשות”; אם הבקשה עדיין מופיעה, נסו שוב. אם לא, בקשו מהמפעיל לבדוק את יומן השרת.',
  'console.signups.delete.failed.network':
    'בקשה {id}: השרת לא ענה, ולכן לא ידוע אם היא נמחקה. לחצו על „רענון הבקשות” כדי לבדוק, ואם היא עדיין מופיעה נסו שוב.',
  'console.signups.delete.failed.csrf':
    'בקשה {id}: לא נמחקה. השרת דחה אותה כי לא זוהתה כמגיעה מהאפליקציה. טענו את הדף מחדש ונסו שוב.',
  'console.signups.delete.failed.forbidden': 'בקשה {id}: לא נמחקה. רק הבעלים יכולים למחוק בקשות.',
  'console.signups.delete.failed.signed_out': 'בקשה {id}: לא נמחקה. תוקף ההתחברות פג; התחברו שוב.',
  'console.signups.delete.failed.unavailable':
    'בקשה {id}: לא נמחקה. השירות אינו זמין כרגע; נסו שוב מאוחר יותר.',
  'console.signups.delete.failed.off':
    'בקשה {id}: לא נמחקה. ניהול ההרשמה כבוי או לא זמין בשרת, ולכן ייתכן שהבקשה עדיין שמורה.',
  'console.signups.delete.failed.invalid_id': 'בקשה {id}: לא נמחקה. מזהה הבקשה אינו תקין.',
};
