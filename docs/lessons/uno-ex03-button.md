# EX-03: לחצן רגעי מדליק נורית / A push button lights an LED

טיוטה של צוות TBI Lab, ממתינה לאישור הבעלים. Draft by the TBI Lab team, awaiting owner approval.

## עברית

**מצב היום (חשוב לדעת לפני השיעור):** השיעור הזה רץ היום רק בגרסת המפתחים (`VITE_UNO_DEV=1`, „לוח הבדיקה למפתחים”). הוא לא קיים בגרסה הציבורית. התוכנית שמריצים היא „שלום טורי”, תוכנית בדיקה קבועה שאי אפשר לערוך. הלחצן בה מחובר עם **נגד משיכה פנימי** (`INPUT_PULLUP`). הווריאנט של **נגד משיכה חיצוני** (כמו שלומדים בכיתה) **עדיין לא ניתן להרצה באפליקציה**. הוא מופיע בסוף כהשוואה לכיתה בלבד.

### המטרה
לחבר לחצן רגעי להדק D2, ולראות שלחיצה משנה את מה שהלוח קורא, מדליקה נורית, ומדפיסה הודעה במסוף (Serial). וגם להבין למה הכניסה צריכה נגד משיכה.

### רכיבים
- לוח Uno (ATmega328P)
- לחצן רגעי (push button)
- נורית LED ונגד, בערך 220 Ω (כמו ב-EX-01). אפשר גם בלעדיהם: נורית L שעל הלוח מחוברת ל-D13.

### חיווט, הדק אחרי הדק
1. D2 ל„הדק a” של הלחצן.
2. „הדק b” של הלחצן ל-GND בלוח.
3. (אופציונלי) D13 לנגד, הנגד לאנודה של הנורית, והקתודה ל-GND, כמו ב-EX-01.

דרך המקלדת: פתחו „חיבורים (רשימת טקסט)”. תחת „חיבור שתי נקודות” בחרו ב„נקודה ראשונה” רכיב והדק, ב„נקודה שנייה” רכיב והדק, ולחצו „חיבור”. התוצאה זהה לגרירת חוט בעכבר.

### התוכנית (נגד משיכה פנימי)
זו אותה תוכנית של EX-00 (`button_serial.ino`). החלק שקשור ללחצן:

```cpp
pinMode(BUTTON, INPUT_PULLUP);   // BUTTON = 2
...
int b = digitalRead(BUTTON);
if (b != last) {
  last = b;
  digitalWrite(LED, b == LOW ? HIGH : LOW);   // LED = 13
  Serial.println(b == LOW ? "pressed" : "released");
}
```

במילים פשוטות: `INPUT_PULLUP` מפעיל בתוך השבב נגד שמושך את D2 ל-5 V. כשהלחצן לא לחוץ, הכניסה קוראת `HIGH`. כשלוחצים, הלחצן מחבר את D2 ל-GND והכניסה קוראת `LOW`. לכן בתוכנית **לחיצה היא `LOW`**, והנורית נדלקת כש-`b == LOW`. הלוח מדפיס `pressed` בלחיצה ו-`released` בשחרור.

### שלבים
1. חברו את המעגל כמתואר.
2. לחצו „פתיחת לוח הבדיקה למפתחים”, ובקבוצה „תוכנית להרצה” בחרו „שלום טורי”.
3. לחצו „הרצה”. ב„צג טורי” מופיע `ready`. הנורית כבויה.
4. לחצו על הלחצן בקנבס: Tab עד אליו והחזיקו Space (או Enter), או לחיצה בעכבר. הנורית נדלקת, ו„צג טורי” מציג `pressed`.
5. שחררו. הנורית נכבית, ומופיע `released`.
6. „עצירה” עוצרת את התוכנית.

### מה רואים ושומעים
- קורא מסך אומר „הכפתור {שם} נלחץ.” ו„הכפתור {שם} שוחרר.” פעם אחת לכל לחיצה ושחרור, לא לכל שינוי במעגל. לחיצה קצרה מאוד, שמתחילה ונגמרת לפני שהמשפט הקודם הוקרא, עלולה לא להישמע בכלל. ההכרזה על „שוחרר” עשויה להתעכב עד כ-700 מילישניות.
- השורות `pressed` ו-`released` ב„צג טורי” נשארות כטקסט, כך שמה שקרה אפשר לקרוא גם אחרי שהלחיצה הסתיימה.
- מצב הנורית ב„L: דולק” / „L: כבוי” כמו ב-EX-01 (לא רק צבע).

