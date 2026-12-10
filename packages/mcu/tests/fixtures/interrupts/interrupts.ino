// PLAN-UNO Phase 6 S2 fixture (ours): external interrupts and pin-change interrupts.
// INT0 (D2) FALLING, INT1 (D3) RISING through attachInterrupt; PCINT0 (D8) and PCINT8 (A0)
// through the registers. The INT0 handler also toggles D13 by writing PINB, so the time the
// handler ran shows on a pad. Every 5 ms: "falls rises d8changes a0changes".
volatile unsigned int nFall = 0, nRise = 0, nD8 = 0, nA0 = 0;

void onFall() {
  nFall++;
  PINB = _BV(PINB5);
}
void onRise() { nRise++; }
ISR(PCINT0_vect) { nD8++; }
ISR(PCINT1_vect) { nA0++; }

void setup() {
  Serial.begin(115200);
  pinMode(13, OUTPUT);
  pinMode(2, INPUT_PULLUP);
  pinMode(3, INPUT_PULLUP);
  pinMode(8, INPUT_PULLUP);
  pinMode(A0, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(2), onFall, FALLING);
  attachInterrupt(digitalPinToInterrupt(3), onRise, RISING);
  PCMSK0 = _BV(PCINT0);
  PCMSK1 = _BV(PCINT8);
  PCIFR = _BV(PCIF0) | _BV(PCIF1);
  PCICR = _BV(PCIE0) | _BV(PCIE1);
}

void loop() {
  static unsigned long next = 5;
  if (millis() < next) return;
  next += 5;
  noInterrupts();
  unsigned int f = nFall, r = nRise, b = nD8, c = nA0;
  interrupts();
  Serial.print(f); Serial.print(' ');
  Serial.print(r); Serial.print(' ');
  Serial.print(b); Serial.print(' ');
  Serial.println(c);
}
