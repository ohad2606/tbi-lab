// Test sketch: tone() on Timer 2. 440 Hz on D8 for 300 ms, stopped by noTone(); 100 ms later
// 1000 Hz on D9 for 100 ms, stopped by tone() itself (the duration argument).
void setup() {
  tone(8, 440);
  delay(300);
  noTone(8);
  delay(100);
  tone(9, 1000, 100);
}

void loop() {}
