# EX-01: נורית מהבהבת על לוח Uno (ATmega328P) / Blink an LED on the Uno board (ATmega328P)

טיוטה של צוות TBI Lab, ממתינה לאישור הבעלים. Draft by the TBI Lab team, awaiting owner approval.

## עברית

**מצב היום (חשוב לדעת לפני השיעור):** השיעור הזה רץ היום רק בגרסת המפתחים (`VITE_UNO_DEV=1`, „לוח הבדיקה למפתחים”). הוא לא קיים בגרסה הציבורית, ואין עדיין דף בית עם דוגמאות לבחירה. המורה צריכה או צריך מחשב עם גרסת המפתחים, Chrome או Edge בשולחן עבודה. תוכנית ההבהוב היא תוכנית בדיקה קבועה: אי אפשר לערוך אותה בלוח הבדיקה.

### המטרה
לחבר נורית ונגד ללוח Uno, להריץ הבהוב, ולהבין למה הנגד חייב להיות שם.

### רכיבים
- לוח Uno (ATmega328P)
- נורית LED
- נגד, בערך 220 Ω

### חיווט, הדק (pin) אחרי הדק
1. D13 ל„הדק a” של הנגד.
2. „הדק b” של הנגד לאנודה (ההדק החיובי) של הנורית.
3. הקתודה של הנורית ל-GND בלוח.

דרך המקלדת: פתחו „חיבורים (רשימת טקסט)”. תחת „חיבור שתי נקודות” בחרו ב„נקודה ראשונה” רכיב ופין, ב„נקודה שנייה” רכיב ופין, ולחצו „חיבור”. התוצאה זהה לגרירת חוט בעכבר. חזרו על זה שלוש פעמים. הרשימה למטה („רשתות”) מראה מה מחובר למה, כך שאפשר לבדוק את החיווט בקריאה.

### התוכנית
זו התוכנית שרצה בפועל (הקובץ `blink.ino` שבבדיקות שלנו):

```cpp
void setup() { pinMode(13, OUTPUT); }
void loop() { digitalWrite(13, HIGH); delay(500); digitalWrite(13, LOW); delay(500); }
```

במילים פשוטות: הדק 13 הוא יציאה. הנורית נדלקת, מחכים חצי שנייה (500 מילישניות), היא נכבית, מחכים עוד חצי שנייה, וחוזרים על זה.

### שלבים
1. חברו את המעגל כמתואר.
2. לחצו „פתיחת לוח הבדיקה למפתחים”.
3. בקבוצה „תוכנית להרצה” בחרו „הבהוב”.
4. לחצו „הרצה”. הסטטוס עובר ל„מתחיל” ואז ל„פועל”.
5. התבוננו: נורית L שעל הלוח מהבהבת בערך כל חצי שנייה, והנורית שבמעגל מהבהבת יחד איתה.
6. לחצו „עצירה”. הסטטוס „נעצר”.
7. אפשר ללחוץ „איפוס” כדי להחזיר את הלוח למצב ההתחלה, ואז „הרצה” שוב.

כל הכפתורים הם כפתורים רגילים: Tab כדי להגיע, Space או Enter כדי להפעיל.

### מה רואים ושומעים
- טקסט ליד הלוח אומר „L: דולק” או „L: כבוי”, כך שהמצב ברור גם בלי לראות את הנורית (לא רק צבע).
- קורא מסך מקריא את שינויי המצב: „מתחיל”, „פועל”, „נעצר”. ההבהוב עצמו לא מוקרא, כדי לא להציף.
- הבהוב אחד בשנייה (חצי שנייה דולק, חצי שנייה כבוי) מתחת לסף של WCAG 2.3.1 (3 הבהובים בשנייה). לא מדדנו את הנורית שעל המסך. הסף חל על כל המחזור, דולק וכבוי יחד: מחזור קצר מ-⅓ שנייה חורג ממנו. בהשהיות שוות זה אומר השהיה קצרה מכ-0.167 שנייה לכל חצי (ראו הערה למורה).

