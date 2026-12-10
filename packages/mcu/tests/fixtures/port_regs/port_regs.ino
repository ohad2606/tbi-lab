// PLAN-UNO Phase 6 S2 fixture (ours): port registers. D4-D7 are written together through PORTD,
// D13 is toggled by writing 1 to its PINB bit, A0-A3 are read together through PINC and the value
// is printed whenever it changes.
byte last = 0xFF;

void setup() {
  Serial.begin(115200);
  DDRD |= 0xF0;       // D4-D7 outputs; D0/D1 stay with the USART
  DDRB |= _BV(DDB5);  // D13 output
  DDRC &= ~0x0F;      // A0-A3 inputs, no pull-ups
  PORTC &= ~0x0F;
}

void loop() {
  PORTD = (PORTD & 0x0F) | 0xA0;  // D5, D7 high; D4, D6 low
  delayMicroseconds(100);
  PORTD = (PORTD & 0x0F) | 0x50;  // D4, D6 high; D5, D7 low: four pads in one write
  delayMicroseconds(100);
  PINB = _BV(PINB5);              // toggle D13
  byte v = PINC & 0x0F;
  if (v != last) {
    last = v;
    Serial.println(v);
  }
}
