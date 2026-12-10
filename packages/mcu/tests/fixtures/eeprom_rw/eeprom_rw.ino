// Test sketch: EEPROM. Prints cell 0, writes 42 to it, prints it again, then prints cell 1023
// (the last of the 1024 bytes). A fresh chip reads 255 (erased); after a reset cell 0 keeps 42.
#include <EEPROM.h>

void setup() {
  Serial.begin(115200);
  Serial.println(EEPROM.read(0));
  EEPROM.write(0, 42);
  Serial.println(EEPROM.read(0));
  Serial.println(EEPROM.read(1023));
}

void loop() {}
