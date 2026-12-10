volatile unsigned char buf[1919];
void setup() { Serial.begin(9600); }
void loop() { static unsigned i; buf[i % sizeof buf] = i; Serial.println(buf[(i++ * 7) % sizeof buf]); }
