// Test sketch: hardware the simulator does not model. The levels on D2 (bit 0) and D3 (bit 1) at
// start choose what the sketch touches: 0 = SPI.transfer with no device, 1 = Timer 1 input
// capture interrupt, 2 = Wire.begin(address) (TWI peripheral role), 3 = nothing.
// It prints "after" only if it got past that point.
#include <SPI.h>
#include <Wire.h>

volatile unsigned captures = 0;
ISR(TIMER1_CAPT_vect) { captures++; }

void setup() {
  Serial.begin(115200);
  pinMode(2, INPUT);
  pinMode(3, INPUT);
  byte choice = digitalRead(2) | (digitalRead(3) << 1);
  if (choice == 0) {
    SPI.begin();
    Serial.println(SPI.transfer(0xA5));
  } else if (choice == 1) {
    TCCR1B |= _BV(ICES1);
    TIMSK1 |= _BV(ICIE1);
  } else if (choice == 2) {
    Wire.begin(8);
  }
  Serial.println("after");
}

void loop() {}
