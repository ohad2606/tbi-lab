// Classic blink on D13 (PB5): 500 ms on, 500 ms off.
void setup() { pinMode(13, OUTPUT); }
void loop() { digitalWrite(13, HIGH); delay(500); digitalWrite(13, LOW); delay(500); }