### כשזה לא עובד: אין לנו תקלה מאומתת לשיעור הזה
לא מצאנו אצלנו תקלה שמופיעה באפליקציה ושמתאימה לשיעור הזה, ולכן לא כתבנו „התקלה היא השיעור”. אם מחברים את הנורית ל-D13 בלי נגד, זה אותו ניסוי כמו ב-EX-01, אבל לא בדקנו אותו עם התוכנית הזו.

### נגד משיכה חיצוני: כך זה בכיתה; בסימולטור עדיין לא (לא ניתן להרצה)
בתוכנית הלימודים ובחוברות התלמיד לומדים לחבר נגד משיכה (pull-down) **חיצוני**, ולא `INPUT_PULLUP`. **אין היום תוכנית בלוח הבדיקה שקוראת לחצן כך, ולא בדקנו מה הסימולטור מראה אם בונים את המעגל הזה.** לכן זה לדיון ולשרטוט על נייר בלבד:

- חיבור: מקור 5 V ללחצן, הלחצן ל-D2, ובין D2 ל-GND נגד, בדרך כלל כ-10 kΩ. זה נגד משיכה (pull-down).
- בתוכנית: `pinMode(2, INPUT);` ואחר כך `digitalRead(2)`.
- הקריאה: כשהלחצן לא לחוץ, הנגד מושך את D2 ל-GND, והכניסה קוראת `LOW`. כשלוחצים, D2 מחובר ל-5 V והכניסה קוראת `HIGH`. כאן **לחיצה היא `HIGH`**.

זו המלכודת ההיא: בנגד חיצוני לחיצה היא `HIGH`, ובפנימי (`INPUT_PULLUP`) לחיצה היא `LOW`. תלמידים שלמדו את הראשון עלולים להתבלבל מהשני, ולכן כדאי להשוות ביניהם על הלוח לפני שמריצים.

### שאלות לכיתה
1. בלי נגד משיכה, מה קורא D2 כשהלחצן לא לחוץ? (לדיון: הכניסה „צפה”, ואין תשובה בטוחה.)
2. למה בתוכנית הזו לחיצה נקראת `LOW`? איזה חלק בחיווט גורם לכך?
3. מה בדיוק משתנה בחיווט ובקוד אם עוברים לנגד משיכה חיצוני? מה קורה לערך שהתוכנית קוראת בלחיצה?

### הערה למורה (45 דקות)
| דקות | פעילות |
|---|---|
| 0–10 | חיווט: לחצן בין D2 ל-GND, ואופציונלית נורית ונגד. |
| 10–15 | „שלום טורי”, „הרצה”, לחיצה והחזקה של הלחצן. |
| 15–25 | קריאת הקוד: `INPUT_PULLUP`, `LOW` בלחיצה (שאלות 1 ו-2). |
| 25–40 | נגד משיכה חיצוני על הנייר ובלוח אמיתי, אם יש (שאלה 3). |
| 40–45 | סיכום. |

- **מה אומת ומה לא:** מבחן אוטומטי שלנו (`unoCircuitRun.test.ts`) בונה בדיוק את החיווט הזה (לחצן בין D2 ל-GND ונורית על D13) ובודק ש-D2 נקרא גבוה כשהלחצן פתוח, נמוך בלחיצה, ושהנורית מקבלת זרם רק בלחיצה. לא הרצנו את כל השיעור עם קורא מסך. אין בדף הזה הצהרה על עמידה בתקן נגישות.
- **דרישות:** Chrome או Edge בשולחן עבודה. הלוח רץ בדפדפן, ושום דבר לא נשלח החוצה.

---

## English

**Status today (read before the lesson):** this lesson runs only in the developer build (`VITE_UNO_DEV=1`, the "developer test board"). It is not in the public version. The program you run is "Hello Serial", a fixed test program that cannot be edited. Its button uses the **internal pull-up resistor** (`INPUT_PULLUP`). The **external pull-down resistor** variant (as taught in class) **cannot run in the app yet**. It appears at the end as a classroom comparison only.

### Goal
Wire a push button to pin D2, see that a press changes what the board reads, lights an LED, and prints a message on the Serial terminal. And understand why the input needs a pull resistor.

### Parts
- Uno board (ATmega328P)
- Push button
- LED and a resistor of about 220 Ω (as in EX-01). You can also skip them: the L light on the board is on D13.

