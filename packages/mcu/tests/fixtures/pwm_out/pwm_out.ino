// Test sketch: analogWrite on all six PWM pins of the Uno, then a change and the two end cases.
// Timer 0 (fast PWM, 976.5625 Hz): D5, D6. Timers 1 and 2 (phase-correct PWM, 490.2 Hz): D9, D10, D11, D3.
bool changed = false, ended = false;

void setup() {
  analogWrite(3, 64);
  analogWrite(5, 64);
  analogWrite(6, 128);
  analogWrite(9, 191);
  analogWrite(10, 1);
  analogWrite(11, 254);
}

void loop() {
  unsigned long m = millis();
  if (!changed && m >= 100) {
    changed = true;
    analogWrite(9, 32); // the LED dims
  }
  if (!ended && m >= 200) {
    ended = true;
    analogWrite(9, 0); // the Arduino core turns the timer output off: steady LOW
    analogWrite(11, 255); // steady HIGH
  }
}
