const unsigned char a[16515] PROGMEM = {1};
const unsigned char b[16515] PROGMEM = {2};
void setup() { Serial.begin(9600); }
void loop() { static unsigned i; i++; Serial.println(pgm_read_byte(&a[i % sizeof a]) + pgm_read_byte(&b[i % sizeof b])); }
