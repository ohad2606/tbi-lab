# EX-06: פוטנציומטר, מודדים מתח ורואים מספרים / Potentiometer: measure a voltage and see numbers

טיוטה של צוות TBI Lab, ממתינה לאישור הבעלים. Draft by the TBI Lab team, awaiting owner approval.

## עברית

**מצב היום (חשוב לדעת לפני השיעור):** השיעור הזה רץ היום רק בגרסת המפתחים (`VITE_UNO_DEV=1`, „לוח הבדיקה למפתחים”). הוא לא קיים בגרסה הציבורית. התוכנית קבועה ואי אפשר לערוך אותה. התוכנית הקיימת מדפיסה את הקריאה הגולמית (0 עד 1023), לא וולטים ולא אחוזים. גרסת הוולטים והאחוזים מופיעה בסוף כהרחבה לכיתה, והיא **עדיין לא ניתנת להרצה באפליקציה**.

### המטרה
להבין שהלוח מודד מתח ומתרגם אותו למספר בין 0 ל-1023, ולראות את המספר משתנה כשמזיזים פוטנציומטר.

### רכיבים
- לוח Uno (ATmega328P)
- פוטנציומטר
- ספק מתח של המעבדה (PSU1; בפרויקט חדש הוא כבר קיים), מכוון ל-5 V

### חיווט, הדק (pin) אחרי הדק
1. הקוטב השלילי של הספק ל-GND בלוח.
2. הקוטב החיובי של הספק ל„קצה B (פין 3)” של הפוטנציומטר.
3. „קצה A (פין 1)” של הפוטנציומטר ל-GND בלוח.
4. „זרוע W (פין 2)” של הפוטנציומטר (ה-wiper) ל-A0.
5. הקוטב החיובי של הספק גם ל-A3. התוכנית קוראת גם את A3, וכך המספר השני בכל שורה קבוע ושווה ל-1023.

דרך המקלדת: פתחו „חיבורים (רשימת טקסט)”. תחת „חיבור שתי נקודות” בחרו ב„נקודה ראשונה” רכיב ופין, ב„נקודה שנייה” רכיב ופין, ולחצו „חיבור”. חזרו על זה לכל אחד מחמשת החיבורים. הרשימה „רשתות” מראה מה מחובר למה.

### התוכנית
זו התוכנית שרצה בפועל (הקובץ `analog_serial.ino` שבבדיקות שלנו). היא מדפיסה בקצב של 115200 באוד:

```cpp
void setup() {
  Serial.begin(115200);
}

void loop() {
  int a0 = analogRead(A0);
  unsigned long t0 = micros();
  int a3 = analogRead(A3);
  unsigned long dt = micros() - t0;
  Serial.print(a0);
  Serial.print(' ');
  Serial.print(a3);
  Serial.print(' ');
  Serial.println(dt);
  delay(2);
}
```

במילים פשוטות: הלוח קורא את המתח ב-A0 וב-A3 ומתרגם כל אחד למספר בין 0 (0 V) ל-1023 (5 V). אחרי זה הוא מודד כמה מיקרו-שניות לקח לו לקרוא את A3, ומדפיס שורה: `A0 A3 זמן`. בין שורה לשורה הוא מחכה 2 מילישניות, ולכן השורות רבות ומהירות.

### שלבים
1. חברו את המעגל כמתואר.
2. לחצו „פתיחת לוח הבדיקה למפתחים”.
3. בקבוצה „תוכנית להרצה” בחרו „קריאת פוטנציומטר”.
4. לחצו „הרצה”.
5. בצג הטורי (בתוכנית הלימודים: מסוף) ראו שורות כמו `512 1023 112`. המספר הראשון הוא A0, והוא הקריאה של הפוטנציומטר. במרכז הוא בערך 512 (ייתכן הפרש של ספרה או שתיים).
6. בחרו את הפוטנציומטר על הקנבס (Tab ואז Enter). בשדה „מחוון” השתמשו במקשים: End לקצה העליון (בערך 1023), Home לקצה התחתון (בערך 0), חצים לצעדים קטנים. השינוי נקלט בזמן ההרצה, בלי עצירה והרצה מחדש. הקריאה החיה מופיעה בצג הטורי ואינה מוכרזת מעצמה: מהמחוון לוחצים Tab עד שמגיעים לצג הטורי וקוראים אותו שם.
7. לחצו „עצירה”.

