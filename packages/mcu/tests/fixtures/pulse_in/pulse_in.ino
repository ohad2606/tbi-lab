// Test sketch: the HC-SR04 pattern. A 10 us trigger pulse on D8, then pulseIn(7, HIGH) with the
// default 1 s timeout, and the result in microseconds on Serial (0 = timeout).
void setup() {
  Serial.begin(115200);
  pinMode(7, INPUT);
  pinMode(8, OUTPUT);
}

void loop() {
  digitalWrite(8, HIGH);
  delayMicroseconds(10);
  digitalWrite(8, LOW);
  unsigned long d = pulseIn(7, HIGH);
  Serial.println(d);
  delay(20);
}
