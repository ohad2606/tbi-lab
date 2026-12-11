# Uno lesson run: manual screen-reader and keyboard checklist / רשימת בדיקה ידנית

**Status:** draft for PLAN-UNO Phase 7 S4. Source: `design/PHASE7-UNO-IN-APP.md` section 4, checked against `app/src/uno/*` on `co/main` (2a4d54a).
Passing this list is **not** a compliance claim (not WCAG 2.2 AA, not IS 5568). It finds problems that axe cannot. Do not contact anyone to run it.

Texts below are quoted from `app/src/i18n/messages.{he,en}.ts`. A step marked **pending S4 (not in code yet)** has no matching UI or text on `co/main`; skip it until it lands. Do not mark it pass.

---

## עברית

**חשוב:** מעבר ברשימה הזו אינו הצהרת תאימות. היא בודקת מה ש-axe לא יכול לבדוק.

### הכנה
- דורש בנייה למפתחים בלבד עם `VITE_UNO_DEV=1` (למשל `VITE_UNO_DEV=1 npm run dev`). בלי הדגל אין לוח Uno, ובגרסת ייצור הוא לא קיים.
- Windows, NVDA, Chrome או Edge (שולחן עבודה), קול עברי בהגדרות NVDA. פעם אחת בעברית (ממשק עברי) ופעם באנגלית.
- פתחו את „לוח בדיקה למפתחים” (`uno.dev.open`). הכותרת: „לוח בדיקה למפתחים: {board}, גרסת פיתוח” (`uno.dev.heading`).
- לכל שלב: מלאו תוצאה בפועל וסמנו עבר או נכשל. הערות בשורה מתחת.

### H1. הרצה, עצירה ואיפוס במקלדת בלבד (2.1.1, 2.4.3, 4.1.3)
- פעולה: Tab לקבוצה „הרצת Uno” (`uno.controls`). ארבעה כפתורים בסדר: „הרצה” (`sim.run`), „עצירה” (`sim.stop`), „איפוס” (`uno.reset`), „סגירת לוח הבדיקה למפתחים” (`uno.dev.close`). הפעילו את שלושת הראשונים ב-Space או Enter. את הרביעי (סגירה) הפעילו אחרון, בסוף הבדיקה.
- צפוי: אחרי הרצה נשמע „מתחיל” (`uno.status.starting`) ואז „פועל” (`uno.status.running`), פעם אחת כל אחד. אחרי עצירה „נעצר” (`uno.status.stopped`). אחרי איפוס „בוצע איפוס. הלוח במצב הדלקה ראשוני.” (`uno.announce.reset`), בלי הודעה שנייה. הפוקוס נשאר על הכפתור שנלחץ. כפתור לא זמין נשאר ניתן לפוקוס (`aria-disabled`). הודעות שמגיעות באותו רגע מוקראות יחד (למשל „מתחיל. פועל”), בלי לאבד אף אחת.
- סגירה: Enter על „סגירת לוח הבדיקה למפתחים”. הלוח נעלם והפוקוס עובר לכפתור „פתיחת לוח הבדיקה למפתחים” (`uno.dev.open`), לא לראש הדף. אין הודעה. פתחו שוב ובדקו שהכל עובד.
- [ ] עבר  [ ] נכשל

### H2. כפתור לחוץ: החזקה ב-Space ונעילה (2.5.1, 2.1.1)
- פעולה: בנו מעגל עם כפתור (SW1) על הלוח והריצו „שלום טורי”. Tab לכפתור על הקנבס, החזיקו Space, ושחררו.
- צפוי: „הכפתור {ref} נלחץ.” (`uno.button.pressed`) ואז „הכפתור {ref} שוחרר.” (`uno.button.released`), אחת לכל לחיצה ושחרור ולא לכל קצה אות. לחיצות מהירות רצופות לא מציפות. „שוחרר” עלול להתאחר עד כ-700 אלפיות השנייה (`BUTTON_SPEECH_MS`) אחרי שחרור הכפתור, כי המשפט הקודם עוד בהמתנה. לחיצה קצרה מאוד שמתחילה ונגמרת בתוך ההמתנה הזו, אחרי משפט שכבר נאמר, יכולה להיות שקטה לגמרי: הקורא לא שמע שהכפתור נלחץ, ולכן גם לא יאמר ששוחרר. הלחיצה הראשונה אחרי שקט נאמרת מיד. עדיין **pending S4:** חלופת „נעילה לשנייה”, אין טקסט.
- [ ] עבר  [ ] נכשל

