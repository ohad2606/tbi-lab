// Test sketch: Wire (TWI) as controller with no device on the bus. endTransmission() returns
// 2 (address not acknowledged), requestFrom() returns 0 bytes, and the sketch goes on.
#include <Wire.h>

void setup() {
  Serial.begin(115200);
  Wire.begin();
  Wire.beginTransmission(0x27);
  Wire.write(0x00);
  Serial.println(Wire.endTransmission());
  Serial.println(Wire.requestFrom(0x27, 2));
  Serial.println("done");
}

void loop() {}
