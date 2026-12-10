// PLAN-UNO Phase 6 S2 fixture (ours): the Servo library (1.3.0) on D9.
// 0-200 ms write(0), 200-400 ms write(90), 400-600 ms write(180),
// 600-800 ms writeMicroseconds(1500), then detach().
#include <Servo.h>

Servo s;
byte step = 0;

void setup() {
  s.attach(9);
  s.write(0);
}

void loop() {
  unsigned long t = millis();
  if (step == 0 && t >= 200) { s.write(90); step = 1; }
  else if (step == 1 && t >= 400) { s.write(180); step = 2; }
  else if (step == 2 && t >= 600) { s.writeMicroseconds(1500); step = 3; }
  else if (step == 3 && t >= 800) { s.detach(); step = 4; }
}