אם הקנבס ריק מלוח Uno, לוח הבדיקה מציג מחוון משלו בשם „פוטנציומטר על A0”. חצים מזיזים ב-0.1 V, PageUp ו-PageDown ב-0.5 V, והוא מראה מתח וגם „הלוח אמור לקרוא בערך N מתוך 1023”.

### מה רואים ושומעים
- הצג הטורי („צג טורי”) מציג את המהירות „115200 באוד” ואת השורות. הוא אזור טקסט שאפשר להגיע אליו ב-Tab ולגלול בחצים.
- הקראת שורות חדשות בקול כבויה כברירת מחדל. אפשר להפעיל אותה בכפתור „הקראה בקול של טקסט טורי חדש”, והיא מקריאה לכל היותר פעם בשנייה, כדי שקורא המסך לא יוצף. מומלץ לקרוא את הערכים דרך האזור עצמו, או להשתמש בהקראה רק אחרי שהפוטנציומטר עמד במקום.
- הערך של המחוון מוקרא כוולטים, למשל „2.5 וולט”. אין צורך בגרירה: הכול אפשרי במקלדת.
- השורות אינן דורשות צבע כדי להבין אותן.

### כשזה לא עובד: התקלה היא השיעור
תנו לתלמידים לנחש לפני שמריצים, ואז לבדוק:
1. **מוודאים שהתמונה נכונה:** שימו את המחוון על End ואז על Home. המספר הראשון חייב להגיע לכ-1023 ולכ-0. אם הוא נשאר במקום, A0 לא מחובר לזרוע: בדקו ב„חיבורים (רשימת טקסט)” לאיזו רשת A0 שייך.
2. **ניתוק A3:** נתקו את A3 מהספק ולחצו „הרצה”. ההרצה נעצרת, הסטטוס הוא „נעצר בגלל תקלה” ומופיע ההסבר: „התוכנית קוראת כניסה אנלוגית שהסימולטור לא יכול למדוד כאן (שום דבר לא מחובר אליה, מתח ייחוס חיצוני ב-AREF, או ערוץ פנימי). ההרצה נעצרה כדי לא להציג קריאה מומצאת.” הלוח לא ממציא מספר לכניסה שאין עליה מתח מוגדר. החזירו את החיבור ולחצו „הרצה”.
3. **זרוע על הדק אחר:** חברו את הזרוע ל-A1 במקום ל-A0 והריצו. התוכנית קוראת את A0, ועכשיו שום דבר לא מחובר אליו, ולכן מופיעה אותה תקלה: „נעצר בגלל תקלה” ואותו הסבר. שאלו את התלמידים מה משותף לשני המקרים (כניסה שאין עליה מתח).

### שאלות לכיתה
1. מה המספר שמצפים לראות כשהזרוע באמצע, ולמה? (המתח באמצע הוא חצי מ-5 V.)
2. איך מהקריאה (למשל 512) מחשבים את המתח בוולטים? (קריאה חלקי 1023 כפול 5.)
3. למה בכל שורה יש מספר שלישי, ומה הוא מודד?

### הערה למורה (45 דקות)
| דקות | פעילות |
|---|---|
| 0–12 | חיווט (5 חיבורים) ובדיקה ב„חיבורים (רשימת טקסט)”. |
| 12–17 | פתיחת לוח הבדיקה, בחירת „קריאת פוטנציומטר”, „הרצה”. |
| 17–27 | הזזת המחוון והשוואה לשאלות 1 ו-2. |
| 27–37 | התקלות: ניחוש, ניסוי, דיון. |
| 37–45 | סיכום. הרחבה: חישוב הוולטים ביד (או בגיליון). |