### Wiring, pin by pin
1. D2 to terminal a of the button.
2. Terminal b of the button to GND on the board.
3. (Optional) D13 to a resistor, the resistor to the LED anode, and the cathode to GND, as in EX-01.

Keyboard path: open "Connections (text list)". Under "Connect two points" choose a part and a pin for "First point", a part and a pin for "Second point", and press "Connect". The result is the same as dragging a wire with the mouse.

### The sketch (internal pull-up)
This is the same program as EX-00 (`button_serial.ino`). The button part:

```cpp
pinMode(BUTTON, INPUT_PULLUP);   // BUTTON = 2
...
int b = digitalRead(BUTTON);
if (b != last) {
  last = b;
  digitalWrite(LED, b == LOW ? HIGH : LOW);   // LED = 13
  Serial.println(b == LOW ? "pressed" : "released");
}
```

In plain words: `INPUT_PULLUP` turns on a resistor inside the chip that pulls D2 up to 5 V. With the button not pressed, the input reads `HIGH`. When you press, the button connects D2 to GND and the input reads `LOW`. So in this program **a press is `LOW`**, and the LED turns on when `b == LOW`. The board prints `pressed` on a press and `released` on release.

### Steps
1. Wire the circuit as described.
2. Press "Open the developer test board", and in the "Program to run" group choose "Hello Serial".
3. Press "Run". The "Serial monitor" shows `ready`. The LED is off.
4. Press the button on the canvas: Tab to it and hold Space (or Enter), or click with the mouse. The LED turns on and the "Serial monitor" shows `pressed`.
5. Release. The LED turns off and `released` appears.
6. "Stop" stops the program.

### What you see and hear
- A screen reader says "Button {name} pressed." and "Button {name} released." once per press and release, not per change in the circuit. A very short press that starts and ends before the previous sentence was read may not be heard at all. The "released" announcement can lag by up to about 700 ms.
- The `pressed` and `released` lines in the "Serial monitor" stay as text, so what happened can be read after the press is over.
- The LED state is shown as "L: on" / "L: off" as in EX-01 (not colour only).

### When it does not work: we have no verified failure for this lesson
We found no failure in the app that fits this lesson, so we did not write "the failure is the lesson". Wiring the LED to D13 without a resistor is the same experiment as EX-01, but we did not check it with this program.

### External pull-down resistor: this is how it is in class; in the simulator not yet (not runnable)
The curriculum and the student booklets teach wiring an **external** pull-down resistor, not `INPUT_PULLUP`. **Today there is no program in the test board that reads a button this way, and we did not check what the simulator shows if you build this circuit.** So this is for discussion and drawing on paper only:

- Wiring: 5 V to the button, the button to D2, and between D2 and GND a resistor, usually about 10 kΩ. This is the pull-down resistor.
- In the program: `pinMode(2, INPUT);` and then `digitalRead(2)`.
- The reading: with the button not pressed, the resistor pulls D2 to GND and the input reads `LOW`. When you press, D2 is connected to 5 V and the input reads `HIGH`. Here **a press is `HIGH`**.

This is the trap: with an external resistor a press is `HIGH`, with the internal one (`INPUT_PULLUP`) a press is `LOW`. Students who learned the first may be confused by the second, so compare them on paper before running.

### Questions for the class
1. Without a pull resistor, what does D2 read when the button is not pressed? (For discussion: the input "floats", and there is no safe answer.)
2. Why is a press read as `LOW` in this program? Which part of the wiring causes it?
3. What exactly changes in the wiring and in the code if we move to an external pull-down resistor? What happens to the value the program reads when pressed?

### Teacher note (45 minutes)
| Minutes | Activity |
|---|---|
| 0–10 | Wiring: a button between D2 and GND, and optionally an LED and a resistor. |
| 10–15 | "Hello Serial", "Run", press and hold the button. |
| 15–25 | Read the code: `INPUT_PULLUP`, `LOW` on a press (questions 1 and 2). |
| 25–40 | External pull-down on paper, and on a real board if you have one (question 3). |
| 40–45 | Recap. |

- **What is verified and what is not:** one of our automated tests (`unoCircuitRun.test.ts`) builds exactly this wiring (a button between D2 and GND and an LED on D13) and checks that D2 reads high with the button open, low when pressed, and that the LED gets current only while pressed. We did not run the whole lesson with a screen reader. This page makes no accessibility-standard compliance claim.
- **Requirements:** Chrome or Edge on a desktop. The board runs in the browser and nothing is sent out.