### H3. פוטנציומטר במקשים (2.1.1, 2.5.7, 1.3.1, 4.1.2)
- פעולה: Tab לשדה „פוטנציומטר על A0” (`uno.pot.label`, ה-pin לפי הקוד). השתמשו ב: חצים, PageUp, PageDown, Home, End.
- צפוי: הקורא אומר את הערך כ-„{volts} וולט” (`uno.pot.valuetext`). חצים מזיזים ב-0.1 וולט, PageUp/PageDown ב-0.5 (לפי `uno.pot.hint`). בתיאור: „המתח על {pin}: {volts}.” (`uno.pot.readout`) ו-„הלוח אמור לקרוא בערך {count} מתוך 1023.” (`uno.pot.count`). אין אפשרות גרירה בלבד. אין רעש חי בכל תזוזה.
- [ ] עבר  [ ] נכשל

### H3b. פוטנציומטר על הקנבס בזמן הרצה (2.1.1, 4.1.3)
- פעולה: עם הפוטנציומטר על הקנבס, הריצו „קריאת פוטנציומטר”. בחרו אותו (Enter) ועברו ב-Tab למחוון. שמו הנגיש הוא „מיקום ה-wiper (מ-A), מחוון” (`param.wiperPosition` ו-`valueControl.slider`). המחוון הזה (ובכלל הרצת Uno על הקנבס) קיים רק בבנייה למפתחים עם `VITE_UNO_DEV=1`; בגרסת ייצור אין אותו. לחצו End ואז Home, בלי עצירה והרצה.
- צפוי: הקורא אומר את הערך החדש לכל מקש (הערך הנגיש של המחוון). תיאור המחוון אומר שהקריאה החיה ביומן הצג הטורי ושמגיעים אליו ב-Tab (`uno.pot.liveHint`). היומן (קראו ידנית) מראה A0 סביב 1023 ואחר כך סביב 0, תוך שנייה. אזור ההכרזות לא אומר דבר על הקריאה, והפוקוס נשאר על המחוון.
- [ ] עבר  [ ] נכשל

### H4. טקסט חלופי לסרוו, לכל היותר פעם בשנייה (1.1.1, 1.3.1, 4.1.3)
- פעולה: בחרו „סריקת סרוו” (`uno.program.name.servo_sweep`), הרצה, האזינו 10 שניות.
- צפוי: „סרוו: {deg} מעלות” (`uno.servo.angle`) מוקרא לא יותר מפעם בשנייה ורק כשהזווית השתנתה. לפני אות ראשון: „סרוו: ממתין לאות הראשון” (`uno.servo.waiting`). כשלא רץ: „סרוו: לא פועל” (`uno.servo.idle`). הטקסט הנראה הוא לפי מעלה שלמה.
- עדיין לא בקוד, **pending S4 (not in code yet):** „נע אל {N}” כשהזווית המבוקשת שונה, ו-„אין מתח” / „אין אות” עבור סרוו.
- [ ] עבר  [ ] נכשל

