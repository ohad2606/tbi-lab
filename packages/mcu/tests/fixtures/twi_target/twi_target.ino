// Test sketch: Wire (TWI) as controller against whatever the test puts on the bus.
// 1. I2C scanner over 0x01..0x7E: prints "found 0x<addr>" per acknowledged address.
// 2. A 4-byte write to 0x27: endTransmission() result, then its duration in micros().
// 3. A 1-byte write to 0x28: endTransmission() result.
// 4. requestFrom(0x27, 2): the count, then each byte in hex.
#include <Wire.h>

void setup() {
  Serial.begin(115200);
  Wire.begin();
  for (byte address = 1; address < 127; address++) {
    Wire.beginTransmission(address);
    if (Wire.endTransmission() == 0) {
      Serial.print("found 0x");
      Serial.println(address, HEX);
    }
  }
  Serial.println("scan done");

  Wire.beginTransmission(0x27);
  Wire.write(0x11);
  Wire.write(0x22);
  Wire.write(0x33);
  Wire.write(0x44);
  unsigned long t0 = micros();
  byte result = Wire.endTransmission();
  unsigned long t1 = micros();
  Serial.println(result);
  Serial.println(t1 - t0);

  Wire.beginTransmission(0x28);
  Wire.write(0x01);
  Serial.println(Wire.endTransmission());

  Serial.println(Wire.requestFrom(0x27, 2));
  while (Wire.available()) Serial.println(Wire.read(), HEX);
  Serial.println("done");
}

void loop() {}
