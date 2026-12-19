// Two handlebar buttons as a USB serial shifter for the trainer app.
// Works on any Arduino (Uno, Nano, Pro Micro, ...). Open the app in Chrome and press
// "Connect Shifter". Wire each button between its pin and GND; no resistors needed.
const int HARDER_PIN = 2;  // '+' : one gear harder
const int EASIER_PIN = 3;  // '-' : one gear easier
const unsigned long DEBOUNCE_MS = 30;

struct Button {
  int pin;
  char sends;
  bool wasDown;
  unsigned long changedAt;
};
Button buttons[] = {{HARDER_PIN, '+', false, 0}, {EASIER_PIN, '-', false, 0}};

void setup() {
  Serial.begin(115200);  // must match SHIFTER_BAUD in src/ble/serialShifter.ts
  for (Button &b : buttons) pinMode(b.pin, INPUT_PULLUP);
}

void loop() {
  unsigned long now = millis();
  for (Button &b : buttons) {
    bool down = digitalRead(b.pin) == LOW;
    if (down != b.wasDown && now - b.changedAt >= DEBOUNCE_MS) {
      b.changedAt = now;
      b.wasDown = down;
      if (down) Serial.write(b.sends);  // one character per press, nothing on release
    }
  }
}
