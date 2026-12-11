# EX-08, חלק 1: מנוע סרוו, מזיזים זרוע לזוויות / Servo, part 1: turn a horn to set angles

טיוטה של צוות TBI Lab, ממתינה לאישור הבעלים. Draft by the TBI Lab team, awaiting owner approval.

## עברית

**מצב היום (חשוב לדעת לפני השיעור):** השיעור הזה רץ היום רק בגרסת המפתחים (`VITE_UNO_DEV=1` בשרת הפיתוח, `npm run dev`; הכפתור „פתיחת לוח הבדיקה למפתחים”). בגרסה בנויה הדגל לא פועל. הוא לא קיים בגרסה הציבורית. התוכנית קבועה ואי אפשר לערוך אותה. היא מזיזה את הסרוו פעם אחת בלבד, לאורך פחות משנייה, ולא חוזרת על עצמה. מחסום שנפתח בלחצן (או בחיישן מרחק) מופיע בסוף כהרחבה לכיתה, והוא **עדיין לא ניתן להרצה באפליקציה**.

### המטרה
להבין שמנוע סרוו מקבל פולס חשמלי קצר, שרוחב הפולס קובע את הזווית, ולראות את הזרוע מגיעה ל-0, ל-90 ול-180 מעלות.

### רכיבים
- לוח Uno (ATmega328P)
- מנוע סרוו SG90 (באפליקציה: „מנוע סרוו SG90”)
- ספק מתח של המעבדה (PSU1; בפרויקט חדש הוא כבר קיים), מכוון ל-5 V. המודל מדמה סרוו רק בהזנה של 4.8–6.0 V; מחוץ לטווח הזה הסרוו נשאר במקומו.

### חיווט, הדק (pin) אחרי הדק
לסרוו אמיתי יש שלושה חוטים: חום (GND), אדום (הזנה) וכתום (אות). בבורר הרכיבים באפליקציה שלושת המסופים נקראים „אדמה (GND)”, „הזנה (VCC)” ו„אות בקרה (PWM)”.
1. הקוטב השלילי של הספק ל-GND בלוח.
2. „אדמה (GND)” של הסרוו (החוט החום) ל-GND בלוח.
3. „הזנה (VCC)” של הסרוו (החוט האדום) לקוטב החיובי של הספק (5 V).
4. „אות בקרה (PWM)” של הסרוו (החוט הכתום) ל-D9. זה ההדק שהתוכנית משתמשת בו.

דרך המקלדת: פתחו „חיבורים (רשימת טקסט)”. תחת „חיבור שתי נקודות” בחרו ב„נקודה ראשונה” רכיב ופין, ב„נקודה שנייה” רכיב ופין, ולחצו „חיבור”. חזרו על זה לכל אחד מהחיבורים.

אם אין לוח Uno על הקנבס, לוח הבדיקה מחבר לבד סרוו ל-D9 ומפעיל אותו מספק של 5 V, ואפשר לדלג על החיווט.

### התוכנית
זו התוכנית שרצה בפועל (הקובץ `servo_sweep.ino` שבבדיקות שלנו). היא משתמשת בספריית Servo (גרסה 1.3.0):

```cpp
#include <Servo.h>

Servo s;
byte step = 0;

void setup() {
  s.attach(9);
  s.write(0);
}

void loop() {
  unsigned long t = millis();
  if (step == 0 && t >= 200) { s.write(90); step = 1; }
  else if (step == 1 && t >= 400) { s.write(180); step = 2; }
  else if (step == 2 && t >= 600) { s.writeMicroseconds(1500); step = 3; }
  else if (step == 3 && t >= 800) { s.detach(); step = 4; }
}
```