### כשזה לא עובד: התקלה היא השיעור
1. הסירו את הנגד: חברו את D13 ישר לאנודה של הנורית (והקתודה נשארת על GND).
2. לחצו „הרצה”.
3. ההרצה נעצרת והסטטוס הופך ל„נעצר בגלל תקלה”. מופיע ההסבר, וזה כל הטקסט: „דרך אחד מפיני הלוח היה עובר זרם גדול מהמקסימום המוחלט שלו, 40 mA (אולי חסר נגד לנורית LED שב-D13?). הוסיפו נגד של כ-220 Ω בטור לנורית LED ולחצו על „הרצה”.” קורא המסך מקריא את התקלה פעם אחת, והקוד `pad_current_over_abs_max` מופיע לידה.
4. החזירו את הנגד ולחצו „הרצה” שוב. ההבהוב חוזר.

מה שהתלמידים רואים הוא ההסבר הכתוב והעצירה. אין ציור של נורית שרופה.

### שאלות לכיתה
1. למה הנגד נמצא בטור לנורית ולא במקום אחר? מה היה קורה לזרם בלעדיו?
2. מה צריך לשנות בתוכנית כדי שהנורית תהבהב פעמיים מהר יותר?
3. איזו שורה בתוכנית קובעת שהדק 13 הוא יציאה, ומה היה קורה בלעדיה?

### הערה למורה (45 דקות)
| דקות | פעילות |
|---|---|
| 0–10 | חיווט: נורית, נגד ו-D13/GND. אפשר בעכבר או ב„חיבורים (רשימת טקסט)”. |
| 10–15 | פתיחת לוח הבדיקה, בחירת „הבהוב”, „הרצה” ו„עצירה”. |
| 15–25 | דיון בתוכנית שורה אחרי שורה (שאלות 2 ו-3). |
| 25–35 | התקלה: להסיר את הנגד ולקרוא את ההסבר. |
| 35–45 | סיכום, שאלה 1, החזרת הנגד. |

- **שינוי ההשהיה:** בלוח הבדיקה אי אפשר לערוך את התוכנית היום, ולכן השאלה על שינוי `delay` היא שאלה לדיון בלבד, לא ניסוי בכלי. אל תבטיחו לתלמידים שהם יוכלו להריץ גרסה משלהם. אם בעתיד יהיה עריכה, כדאי להזהיר ממחזור (דולק וכבוי יחד) קצר מ-⅓ שנייה, כלומר השהיות שוות הקצרות מכ-0.167 שנייה (יותר מ-3 הבהובים בשנייה).
- **מה אומת ומה לא:** המבחנים האוטומטיים שלנו בודקים שהזרם בנורית שבמעגל מחושב בזמן ההרצה, ושבלי נגד ההרצה נעצרת עם ההסבר שלמעלה. לא בדקנו ידנית את ההבהוב של הנורית החיצונית על הקנבס ולא הרצנו את כל השיעור עם קורא מסך. רשימת הבדיקה הידנית נמצאת ב-`docs/a11y/uno-lesson-sr-checklist.md`. אין בה ובדף הזה הצהרה על עמידה בתקן נגישות.
- **דרישות:** Chrome או Edge בשולחן עבודה. הלוח רץ בדפדפן, ושום דבר לא נשלח החוצה.

---

## English

**Status today (read before the lesson):** this lesson runs only in the developer build (`VITE_UNO_DEV=1`, the "developer test board"). It is not in the public version, and there is no Home page with examples to pick yet. The teacher needs a desktop computer with the developer build, in Chrome or Edge. The blink program is a fixed test program: it cannot be edited in the test board.

### Goal
Wire an LED and a resistor to an Uno board, run a blink, and understand why the resistor must be there.

### Parts
- Uno board (ATmega328P)
- LED
- Resistor, about 220 Ω

