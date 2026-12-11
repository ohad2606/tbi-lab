# EX-00: שלום מהלוח, מסוף (Serial) לפני הנורית / Hello from the board: the Serial terminal before the LED

טיוטה של צוות TBI Lab, ממתינה לאישור הבעלים. Draft by the TBI Lab team, awaiting owner approval.

## עברית

**מצב היום (חשוב לדעת לפני השיעור):** השיעור הזה רץ היום רק בגרסת המפתחים (`VITE_UNO_DEV=1`, „לוח הבדיקה למפתחים”). הוא לא קיים בגרסה הציבורית, ואין עדיין דף בית עם דוגמאות לבחירה. התוכנית היא תוכנית בדיקה קבועה בשם „שלום טורי”: אי אפשר לערוך אותה. היא מדפיסה `ready`, ולא `שלום`. תוכנית `Serial.println("שלום")` משלכם **עדיין לא ניתנת להרצה באפליקציה** (ראו „בהמשך” בסוף).

### המטרה
להבין שהלוח יכול „לדבר” עם המחשב: הוא שולח טקסט דרך מסוף (Serial), ואנחנו קוראים אותו על המסך ואפילו עונים לו. כך מתחילים לפני שמחברים נורית, כי זה הכלי שבעזרתו בודקים כל תוכנית אחר כך.