הסבר שורה אחרי שורה, במילים פשוטות:
- `#include <Servo.h>`: טוענים ספרייה שיודעת ליצור את הפולסים של הסרוו.
- `Servo s;`: יוצרים „סרוו” אחד ונותנים לו את השם `s`.
- `byte step = 0;`: משתנה שזוכר באיזה שלב אנחנו (0 עד 4).
- `s.attach(9);`: מחברים את `s` להדק D9. מכאן הלוח שולח לשם פולס כל כ-20 מילישניות (אפנון רוחב פולס, PWM: רוחב הפולס קובע את הזווית).
- `s.write(0);`: מבקשים זווית של 0 מעלות.
- `millis()`: כמה מילישניות עברו מאז שהלוח התחיל לרוץ. התוכנית לא משתמשת ב-`delay`, אלא בודקת את השעון שוב ושוב.
- אחרי 200 מילישניות: 90 מעלות. אחרי 400: 180 מעלות. אחרי 600: `writeMicroseconds(1500)`, פולס של 1500 מיקרו-שניות במקום זווית. אחרי 800: `detach()`, הלוח מפסיק לשלוח פולסים.

הקשר בין פולס לזווית: ספריית Servo ממפה פולס של 544 עד 2400 מיקרו-שניות ל-0 עד 180 מעלות. לכן 1500 מיקרו-שניות הן בערך 93 מעלות (92.7 בחישוב), ולא בדיוק 90. אפשר לחשב בכיתה: (1500 פחות 544) חלקי 1856, כפול 180.

### שלבים
1. חברו את המעגל כמתואר (או התחילו בלי לוח Uno על הקנבס).
2. לחצו „פתיחת לוח הבדיקה למפתחים”.
3. בקבוצה „תוכנית להרצה” בחרו „סריקת סרוו”.
4. לחצו „הרצה”.
5. מתחת לבחירה מופיע ציור של זרוע וקשת, ומתחתיו טקסט. לפני הרצה כתוב „סרוו: לא פועל”, ובין ההרצה לפולס הראשון „סרוו: ממתין לאות הראשון”. בהרצה כתוב „סרוו: N מעלות”, והזרוע עוברת ל-0 (שמאל), ל-90 (למעלה), ל-180 (ימין) ולבסוף לכ-93.
6. אחרי 0.8 שנייה בלבד של זמן הלוח התוכנית מסתיימת, והזרוע נשארת בכ-93 מעלות. לחצו „עצירה”, והטקסט חוזר ל„סרוו: לא פועל”.
7. כדי לראות שוב: „הרצה” מחדש.

### מה רואים ושומעים
- הציור מוסתר מקורא מסך. הטקסט „סרוו: N מעלות” תמיד גלוי, והוא הגרסה הנגישה של הציור. הוא מתעדכן בכל מעלה שלמה.
- ההכרזה בקול של הזווית מוגבלת: לכל היותר פעם בשנייה, ורק אם הזווית השתנתה. הזווית הראשונה בהרצה לא מוקראת, כדי לא לחתוך את „פועל”. התוכנית כולה נמשכת 0.8 שנייה של זמן הלוח, ולכן קורא מסך צפוי לשמוע בעיקר את הזווית האחרונה ולא כל שלב. כדי לראות את השלבים אפשר לקרוא את הטקסט עצמו.
- תנועת הזרוע מכובה כשהמשתמש ביקש להפחית תנועה בהגדרות המערכת. הטקסט מתעדכן בכל מקרה.
- הזוויות מוסברות במילים ולא בצבע.

### כשזה לא עובד: מה האפליקציה באמת מדווחת
בהרצה של „סריקת סרוו” לא ראינו הודעת תקלה ייעודית לסרוו, ולכן אין כאן תרגיל תקלה מובנה. מה שאפשר לראות באמת:
1. **לפני הפולס הראשון:** הטקסט „סרוו: ממתין לאות הראשון”. אם הוא נשאר כך, שאלו את התלמידים אילו חיבורים אפשר לבדוק (D9, הזנה, GND). לא אימתנו מה האפליקציה מציגה כשהסרוו לא מחובר או לא מוזן, ולכן אל תבטיחו תוצאה מסוימת. נסו זאת לפני השיעור.
2. **„עצירה” ו„איפוס”:** שניהם מחזירים את הטקסט ל„סרוו: לא פועל”, כי אין זווית נוכחית.
3. **ההזנה מחוץ ל-4.8–6.0 V:** המודל מציג את הסרוו עומד במקומו, ובלשונית תוצאות המעגל מופיעה ההודעה „ההזנה מחוץ לטווח הממודל של 4.8–6.0 V: הסרוו מוצג כנשאר במקומו; סרוו אמיתי עשוי להתנהג אחרת.” לא בדקנו שההודעה מופיעה בהרצה של לוח Uno.