### Wiring, pin by pin
1. D13 to terminal a of the resistor.
2. Terminal b of the resistor to the LED anode (the positive pin).
3. The LED cathode to GND on the board.

Keyboard path: open "Connections (text list)". Under "Connect two points" choose a part and a pin for "First point", a part and a pin for "Second point", and press "Connect". The result is the same as dragging a wire with the mouse. Do this three times. The "Nets" list below shows what is connected to what, so you can check the wiring by reading.

### The sketch
This is what really runs (the file `blink.ino` in our tests):

```cpp
void setup() { pinMode(13, OUTPUT); }
void loop() { digitalWrite(13, HIGH); delay(500); digitalWrite(13, LOW); delay(500); }
```

In plain words: pin 13 is an output. The LED turns on, the board waits half a second (500 milliseconds), the LED turns off, it waits another half second, and it repeats.

### Steps
1. Wire the circuit as described.
2. Press "Open the developer test board".
3. In the "Program to run" group choose "Blink".
4. Press "Run". The status goes to "Starting", then "Running".
5. Watch: the L light on the board blinks about every half second, and the LED in your circuit blinks with it.
6. Press "Stop". The status is "Stopped".
7. You can press "Reset" to put the board back at its starting state, then "Run" again.

All buttons are ordinary buttons: Tab to reach them, Space or Enter to press.

### What you see and hear
- A line of text next to the board says "L: on" or "L: off", so the state is clear without seeing the LED (it is not colour only).
- A screen reader announces state changes: "Starting", "Running", "Stopped". The blinking itself is not announced, so the reader is not flooded.
- One blink per second (half a second on, half off) is below the WCAG 2.3.1 threshold (3 flashes per second). We did not measure the LED on the screen. The limit applies to the whole on-plus-off period: a period shorter than 1/3 second exceeds it, which for equal delays means each delay shorter than about 0.167 s (see the teacher note).

### When it does not work: the failure is the lesson
1. Remove the resistor: wire D13 straight to the LED anode (the cathode stays on GND).
2. Press "Run".
3. The run stops and the status becomes "Stopped by a fault". This explanation appears, and this is the whole text: "A board pin would carry more than its 40 mA absolute maximum (is the LED on D13 missing a resistor?). Add a resistor of about 220 Ω in series with the LED, then press Run." A screen reader announces the fault once, and the code `pad_current_over_abs_max` is shown beside it.
4. Put the resistor back and press "Run" again. The blinking returns.

What students see is the written explanation and the stop. There is no picture of a burnt LED.

### Questions for the class
1. Why is the resistor in series with the LED and not somewhere else? What would happen to the current without it?
2. What would you change in the sketch to make the LED blink twice as fast?
3. Which line makes pin 13 an output, and what would happen without it?

### Teacher note (45 minutes)
| Minutes | Activity |
|---|---|
| 0–10 | Wiring: LED, resistor, D13/GND, with the mouse or with "Connections (text list)". |
| 10–15 | Open the test board, choose "Blink", "Run" and "Stop". |
| 15–25 | Discuss the sketch line by line (questions 2 and 3). |
| 25–35 | The failure: remove the resistor and read the explanation. |
| 35–45 | Recap, question 1, put the resistor back. |

- **Changing the delay:** the program cannot be edited in the test board today, so "change `delay`" is a discussion question, not an experiment in the tool. Do not promise students they can run their own version. If editing arrives later, warn against a whole on-plus-off period shorter than 1/3 second, that is equal delays shorter than about 0.167 s (more than 3 flashes per second).
- **What is verified and what is not:** our automated tests check that the LED current of the circuit is solved while it runs, and that without a resistor the run stops with the explanation above. We did not check by hand how the external LED on the canvas looks while blinking, and we did not run the whole lesson with a screen reader. The manual checklist is `docs/a11y/uno-lesson-sr-checklist.md`. Neither it nor this sheet claims accessibility-standard compliance.
- **Requirements:** Chrome or Edge on a desktop. The board runs in the browser and nothing is sent out.
