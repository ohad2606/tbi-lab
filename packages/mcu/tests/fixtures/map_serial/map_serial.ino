// PLAN-UNO Phase 6 S2 fixture (ours): map() from the Arduino core. Fixed cases first (volatile,
// so the CPU does the 32-bit arithmetic at run time), then "end", then every 10 ms the classic
// knob line map(analogRead(A0), 0, 1023, 0, 180).
volatile long cases[][5] = {
  {512, 0, 1023, 0, 255},
  {1023, 0, 1023, 0, 255},
  {0, 0, 1023, 0, 180},
  {512, 0, 1023, 0, 180},
  {1023, 0, 1023, 0, 180},
  {90, 0, 180, 544, 2400},
  {45, 0, 180, 544, 2400},
  {5, 0, 10, 100, 0},
  {-50, 0, 100, 0, 1000},
  {1500, 0, 1023, 0, 255},
  {7, 0, 3, 0, 1},
  {-7, 0, 3, 0, 1},
  {300, 0, 1023, -100, 100},
  {100000, 0, 1000000, 0, 30000},
};

void setup() {
  Serial.begin(115200);
  for (byte i = 0; i < sizeof(cases) / sizeof(cases[0]); i++) {
    Serial.println(map(cases[i][0], cases[i][1], cases[i][2], cases[i][3], cases[i][4]));
  }
  Serial.println("end");
}

void loop() {
  Serial.println(map(analogRead(A0), 0, 1023, 0, 180));
  delay(10);
}