### שאלות לכיתה
1. מה האות ב-D9 עושה כדי לקבוע זווית? (רוחב הפולס: 544 מיקרו-שניות הן 0 מעלות, 2400 הן 180.)
2. למה `writeMicroseconds(1500)` נותן כ-93 מעלות ולא 90? (הטווח של הספרייה אינו סימטרי סביב 1500.)
3. מה השורה `detach()` עושה, ולמה הזרוע נשארת במקומה בציור? (הלוח מפסיק לשלוח פולסים. בסרוו אמיתי זה לא מבטיח שהזרוע תישאר בדיוק שם.)
4. למה התוכנית בודקת `millis()` ולא משתמשת ב-`delay`?
5. מי מספק את הזרם לסרוו: הלוח או הספק? למה לא מחברים אותו להדק אחר של הלוח?

### הערה למורה (45 דקות)
| דקות | פעילות |
|---|---|
| 0–10 | חיווט (4 חיבורים) ובדיקה ב„חיבורים (רשימת טקסט)”. |
| 10–15 | פתיחת לוח הבדיקה, בחירת „סריקת סרוו”, „הרצה”. |
| 15–25 | קריאת התוכנית והשוואה לשלבי הזרוע (שאלות 1, 2, 4). |
| 25–35 | חישוב פולס לזווית ביד, שאלות 3 ו-5. |
| 35–45 | סיכום והרחבה: תכננו על הנייר מחסום שנפתח בלחצן. |

- **נתונים אמיתיים:** הבדיקות שלנו מצפות לזוויות של כ-0, 90 ו-180 (בטווח של כמה מעלות) ולסוף של 92.7 ± 3 מעלות. אל תצפו למספר מדויק.
- **אין חזרה:** למרות השם „סריקה”, התוכנית עוברת על ארבעת השלבים פעם אחת ונגמרת. כדי לראות שוב לוחצים „הרצה”.
- **מגבלות המודל:** זרם ההזנה של הסרוו אינו ממודל. אין מומנט או עומס. סרוו אמיתי משתנה מיחידה ליחידה (חלק נעים כ-150 מעלות בלבד).
- **מה לא אומת:** לא הרצנו את השיעור הזה ידנית עם קורא מסך. הרשימה הידנית היא `docs/a11y/uno-lesson-sr-checklist.md`, ואין בה ובדף הזה הצהרה על עמידה בתקן נגישות.
- **דרישות:** Chrome או Edge בשולחן עבודה.

### הרחבה לכיתה: מחסום שנפתח בלחצן (לא ניתן להרצה עדיין)
בתוכנית הלימודים זה מחסום חשמלי: חיישן מרחק פותח את הסרוו, ואחרי זמן מה סוגר אותו. בשלב ראשון מחליפים את החיישן בלחצן רגעי. **אין לזה תוכנית בלוח הבדיקה, וה„סריקת סרוו” לא מגיבה ללחצן.** כך זה נראה, לדיון ולכתיבה ביד בלבד (לא נבדק ולא הורץ):

```cpp
#include <Servo.h>

Servo gate;

void setup() {
  gate.attach(9);
  pinMode(2, INPUT_PULLUP);
  gate.write(0);
}

void loop() {
  if (digitalRead(2) == LOW) {
    gate.write(90);
    delay(3000);
    gate.write(0);
  }
}
```

הלחצן מחובר בין D2 ל-GND. `INPUT_PULLUP` מפעיל נגד משיכה פנימי, ולכן לחיצה נקראת כ-`LOW`. בכיתה שלומדים נגד משיכה חיצוני ההסבר שונה, ראו את EX-03 (`uno-ex03-button.md`). הגרסה עם חיישן מרחק תבוא רק אחרי שיהיה שיעור לחיישן הזה.

