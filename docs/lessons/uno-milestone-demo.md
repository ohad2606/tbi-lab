# Uno milestone demo / הדגמת אבן הדרך: Uno

Goal: a student runs blink, button, potentiometer and servo on the Uno, keyboard only, in Hebrew, on a weak PC.

## עברית
**הערות למורה על הסדר ועל מה שונה מהכיתה (DEC-67):**
- בתוכנית „מבוא למערכות משובצות מחשב” הפרק הראשון הוא המסוף (Serial), ולכן הסדר שלנו מתחיל בו: קודם `uno-ex00-serial-hello.md`, ורק אחריו EX-01 (נורית). את EX-05 (זמזם) מלמדים אחרי EX-06 ו-EX-07 (פוטנציומטר ואנלוגי), כמו בתוכנית כיתה י' ובחוברת התלמיד. הסדר של בניית האפליקציה שונה, והוא לא קובע את סדר ההוראה. לזמזם עדיין אין שיעור כתוב.
- EX-10 (מד מרחק) יהיה בהתחלה עם פלט במסוף (Serial) בלבד. בכיתה מלמדים צג LiquidCrystal מקבילי, ולכן זה שונה ממה שמורים מכירים. אין עדיין שיעור כתוב ל-EX-10.

**הרצה אוטומטית (פקודה אחת):** `npx playwright test -c playwright.app.config.ts --project=uno-dev a11y-uno-lesson`
(המבחן „a11y-uno-lesson” הוא ההדגמה, בעברית ובאנגלית, עם האטת מעבד פי 4. לא נשלחת אף בקשה לשרת שלנו. הפקודה דורשת את גרסת המפתחים: הפרויקט uno-dev מריץ שרת פיתוח עם דגל ה-Uno, והדגל אינו בגרסה הציבורית.)
שימו לב: המבחן האוטומטי לא עובד כולו במקלדת. הוא קובע את רשימות הבחירה בטופס החיבור ופותח חלק מהחלונות בקוד, ולא בלחיצות מקלדת. ההוכחה האמיתית למקלדת היא השלבים ביד כאן ו-docs/a11y/uno-lesson-sr-checklist.md.

**ביד** (בנייה למפתחים: `VITE_UNO_DEV=1 npm run dev`, Chrome או Edge, ממשק עברי, בלי עכבר):
1. פרויקט חדש. ברשימת הרכיבים (בצד) הוסיפו עם Enter: לוח Uno, נגד, נורית, לחצן, פוטנציומטר, סרוו SG90.
2. פתחו „חיבורים (רשימת טקסט)” וחברו: D13 לנגד, הנגד לנורית, הנורית ל-GND; D2 ללחצן והלחצן ל-GND; הפוטנציומטר בין GND לספק 5 V והמגב ל-A0 (וגם A3 ל-5 V); הסרוו: 5 V, GND, אות ל-D9.
3. „פתיחת לוח הבדיקה למפתחים”. בחרו „הבהוב”, „הרצה”: הנורית מהבהבת. „עצירה” (נשמע „נעצר” תוך שנייה).
4. „שלום טורי”, „הרצה”. על הלחצן בקנבס: Space לחוץ ושחרור. נשמע „נלחץ” ו„שוחרר”, וההדפסה מופיעה בצג הטורי.
5. „קריאת פוטנציומטר”, „הרצה”: A0 מדפיס כ-512. בחרו את הפוטנציומטר (Enter), בשדה „מחוון”: End. בזמן ההרצה A0 מדפיס כ-1023, בלי עצירה והרצה מחדש. Home: כ-0. הקריאה החיה מופיעה ביומן הצג הטורי, לא מוכרזת מעצמה: מהמחוון לוחצים Tab עד היומן (אזור שאפשר להתמקד בו) וקוראים אותו שם; תיאור המחוון אומר זאת.
6. „סריקת סרוו”, „הרצה”: הזווית משתנה בטקסט (פעם בשנייה לכל היותר). „עצירה”.
הפוטנציומטר בקנבס חי: המחוון משפיע מיד על הלוח שרץ. גם הלחצן בקנבס חי כך (Space לחוץ).

## English
**Teacher notes on order and on what differs from class (DEC-67):**
- In the Ministry programme "Introduction to embedded systems" the first chapter is the Serial terminal, so our order starts with it: first `uno-ex00-serial-hello.md`, and only then EX-01 (LED). EX-05 (buzzer) is taught after EX-06 and EX-07 (potentiometer and analog), as in the grade 10 curriculum and the student booklet. The order we build the app in is different and does not set the teaching order. There is no written lesson for the buzzer yet.
- EX-10 (distance meter) will start with Serial terminal output only. Classes teach a parallel LiquidCrystal display, so this differs from what teachers know. There is no written lesson for EX-10 yet.

**Automatic run (one command):** `npx playwright test -c playwright.app.config.ts --project=uno-dev a11y-uno-lesson`
(The spec `a11y-uno-lesson` is the demo, Hebrew and English, CPU throttled 4x. It sends no request to a server of ours. The command needs the developer build: the uno-dev project runs the dev server with the Uno flag, which is not in the public version.)
Note: the automated spec is not fully keyboard-driven. It sets the connect-form selects and opens some panels programmatically, not with key presses. The real keyboard proof is the by-hand steps here plus docs/a11y/uno-lesson-sr-checklist.md.

**By hand** (dev build: `VITE_UNO_DEV=1 npm run dev`, Chrome or Edge, Hebrew UI, no mouse):
1. New project. In the component list (side panel) add with Enter: Uno board, resistor, LED, push button, potentiometer, SG90 servo.
2. Open "Connections (text list)" and wire: D13 to the resistor, resistor to LED, LED to GND; D2 to the button, button to GND; potentiometer between GND and the 5 V supply, wiper to A0 (and A3 to 5 V); servo: 5 V, GND, signal to D9.
3. "Open the developer test board". Choose "Blink", Run: the LED blinks. Stop ("Stopped" is heard within 1 s).
4. "Hello Serial", Run. On the canvas button: hold Space, release. You hear "pressed" and "released", and the serial monitor prints it.
5. "Potentiometer reading", Run: A0 prints about 512. Select the potentiometer (Enter), in its slider press End: while it runs, A0 prints about 1023 (no Stop and Run needed). Home: about 0. The live reading is in the Serial monitor log and is not announced by itself: from the slider press Tab until you reach the log (a focusable region) and read it there; the slider's description says so.
6. "Servo sweep", Run: the angle text changes (at most once a second). Stop.
The canvas potentiometer is live: the slider reaches the running board at once. The canvas push button is live the same way (hold Space).