### H5. צג טורי: סדר קריאה ב-RTL וכפתור ההקראה (1.3.2, 4.1.3, 1.4.13)
- פעולה: בחרו „שלום טורי” (`uno.program.name.hello`) והריצו. Tab לאזור „טקסט הצג הטורי מהלוח” (`uno.serial.log`, `role="log"`, ממוקד, ללא הקראה חיה). קראו שורות בחצים או במצב עיון של NVDA.
- צפוי: השורות בסדר כרונולוגי (ישנה לפני חדשה), שורות באנגלית והמספרים נקראים תקין בתוך ממשק RTL, בלי היפוך סדר. ההודעה „נשמרות רק השורות החדשות ביותר. {count} שורות ישנות יותר נמחקו.” (`uno.serial.dropped`) מופיעה רק כשיש מחיקה.
- הקראה אוטומטית: **הרכיב הוא כפתור מתג (`aria-pressed`) בשם „הקראה בקול של טקסט טורי חדש” (`uno.serial.speak`), לא תיבת סימון בשם „Announce new lines”.** כבוי כברירת מחדל, תיאור: „כבויה כברירת מחדל, כדי לא להציף את קורא המסך. לכל היותר פעם בשנייה.” (`uno.serial.speakHint`). כשהוא פעיל: „טורי: {text}” (`uno.serial.spoken`) ולכל היותר פעם בשנייה, ועם דילוג „{count} שורות קודמות דולגו. טורי: {text}” (`uno.serial.spokenMore`). הערה: התוכנית תיארה 1 לכל 2 שניות; בקוד זה 1000 מילישניות. דווחו אם זה עדיין שוטף מדי.
- שליחה וניקוי: שדה „טקסט לשליחה ללוח” (`uno.serial.input`), כפתורים „שליחה” (`uno.serial.send`) ו-„ניקוי” (`uno.serial.clear`). נשמע „נשלח: {text}” (`uno.serial.sent`) או „הצג הטורי נוקה.” (`uno.serial.cleared`). הפוקוס נשאר בשדה.
- [ ] עבר  [ ] נכשל

### H6. תקלה מוקראת פעם אחת (4.1.3, 3.3.1, 2.4.3)
- פעולה: גרמו לתקלה שעוצרת הרצה. אין בלוח כפתור שמפעיל תקלה; השתמשו בדרך שצוות הפיתוח מספק (למשל תוכנית פגומה בבדיקות). דוגמה לטקסט: „הלוח לא התחיל לעבוד תוך 5 שניות ולכן נעצר. לחצו על „הרצה” כדי לנסות שוב.” (`uno.fault.worker_timeout`).
- צפוי: הטקסט מוקרא פעם אחת בלבד, כהתראה (`role="alert"`), יחד עם קוד התקלה ב-LTR. הפוקוס לא זז. אין הכרזה כפולה מהאזור המנומס.
- **pending S4 (not in code yet):** קטלוג התקלות המלא. בדקו רק את מה שאפשר לגרום לו.
- [ ] עבר  [ ] נכשל / [ ] לא ניתן להפעיל

### H7. הרצה איטית: הודעה פעם אחת (4.1.3)
- פעולה: ראו H10 (האטת CPU). אחרי הרצה איטית.
- צפוי: נשמע „הלוח רץ לאט מזמן אמת.” (`uno.speed.announce`) פעם אחת, ובמסך הטקסט „הלוח רץ לאט מזמן אמת (בערך {speed} מהמהירות הרגילה במחשב הזה)…” (`uno.speed.slow`).
- [ ] עבר  [ ] נכשל

### H8. הגדלה ל-200% ותצוגה ברוחב 320 px (1.4.4, 1.4.10)
- פעולה: הגדלה ל-200% בדפדפן, ואז רוחב חלון 320 CSS px (או הגדלה ל-400%).
- צפוי: כפתורי ההרצה עוברים לשורה הבאה, הצג הטורי גולל רק בתוך האזור שלו, בלי גלילה דו-ממדית של הדף ובלי טקסט חתוך. אפשר להגיע ל„סגירת לוח הבדיקה למפתחים” (`uno.dev.close`) במקלדת.
- [ ] עבר  [ ] נכשל

### H9. מצב צבעים מאולץ של Windows (1.4.11, 1.4.1)
- פעולה: הפעילו ניגודיות גבוהה (Alt+Shift+PrintScreen או הגדרות Windows). עברו על כל השלבים לעיל.
- צפוי: טקסטים, מסגרות כפתורים, טבעת פוקוס, ציור הלוח והסרוו נראים. מצב נורית ושאר מצבים מובן גם מהטקסט (`uno.led.on` „דולק” / `uno.led.off` „כבוי”), לא רק מצבע.
- [ ] עבר  [ ] נכשל

### H10. האטת CPU פי 4: עצירה תוך שנייה (2.2.1, 4.1.3)
- פעולה: DevTools, לשונית Performance, CPU: 4x slowdown. הרצה (תוכנית „הבהוב”), המתינו כמה שניות, לחצו „עצירה” וסמנו זמן עד שנשמע „נעצר”.
- צפוי: „נעצר” נשמע תוך שנייה אחת. אין הודעות כפולות. אפשר להריץ שוב.
- [ ] עבר  [ ] נכשל  זמן שנמדד: ____