---

## English

**Status today (read before the lesson):** this lesson runs only in the developer build (`VITE_UNO_DEV=1` under the dev server, `npm run dev`; the "Open the developer test board" button). The flag does nothing in a built bundle. It is not in the public version. The program is fixed and cannot be edited. It moves the servo once, over less than a second, and does not repeat. A barrier that opens with a button (or a distance sensor) is at the end as an extension for the class, and it **cannot be run in the app yet**.

### Goal
Understand that a servo gets a short electrical pulse, that the pulse width sets the angle, and watch the horn reach 0, 90 and 180 degrees.

### Parts
- Uno board (ATmega328P)
- SG90 servo (in the app: "SG90 servo")
- The lab power supply (PSU1; a new project already holds one), set to 5 V. The model simulates a servo only on a 4.8-6.0 V supply; outside that range the servo holds still.

### Wiring, pin by pin
A real servo has three wires: brown (GND), red (supply) and orange (signal). In the app's part the three terminals are called "Ground (GND)", "Supply (VCC)" and "Control signal (PWM)".
1. Supply negative to GND on the board.
2. Servo "Ground (GND)" (the brown wire) to GND on the board.
3. Servo "Supply (VCC)" (the red wire) to the supply positive (5 V).
4. Servo "Control signal (PWM)" (the orange wire) to D9. This is the pin the program uses.

Keyboard path: open "Connections (text list)". Under "Connect two points" choose a part and a pin for "First point", a part and a pin for "Second point", and press "Connect". Repeat for each connection.

If the canvas has no Uno board, the test board wires a servo to D9 by itself and powers it from a 5 V supply, so you can skip the wiring.

### The sketch
This is what really runs (the file `servo_sweep.ino` in our tests). It uses the Servo library (version 1.3.0):

```cpp
#include <Servo.h>

Servo s;
byte step = 0;

void setup() {
  s.attach(9);
  s.write(0);
}

void loop() {
  unsigned long t = millis();
  if (step == 0 && t >= 200) { s.write(90); step = 1; }
  else if (step == 1 && t >= 400) { s.write(180); step = 2; }
  else if (step == 2 && t >= 600) { s.writeMicroseconds(1500); step = 3; }
  else if (step == 3 && t >= 800) { s.detach(); step = 4; }
}
```

Line by line, in plain words:
- `#include <Servo.h>`: load a library that knows how to make the servo's pulses.
- `Servo s;`: create one "servo" and call it `s`.
- `byte step = 0;`: a variable that remembers which stage we are in (0 to 4).
- `s.attach(9);`: connect `s` to pin D9. From here the board sends it a pulse about every 20 milliseconds (pulse-width modulation: the width of the pulse sets the angle).
- `s.write(0);`: ask for 0 degrees.
- `millis()`: how many milliseconds have passed since the board started. The program does not use `delay`; it checks the clock again and again.
- After 200 ms: 90 degrees. After 400: 180 degrees. After 600: `writeMicroseconds(1500)`, a 1500 microsecond pulse instead of an angle. After 800: `detach()`, the board stops sending pulses.

How pulse and angle relate: the Servo library maps a pulse of 544 to 2400 microseconds to 0 to 180 degrees. So 1500 microseconds is about 93 degrees (92.7 by calculation), not exactly 90. The class can work it out: (1500 minus 544) divided by 1856, times 180.

### Steps
1. Wire the circuit as described (or start with no Uno board on the canvas).
2. Press "Open the developer test board".
3. In the "Program to run" group choose "Servo sweep".
4. Press "Run".
5. Below the choice you see a drawing of a horn and an arc, with text under it. Before a run it says "Servo: not running", and between Run and the first pulse "Servo: waiting for the first signal". While running it says "Servo: N degrees" and the horn goes to 0 (left), 90 (up), 180 (right) and finally about 93.
6. After only 0.8 seconds of board time the program is finished and the horn stays at about 93 degrees. Press "Stop" and the text goes back to "Servo: not running".
7. To watch again: press "Run" again.

