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