---

## English

**Important:** passing this list is not a compliance claim. It checks what axe cannot.

### Setup
- Needs the dev-only flag `VITE_UNO_DEV=1` (dev build only, for example `VITE_UNO_DEV=1 npm run dev`). Without it there is no Uno bench, and a production build never contains it.
- Windows, NVDA with a Hebrew voice, Chrome or Edge (desktop). Run once in the Hebrew UI and once in English.
- Open "Open the developer test board" (`uno.dev.open`). Its heading: "Developer test board: {board}, development build" (`uno.dev.heading`).
- For each step: write down what actually happened and tick pass or fail.

### E1. Run, Stop and Reset with the keyboard only (2.1.1, 2.4.3, 4.1.3)
- Action: Tab to the group "Uno run" (`uno.controls`). Four buttons in order: "Run" (`sim.run`), "Stop" (`sim.stop`), "Reset" (`uno.reset`), "Close the developer test board" (`uno.dev.close`). Press the first three with Space or Enter. Press the fourth (Close) last, at the end of the test.
- Expected: after Run you hear "Starting" (`uno.status.starting`) then "Running" (`uno.status.running`), once each. After Stop: "Stopped" (`uno.status.stopped`). After Reset: "Reset. The board is at power-on." (`uno.announce.reset`), with no second message. Focus stays on the pressed button. An unavailable button stays focusable (`aria-disabled`). Messages that arrive at the same moment are spoken together (for example "Starting. Running"), none is lost.
- Close: press Enter on "Close the developer test board". The bench disappears and focus moves to "Open the developer test board" (`uno.dev.open`), not to the top of the page. No announcement. Open it again and check that everything still works.
- [ ] Pass  [ ] Fail

### E2. Push button: hold with Space, and latch (2.5.1, 2.1.1)
- Action: build a circuit with a push button (SW1) on the canvas and run "Hello Serial". Tab to the button on the canvas, hold Space, release.
- Expected: "Button {ref} pressed." (`uno.button.pressed`) then "Button {ref} released." (`uno.button.released`), once per press and release, not per signal edge. Fast repeated presses do not flood. "Released" can lag up to about 700 ms (`BUTTON_SPEECH_MS`) after the button is let go, because the previous sentence is still holding the wait. A very quick tap that starts and ends inside that wait, after a sentence was already said, can be completely silent: the reader never heard "pressed", so it never says "released". The first press after quiet is said at once. Still **pending S4:** the "latch for 1 s" alternative has no text yet.
- [ ] Pass  [ ] Fail

### E3. Potentiometer slider keys (2.1.1, 2.5.7, 1.3.1, 4.1.2)
- Action: Tab to "Potentiometer on A0" (`uno.pot.label`; the pin comes from code). Use arrows, PageUp, PageDown, Home, End.
- Expected: the reader says the value as "{volts} volts" (`uno.pot.valuetext`). Arrows move by 0.1 V, PageUp/PageDown by 0.5 V (per `uno.pot.hint`). The description has "Voltage on {pin}: {volts}." (`uno.pot.readout`) and "The board should read about {count} out of 1023." (`uno.pot.count`). Nothing is drag-only. No live chatter on every move.
- [ ] Pass  [ ] Fail

### E3b. Canvas potentiometer while running (2.1.1, 4.1.3)
- Action: with the pot on the canvas, run "Potentiometer reading". Select the pot (Enter), Tab to its position slider, whose accessible name is "Wiper position (from A), slider" (`param.wiperPosition` and `valueControl.slider`). This slider (and the whole Uno run on the canvas) exists only in the dev build with `VITE_UNO_DEV=1`; a production build has none. Press End, then Home, with no Stop or Run.
- Expected: the reader says the new value for each key (slider value text). The slider's description says the live reading is in the Serial monitor log, reached with Tab (`uno.pot.liveHint`). The serial log (read it by hand) shows A0 near 1023, then near 0, within a second. The live region says nothing about the reading (Serial is not read aloud by default), and focus stays on the slider.
- [ ] Pass  [ ] Fail