### What you see and hear
- The drawing is hidden from screen readers. The text "Servo: N degrees" is always visible and is the accessible form of the drawing. It follows every whole degree.
- Speaking the angle aloud is limited: at most once a second, and only if the angle changed. The first angle of a run is not spoken, so "Running" is not cut off. The whole program lasts 0.8 seconds of board time, so a screen reader is likely to say mostly the last angle, not every step. To see the steps, read the text itself.
- The horn's motion is switched off if the user asked the system for reduced motion. The text updates either way.
- The angles are given in words, not by colour.

### When it does not work: what the app really reports
In the "Servo sweep" run we did not see a servo-specific fault message, so there is no built-in failure exercise here. What you can really see:
1. **Before the first pulse:** the text "Servo: waiting for the first signal". If it stays that way, ask the students which connections to check (D9, supply, GND). We did not verify what the app shows when the servo is unplugged or unpowered, so do not promise a particular result. Try it before the lesson.
2. **"Stop" and "Reset":** both return the text to "Servo: not running", because there is no current angle.
3. **Supply outside 4.8-6.0 V:** the model shows the servo holding still, and the circuit results show: "Supply outside the modelled 4.8–6.0 V range: the servo is shown holding still; a real one may behave differently." We did not check that this message appears in an Uno run.

### Questions for the class
1. What does the signal on D9 do to set an angle? (The pulse width: 544 microseconds is 0 degrees, 2400 is 180.)
2. Why does `writeMicroseconds(1500)` give about 93 degrees and not 90? (The library's range is not symmetric around 1500.)
3. What does `detach()` do, and why does the horn stay put in the drawing? (The board stops sending pulses. A real servo is not guaranteed to hold exactly there.)
4. Why does the program check `millis()` instead of using `delay`?
5. Who supplies the servo's current, the board or the supply? Why not connect it to another pin of the board?

### Teacher note (45 minutes)
| Minutes | Activity |
|---|---|
| 0-10 | Wiring (4 connections) and a check in "Connections (text list)". |
| 10-15 | Open the test board, choose "Servo sweep", "Run". |
| 15-25 | Read the sketch and compare it with the horn's stages (questions 1, 2, 4). |
| 25-35 | Work out pulse to angle by hand, questions 3 and 5. |
| 35-45 | Recap and extension: design a button-operated barrier on paper. |

- **Real numbers:** our tests expect angles of about 0, 90 and 180 (within a few degrees) and an end value of 92.7 plus or minus 3 degrees. Do not expect an exact number.
- **No repeat:** despite the name "sweep", the program goes through its four stages once and ends. Press "Run" to watch again.
- **Model limits:** the servo's supply current is not modelled. There is no torque or load. Real SG90 units vary (some travel only about 150 degrees).
- **Not verified:** we did not run this lesson by hand with a screen reader. The manual checklist is `docs/a11y/uno-lesson-sr-checklist.md`, and neither it nor this sheet claims accessibility-standard compliance.
- **Requirements:** Chrome or Edge on a desktop.

### Extension for the class: a barrier opened by a button (not runnable yet)
In the curriculum this is an electric barrier: a distance sensor opens the servo and, after a while, closes it. As a first step the sensor is replaced by a momentary push button. **There is no test-board program for this, and "Servo sweep" does not react to a button.** Here is how it looks, for discussion and for writing by hand only (not tested, not run):

```cpp
#include <Servo.h>

Servo gate;

void setup() {
  gate.attach(9);
  pinMode(2, INPUT_PULLUP);
  gate.write(0);
}

void loop() {
  if (digitalRead(2) == LOW) {
    gate.write(90);
    delay(3000);
    gate.write(0);
  }
}
```

The button goes between D2 and GND. `INPUT_PULLUP` turns on an internal pull-up resistor, so a press reads as `LOW`. In a class that teaches an external pull resistor the explanation differs; see the EX-03 notes. The distance-sensor version comes only after a lesson for that sensor exists.
