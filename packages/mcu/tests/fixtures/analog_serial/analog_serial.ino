// Lesson-shaped test sketch: potentiometer on A0 (and a second voltage on A3) -> Serial.
// Each line: "<A0> <A3> <microseconds one analogRead took>".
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