### E4. Servo text alternative, at most once per second (1.1.1, 1.3.1, 4.1.3)
- Action: choose "Servo sweep" (`uno.program.name.servo_sweep`), Run, listen for 10 seconds.
- Expected: "Servo: {deg} degrees" (`uno.servo.angle`) is spoken at most once a second and only when the angle changed. Before the first signal: "Servo: waiting for the first signal" (`uno.servo.waiting`). Not running: "Servo: not running" (`uno.servo.idle`). The visible text follows every whole degree.
- **pending S4 (not in code yet):** "moving to {N}" when the commanded angle differs, and "not powered" / "no signal" for the servo.
- [ ] Pass  [ ] Fail

### E5. Serial monitor: reading order in RTL and the speak toggle (1.3.2, 4.1.3, 1.4.13)
- Action: choose "Hello Serial" (`uno.program.name.hello`) and Run. Tab to the region "Serial monitor text from the board" (`uno.serial.log`, `role="log"`, focusable, no live announcements). Read lines with arrows or NVDA browse mode.
- Expected: lines are in time order (older first), English text and numbers read correctly inside the RTL UI, with no reversed order. "Only the newest lines are kept. {count} older lines were dropped." (`uno.serial.dropped`) shows only when lines were dropped.
- Auto-reading: **the control is a toggle button (`aria-pressed`) named "Read new serial text aloud" (`uno.serial.speak`), not a checkbox named "Announce new lines".** Off by default; description: "Off by default, so the screen reader is not flooded. At most once a second." (`uno.serial.speakHint`). When on: "Serial: {text}" (`uno.serial.spoken`), at most once a second, with "{count} earlier lines skipped. Serial: {text}" (`uno.serial.spokenMore`). Note: the plan said 1 per 2 s; the code uses 1000 ms. Report if it is still too chatty.
- Send and clear: field "Text to send to the board" (`uno.serial.input`), buttons "Send" (`uno.serial.send`) and "Clear" (`uno.serial.clear`). You hear "Sent: {text}" (`uno.serial.sent`) or "Serial monitor cleared." (`uno.serial.cleared`). Focus stays in the field.
- [ ] Pass  [ ] Fail

### E6. A fault is spoken once (4.1.3, 3.3.1, 2.4.3)
- Action: cause a run-stopping fault. The bench has no button for it; use the way the dev team provides (for example a damaged program in tests). Example text: "The board did not start within 5 seconds, so it was stopped. Press Run to try again." (`uno.fault.worker_timeout`).
- Expected: the text is spoken exactly once, as an alert (`role="alert"`), with the fault code shown LTR. Focus does not move. The polite region does not repeat it.
- **pending S4 (not in code yet):** the complete fault catalogue. Test only what you can trigger.
- [ ] Pass  [ ] Fail / [ ] Cannot trigger

### E7. Slow run: said once (4.1.3)
- Action: see E10 (CPU throttle). After a slow run starts.
- Expected: you hear "The board is running slower than real time." (`uno.speed.announce`) once, and the screen shows "The board runs slower than real time (about {speed} of normal speed on this computer)…" (`uno.speed.slow`).
- [ ] Pass  [ ] Fail

### E8. 200% zoom and 320 px reflow (1.4.4, 1.4.10)
- Action: browser zoom 200%, then a window 320 CSS px wide (or zoom 400%).
- Expected: the run controls wrap, the serial monitor scrolls only inside its own region, no two-dimensional page scroll, no clipped text. "Close the developer test board" (`uno.dev.close`) is reachable by keyboard.
- [ ] Pass  [ ] Fail

### E9. Windows forced colors (1.4.11, 1.4.1)
- Action: turn on a High Contrast theme (Alt+Shift+PrintScreen or Windows settings). Repeat the steps above.
- Expected: text, button borders, focus ring, board and servo drawing stay visible. LED state is also given in text (`uno.led.on` "on" / `uno.led.off` "off"), not by colour alone.
- [ ] Pass  [ ] Fail

### E10. 4x CPU throttle: Stop within 1 s (2.2.1, 4.1.3)
- Action: DevTools, Performance tab, CPU: 4x slowdown. Run "Blink", wait a few seconds, press "Stop" and time until you hear "Stopped".
- Expected: "Stopped" is heard within 1 second. No duplicate messages. Run works again.
- [ ] Pass  [ ] Fail  Measured time: ____

---

Tester / בודק: ________  Date / תאריך: ________  NVDA, browser, version: ________