בתוכנית של משרד החינוך „מבוא למערכות משובצות מחשב” (כיתה י') הפרק הראשון הוא `Serial.print` למסוף, לפני הנורית. בחוברות אחרות של המשרד מתחילים בנורית. בחרנו לפתוח במסוף, ולכן השיעור הזה בא לפני EX-01.

### מילון קצר
- **מסוף (Serial):** הקו שבו הלוח שולח למחשב טקסט (ומקבל ממנו). בתוכנית „מבוא למערכות משובצות מחשב” קוראים לצג הטקסט „מסוף”, ובחוברת התלמיד „מסך סריאלי”. באפליקציה הוא נקרא „צג טורי”.
- **באוד (baud):** כמה סימנים בשנייה עוברים בקו. כאן 9600.
- **הדק (pin):** נקודת החיבור של הלוח, למשל D2 או D13.

### רכיבים
- לוח Uno (ATmega328P). זה הכול בשביל החלק הראשון.
- אופציונלי, לחלק השני: לחצן רגעי (push button). בלי נורית ובלי נגד: נורית L שעל הלוח מספיקה.

### חיווט
- לחלק הראשון (טקסט בלבד): אין חיווט.
- לחלק השני (לחצן): „הדק a” של הלחצן ל-D2, ו„הדק b” ללחצן ל-GND בלוח. אותו חיווט כמו ב-EX-03.

דרך המקלדת: פתחו „חיבורים (רשימת טקסט)”. תחת „חיבור שתי נקודות” בחרו ב„נקודה ראשונה” רכיב ופין, ב„נקודה שנייה” רכיב ופין, ולחצו „חיבור”. התוצאה זהה לגרירת חוט בעכבר.

### התוכנית
זו התוכנית שרצה בפועל (הקובץ `button_serial.ino` שבבדיקות שלנו, מועתק כמו שהוא):

```cpp
// Lesson-shaped test sketch: button (INPUT_PULLUP) -> LED, Serial at 9600, and a 1 s time marker.
const int BUTTON = 2, MARK = 8, LED = 13;
int last = HIGH;
unsigned long nextMs = 1000;

void setup() {
  pinMode(LED, OUTPUT);
  pinMode(MARK, OUTPUT);
  pinMode(BUTTON, INPUT_PULLUP);
  Serial.begin(9600);
  Serial.println("ready");
}

void loop() {
  int b = digitalRead(BUTTON);
  if (b != last) {
    last = b;
    digitalWrite(LED, b == LOW ? HIGH : LOW);
    Serial.println(b == LOW ? "pressed" : "released");
  }
  unsigned long m = millis();
  if (m >= nextMs) {
    unsigned long u = micros();
    digitalWrite(MARK, !digitalRead(MARK)); // the pad edge is the time stamp the test compares
    nextMs += 1000;
    Serial.print("t ");
    Serial.print(m);
    Serial.print(' ');
    Serial.println(u);
  }
  if (Serial.available()) {
    Serial.print("got ");
    Serial.println((char)Serial.read());
  }
}
```

במילים פשוטות, שלושה דברים:
1. ב-`setup` הלוח פותח את המסוף במהירות 9600 באוד ומדפיס `ready`. `Serial.println` מדפיס ועובר לשורה חדשה.
2. פעם בשנייה הוא מדפיס שורה כמו `t 1000 1000412`: אחרי `t` בא הזמן במילישניות מאז ההפעלה (`millis()`), ואז הזמן במיקרושניות (`micros()`). המספרים המדויקים משתנים.
3. כל תו שאתם שולחים אליו חוזר בשורה `got` ואחריו התו. בנוסף הוא מדפיס `pressed` ו-`released` כשלוחצים על לחצן שבין D2 ל-GND, ומדליק את D13 בזמן הלחיצה (עוד על זה ב-EX-03).

### שלבים
1. לחצו „פתיחת לוח הבדיקה למפתחים”.
2. בקבוצה „תוכנית להרצה” בחרו „שלום טורי”.
3. לפני ההרצה: ב„צג טורי” כתוב „התוכנית עדיין לא הפעילה את Serial.” וכן „עוד לא הודפס כלום.”
4. לחצו „הרצה”. הסטטוס עובר ל„מתחיל” ואז ל„פועל”.
5. ב„צג טורי” מופיעה „מהירות: 9600 באוד” והשורה `ready`.
6. חכו שנייה: מופיעה שורה `t …`, ובכל שנייה שורה נוספת.
7. בשדה „טקסט לשליחה ללוח” כתבו אות באנגלית, למשל `a`, ולחצו „שליחה” (או Enter). מופיעה השורה `got a`.
8. אם חיברתם לחצן: לחצו עליו בקנבס (Tab עד אליו, והחזיקו Space). מופיעות `pressed`, ובשחרור `released`.
9. „ניקוי” מנקה את הצג. „עצירה” עוצרת את התוכנית.

כל הכפתורים הם כפתורים רגילים: Tab כדי להגיע, Space או Enter כדי להפעיל.

### מה רואים ושומעים
- הצג הטורי הוא אזור טקסט שאפשר להגיע אליו עם Tab („טקסט הצג הטורי מהלוח”). קורא מסך קורא בו שורה אחרי שורה, בסדר הזמנים (ישנה לפני חדשה).
- הקראה אוטומטית של שורות חדשות כבויה כברירת מחדל, כדי לא להציף. אפשר להפעיל אותה בכפתור „הקראה בקול של טקסט טורי חדש”. היא מקריאה לכל היותר פעם בשנייה.
- אחרי „שליחה” נשמע „נשלח: …”. אחרי „ניקוי” נשמע „הצג הטורי נוקה.”
- הצג שומר רק את השורות החדשות ביותר. כששורות ישנות נמחקות מופיע „נשמרות רק השורות החדשות ביותר. … שורות ישנות יותר נמחקו.”
- הטקסט עצמו באנגלית (`ready`, `pressed`), גם בממשק העברי. זו התוכנית, לא התרגום.

### כשזה לא עובד: ניסוי קטן
זה לא „תקלה שרופה”, אלא שתי הודעות שהאפליקציה נותנת, שכדאי להכיר:
1. **שליחה כשהתוכנית לא רצה.** לחצו „עצירה” (או לא הרצתם עדיין), כתבו אות ולחצו „שליחה”. מופיעה ההודעה „לא נשלח דבר: התוכנית לא רצה. לחצו על „הרצה”.” הלוח לא שומע כשהוא כבוי.
2. **שליחה בלי טקסט.** לחצו „שליחה” בשדה ריק: „אין מה לשלוח: כתבו קודם טקסט.”

שני הטקסטים מגיעים מהממשק עצמו. לא הרצנו את הניסוי הזה עם קורא מסך.

### שאלות לכיתה
1. למה הלוח מדפיס `ready` פעם אחת בלבד, ואילו שורת `t` חוזרת בכל שנייה? באיזה חלק בתוכנית כל אחת מהן?
2. מה השורה `Serial.begin(9600)` עושה? מה רואים ב„צג טורי” לפני שהיא רצה?
3. כשאתם שולחים `a`, למה מופיעה השורה `got a`? איזו פונקציה קוראת את התו?

### הערה למורה (45 דקות)
| דקות | פעילות |
|---|---|
| 0–5 | מה זה מסוף: הלוח מדבר, אנחנו קוראים. מילון קצר (מסוף, באוד, הדק). |
| 5–10 | פתיחת לוח הבדיקה, בחירת „שלום טורי”, „הרצה”, קריאת `ready` והמהירות. |
| 10–20 | קריאת התוכנית (שאלות 1 ו-2): `setup`, `loop`, `Serial.println`. |
| 20–30 | שליחת תווים וקבלת `got …`. הניסוי הקטן. |
| 30–40 | אופציונלי: לחצן בין D2 ל-GND ושורות `pressed` ו-`released`. |
| 40–45 | סיכום ושאלה 3. מציגים איך זה מוביל ל-EX-01. |

- **ההבדל מהתוכנית הקלאסית:** בספרי הלימוד כותבים `Serial.println("שלום")` בעצמכם. כאן אי אפשר לערוך את התוכנית, ולכן התלמידים קוראים תוכנית קיימת ומריצים אותה. אל תבטיחו שיוכלו להריץ גרסה משלהם.
- **שורת `t`:** יש בה גם זמן במיקרושניות. מי שלא צריך אותה יכול להתעלם ממנה.
- **מה אומת ומה לא:** המבחנים האוטומטיים שלנו בודקים את הפלט של התוכנית הזו (`ready` ושורת `t`), את הצג הטורי ואת השליחה ללוח. את השורות הנוספות שמופיעות אחרי שליחה (התו של השורה החדשה שהכפתור „שליחה” מוסיף) הסקנו מהקוד ולא ראינו בדפדפן. לא הרצנו את כל השיעור עם קורא מסך. רשימת הבדיקה הידנית: `docs/a11y/uno-lesson-sr-checklist.md`. אין בדף הזה הצהרה על עמידה בתקן נגישות.
- **דרישות:** Chrome או Edge בשולחן עבודה. הלוח רץ בדפדפן, ושום דבר לא נשלח החוצה.

### בהמשך, כשאפשר יהיה לערוך קוד (לא ניתן להרצה עדיין)
זו התוכנית הקלאסית של שיעור הפתיחה. **היא לא רצה היום באפליקציה, ולא ניסינו אותה:**

```cpp
void setup() { Serial.begin(9600); Serial.println("Hello"); }
void loop() {}
```

כשנוכל להריץ קוד שמתלמידים, נבדוק גם איך טקסט בעברית מוצג בצג הטורי. עד אז: לא הכנו ולא בדקנו הדפסה בעברית.

---

## English

**Status today (read before the lesson):** this lesson runs only in the developer build (`VITE_UNO_DEV=1`, the "developer test board"). It is not in the public version, and there is no Home page with examples to pick yet. The program is a fixed test program called "Hello Serial": it cannot be edited. It prints `ready`, not `hello`. Your own `Serial.println("hello")` program **cannot run in the app yet** (see "Later" at the end).

### Goal
Understand that the board can "talk" to the computer: it sends text through the Serial terminal, we read it on screen, and we can even answer it. We start here, before wiring an LED, because this is the tool we use to check every program afterwards.

In the Ministry of Education programme "Introduction to embedded systems" (grade 10) the first chapter is `Serial.print` to the terminal, before the LED. Other Ministry booklets start with the LED. We chose to open with the terminal, so this lesson comes before EX-01.

### Short glossary
- **Terminal (Serial):** the line the board uses to send text to the computer (and receive text from it). The "Introduction to embedded systems" programme calls the text display the "terminal" (מסוף); the student booklet calls it "serial screen" (מסך סריאלי). In the app it is called "Serial monitor" (Hebrew UI: "צג טורי").
- **Baud:** how many symbols per second travel on the line. Here, 9600.
- **Pin:** a connection point on the board, for example D2 or D13.

### Parts
- Uno board (ATmega328P). That is all for the first part.
- Optional, for the second part: a push button. No LED and no resistor are needed: the L light on the board is enough.

### Wiring
- First part (text only): no wiring.
- Second part (button): terminal a of the button to D2, and terminal b of the button to GND on the board. The same wiring as EX-03.

Keyboard path: open "Connections (text list)". Under "Connect two points" choose a part and a pin for "First point", a part and a pin for "Second point", and press "Connect". The result is the same as dragging a wire with the mouse.

### The sketch
This is what really runs (the file `button_serial.ino` in our tests, copied as it is):

```cpp
// Lesson-shaped test sketch: button (INPUT_PULLUP) -> LED, Serial at 9600, and a 1 s time marker.
const int BUTTON = 2, MARK = 8, LED = 13;
int last = HIGH;
unsigned long nextMs = 1000;

void setup() {
  pinMode(LED, OUTPUT);
  pinMode(MARK, OUTPUT);
  pinMode(BUTTON, INPUT_PULLUP);
  Serial.begin(9600);
  Serial.println("ready");
}

void loop() {
  int b = digitalRead(BUTTON);
  if (b != last) {
    last = b;
    digitalWrite(LED, b == LOW ? HIGH : LOW);
    Serial.println(b == LOW ? "pressed" : "released");
  }
  unsigned long m = millis();
  if (m >= nextMs) {
    unsigned long u = micros();
    digitalWrite(MARK, !digitalRead(MARK)); // the pad edge is the time stamp the test compares
    nextMs += 1000;
    Serial.print("t ");
    Serial.print(m);
    Serial.print(' ');
    Serial.println(u);
  }
  if (Serial.available()) {
    Serial.print("got ");
    Serial.println((char)Serial.read());
  }
}
```

In plain words, three things:
1. In `setup` the board opens the terminal at 9600 baud and prints `ready`. `Serial.println` prints and moves to a new line.
2. Once a second it prints a line like `t 1000 1000412`: after `t` comes the time in milliseconds since power-on (`millis()`), then the time in microseconds (`micros()`). The exact numbers vary.
3. Every character you send to it comes back as a line `got` followed by the character. It also prints `pressed` and `released` when you press a button between D2 and GND, and turns D13 on while it is pressed (more in EX-03).

### Steps
1. Press "Open the developer test board".
2. In the "Program to run" group choose "Hello Serial".
3. Before running: the "Serial monitor" says "The program has not started Serial yet." and "Nothing printed yet."
4. Press "Run". The status goes to "Starting", then "Running".
5. The "Serial monitor" shows "Speed: 9600 baud" and the line `ready`.
6. Wait a second: a line `t …` appears, and another every second.
7. In the "Text to send to the board" field type an English letter, for example `a`, and press "Send" (or Enter). The line `got a` appears.
8. If you wired a button: press it on the canvas (Tab to it, and hold Space). `pressed` appears, and `released` on release.
9. "Clear" clears the display. "Stop" stops the program.

All buttons are ordinary buttons: Tab to reach them, Space or Enter to press.

### What you see and hear
- The serial monitor is a text area you can reach with Tab ("Serial monitor text from the board"). A screen reader reads it line by line, in time order (old before new).
- Reading new lines aloud is off by default, so the reader is not flooded. You can turn it on with the button "Read new serial text aloud". It reads at most once a second.
- After "Send" you hear "Sent: …". After "Clear" you hear "Serial monitor cleared."
- The display keeps only the newest lines. When old lines were dropped it says "Only the newest lines are kept. … older lines were dropped."
- The text itself is in English (`ready`, `pressed`), even in the Hebrew UI. That is the program, not a translation.

### When it does not work: a small experiment
This is not a "burnt part" failure, but two messages the app gives that are worth knowing:
1. **Sending while the program is not running.** Press "Stop" (or do not run yet), type a letter and press "Send". The message is "Nothing was sent: the program is not running. Press Run." The board does not listen while it is off.
2. **Sending nothing.** Press "Send" with an empty field: "Nothing to send: type some text first."

Both texts come from the interface itself. We did not run this experiment with a screen reader.

### Questions for the class
1. Why does the board print `ready` only once, while the `t` line repeats every second? Which part of the program does each?
2. What does `Serial.begin(9600)` do? What do you see in the "Serial monitor" before it runs?
3. When you send `a`, why does the line `got a` appear? Which function reads the character?

### Teacher note (45 minutes)
| Minutes | Activity |
|---|---|
| 0–5 | What a terminal is: the board speaks, we read. Short glossary (terminal, baud, pin). |
| 5–10 | Open the test board, choose "Hello Serial", "Run", read `ready` and the speed. |
| 10–20 | Read the program (questions 1 and 2): `setup`, `loop`, `Serial.println`. |
| 20–30 | Send characters and get `got …`. The small experiment. |
| 30–40 | Optional: a button between D2 and GND and the `pressed` and `released` lines. |
| 40–45 | Recap and question 3. Show how this leads to EX-01. |

- **Difference from the classic program:** textbooks have you write `Serial.println("hello")` yourself. Here the program cannot be edited, so students read an existing program and run it. Do not promise they can run their own version.
- **The `t` line:** it also has a time in microseconds. Anyone who does not need it can ignore it.
- **What is verified and what is not:** our automated tests check this program's output (`ready` and the `t` line), the serial monitor and sending to the board. The extra lines that appear after a send (the new-line character the "Send" button adds) we inferred from the code and did not see in a browser. We did not run the whole lesson with a screen reader. The manual checklist: `docs/a11y/uno-lesson-sr-checklist.md`. This page makes no accessibility-standard compliance claim.
- **Requirements:** Chrome or Edge on a desktop. The board runs in the browser and nothing is sent out.

### Later, when code can be edited (not runnable yet)
This is the classic opener program. **It does not run in the app today, and we did not try it:**

```cpp
void setup() { Serial.begin(9600); Serial.println("Hello"); }
void loop() {}
```

When we can run student code, we will also check how Hebrew text shows in the serial monitor. Until then we have not prepared or tested printing in Hebrew.