- **נתונים אמיתיים:** הקריאה במרכז היא בערך 512, בטווח של מספר ספרות. אנחנו בודקים אוטומטית שהקריאה ב-A0 עוקבת אחרי המחוון בטווח של 2 ספרות. אל תצפו למספר מדויק.
- **עומס:** השורות רבות מאוד (כל 2 מילישניות בזמן אמת). על מחשב חלש הלוח רץ לאט מהזמן האמיתי, ומוצגת הודעה על כך. הצג הטורי שומר רק את השורות החדשות ביותר.
- **מה לא אומת:** לא הרצנו את השיעור הזה ידנית עם קורא מסך. הרשימה הידנית היא `docs/a11y/uno-lesson-sr-checklist.md` (שלבים H3 ו-H5), ואין בה ובדף הזה הצהרה על עמידה בתקן נגישות.
- **דרישות:** Chrome או Edge בשולחן עבודה.

### הרחבה לכיתה (עדיין לא ניתנת להרצה באפליקציה)
התוכנית שבתוכנית השיעורים מחשבת וולטים ואחוזים, ועוד לא קיימת כתוכנית בלוח הבדיקה. כך היא נראית, לדיון ולכתיבה ביד בלבד:

```cpp
void loop() {
  int raw = analogRead(A0);
  float volts = raw * 5.0 / 1023;
  int percent = map(raw, 0, 1023, 0, 100);
  Serial.print(volts);
  Serial.print(" V, ");
  Serial.print(percent);
  Serial.println(" %");
  delay(200);
}
```

---

## English

**Status today (read before the lesson):** this lesson runs only in the developer build (`VITE_UNO_DEV=1`, the "developer test board"). It is not in the public version. The program is fixed and cannot be edited. The existing program prints the raw reading (0 to 1023), not volts or percent. The volts and percent version is at the end as an extension for the class, and it **cannot be run in the app yet**.

### Goal
Understand that the board measures a voltage and turns it into a number from 0 to 1023, and watch the number change when you move a potentiometer.

### Parts
- Uno board (ATmega328P)
- Potentiometer
- The lab power supply (PSU1; a new project already holds one), set to 5 V

### Wiring, pin by pin
1. Supply negative to GND on the board.
2. Supply positive to "End B (pin 3)" of the potentiometer.
3. Potentiometer "End A (pin 1)" to GND on the board.
4. Potentiometer "Wiper W (pin 2)" to A0.
5. Supply positive also to A3. The program reads A3 too, so the second number on every line is steady and equals 1023.

Keyboard path: open "Connections (text list)". Under "Connect two points" choose a part and a pin for "First point", a part and a pin for "Second point", and press "Connect". Repeat for each of the five connections. The "Nets" list shows what is connected to what.

### The sketch
This is what really runs (the file `analog_serial.ino` in our tests). It prints at 115200 baud:

```cpp
void setup() {
  Serial.begin(115200);
}

void loop() {
  int a0 = analogRead(A0);
  unsigned long t0 = micros();
  int a3 = analogRead(A3);
  unsigned long dt = micros() - t0;
  Serial.print(a0);
  Serial.print(' ');
  Serial.print(a3);
  Serial.print(' ');
  Serial.println(dt);
  delay(2);
}
```

In plain words: the board reads the voltage on A0 and on A3 and turns each into a number from 0 (0 V) to 1023 (5 V). Then it measures how many microseconds the A3 read took and prints one line: `A0 A3 time`. It waits 2 milliseconds between lines, so there are many lines, fast.

### Steps
1. Wire the circuit as described.
2. Press "Open the developer test board".
3. In the "Program to run" group choose "Potentiometer reading".
4. Press "Run".
5. In the serial monitor you see lines like `512 1023 112`. The first number is A0, the potentiometer reading. At the middle it is about 512 (a count or two off is normal).
6. Select the potentiometer on the canvas (Tab, then Enter). In its "slider" field use keys: End for the top (about 1023), Home for the bottom (about 0), arrow keys for small steps. The change is picked up while it runs, with no Stop and Run. The live reading appears in the serial monitor and is not announced by itself: from the slider press Tab until you reach the serial monitor, and read it there.
7. Press "Stop".

If the canvas has no Uno board, the test board shows its own slider, "Potentiometer on A0". Arrow keys move it by 0.1 V, PageUp and PageDown by 0.5 V, and it shows the voltage and "The board should read about N out of 1023".

### What you see and hear
- The serial monitor ("Serial monitor") shows the speed "115200 baud" and the lines. It is a text area you can reach with Tab and scroll with the arrow keys.
- Reading new lines aloud is off by default. You can turn it on with the "Read new serial text aloud" button; it reads at most once a second so a screen reader is not flooded. We suggest reading the values from the text area itself, or using the aloud option only once the potentiometer has stopped moving.
- The slider value is spoken in volts, for example "2.5 volts". No dragging is needed: everything works from the keyboard.
- The lines need no colour to be understood.

### When it does not work: the failure is the lesson
Let students guess before running, then check:
1. **Check the picture is right:** put the slider on End, then on Home. The first number must reach about 1023 and about 0. If it stays put, A0 is not on the wiper: check in "Connections (text list)" which net A0 belongs to.
2. **Unplug A3:** disconnect A3 from the supply and press "Run". The run stops, the status is "Stopped by a fault", and this explanation appears: "The program reads an analog input the simulator cannot measure here (nothing connected to it, an external AREF reference, or an internal channel). The run was stopped instead of showing a made-up reading." The board does not invent a number for an input with no defined voltage. Put the wire back and press "Run".
3. **Wiper on another pin:** wire the wiper to A1 instead of A0 and run. The program reads A0, and now nothing is connected to it, so the same fault appears: "Stopped by a fault" and the same explanation. Ask students what the two cases share (an input with no voltage on it).

### Questions for the class
1. What number do you expect with the wiper in the middle, and why? (The voltage is half of 5 V.)
2. How do you get the voltage in volts from a reading (say 512)? (Reading divided by 1023, times 5.)
3. Why is there a third number on every line, and what does it measure?

### Teacher note (45 minutes)
| Minutes | Activity |
|---|---|
| 0–12 | Wiring (5 connections) and a check in "Connections (text list)". |
| 12–17 | Open the test board, choose "Potentiometer reading", "Run". |
| 17–27 | Move the slider and compare with questions 1 and 2. |
| 27–37 | The failures: guess, try, discuss. |
| 37–45 | Recap. Extension: compute the volts by hand (or in a spreadsheet). |

- **Real numbers:** the middle reading is about 512, give or take a count or two. Our automated tests check that the A0 reading follows the slider within 2 counts. Do not expect an exact number.
- **Load:** lines are very frequent (every 2 ms of board time). On a weak computer the board runs slower than real time and a notice says so. The serial monitor keeps only the newest lines.
- **Not verified:** we did not run this lesson by hand with a screen reader. The manual checklist is `docs/a11y/uno-lesson-sr-checklist.md` (steps H3 and H5), and neither it nor this sheet claims accessibility-standard compliance.
- **Requirements:** Chrome or Edge on a desktop.

### Extension for the class (not runnable in the app yet)
The program in the lesson plan computes volts and percent, and it does not exist yet as a test-board program. Here it is for discussion and for writing by hand only:

```cpp
void loop() {
  int raw = analogRead(A0);
  float volts = raw * 5.0 / 1023;
  int percent = map(raw, 0, 1023, 0, 100);
  Serial.print(volts);
  Serial.print(" V, ");
  Serial.print(percent);
  Serial.println(" %");
  delay(200);
}
```
