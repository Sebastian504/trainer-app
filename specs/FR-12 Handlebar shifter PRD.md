# Handlebar shifter – PRD

Dec 19, 2026 · @You

Extends the [MVP PRD](FR-01%20MVP%20PRD.md). Requirement IDs continue the numbering (FR-12, after FR-11 in the [Climbs PRD](FR-11%20Climbs%20PRD.md)).

**Status: prototype written, app untested with hardware.** The code is on the git branch `handlebar-shifter`, with `main` merged in (not merged to `main`). It type-checks and has unit tests against fake ports. The firmware works on an Arduino Nano clone (CH340, old bootloader) with a jumper wire for a button. Real buttons and the app's link to the board have not been tried. Skip now also exists for routes ([FR-11.13](FR-11%20Climbs%20PRD.md)), so "other button functions" would add real value for the rider.

## Overview

The app shifts virtual gears with the arrow keys or on-screen buttons. On the bike, the rider wants two buttons on the handlebars: one for a harder gear, one for an easier gear. They must keep working while another window has focus (a video, say), and they must survive sweat.

The shifter is optional. A ride never needs it, like the heart-rate strap.

Goals:

- Shift gears from two handlebar buttons, with no Zwift account, app, or hardware.
- Work while the app's window is not focused.
- Use only open standards the browser provides.
- Reconnect after a cable is unplugged, as the trainer and strap links do.
- Cost little and be easy to build or buy.

## Scope and non-goals

In scope:

- A shifter link in the app that reads shift events from a device, and a Shifter button in the top bar
- Firmware for an Arduino-type board that turns two buttons into shift events
- Mock shifter and tests

Out of scope:

- Zwift Click, Play, or Ride support (see "Research")
- Other button functions (start, pause, skip, gradient). The first version only shifts.
- Bluetooth shifters (the first version is wired)
- Haptics or any data going back to the device

## Why the Zwift controllers were not chosen

The rider has a Zwift Play, but connecting it was judged too costly for two buttons. What the research found (reverse-engineered by community projects, mostly unverified on hardware):

- All Zwift controllers use the service `00000001-19CA-4651-86E5-FA29DCDD09D1`, with characteristics `…0002` (notify, buttons), `…0003` (write, commands), and `…0004` (indicate, handshake reply). Updated Zwift Ride firmware reportedly moved to the 16-bit service `0xFC82`.
- Handshake: write the ASCII bytes `RideOn` (`52 69 64 65 4F 6E`) to `…0003`, and the device answers `RideOn`.
- **Click v1:** plaintext, button message type `0x37`, protobuf fields `{1: plus, 2: minus}` where 0 means pressed.
- **Click v2:** the handshake is reportedly `RideOn 02 03`. The left pod locks about a minute after connecting unless Zwift's servers have signed an unlock (lasting about 24 h), so a third-party app may get only the right pod.
- **Ride:** reportedly unencrypted, message type `0x23` with an active-low 32-bit button bitmap.
- **Play:** reportedly encrypted: P-256 ECDH, HKDF-SHA256, then AES-256-CCM with a 4-byte counter and a 4-byte tag. Web Bluetooth has AES-GCM but not CCM, so it would need a small library.
- Sources disagree on which devices need encryption. Nothing here was tested against hardware.
- A controller probably accepts one BLE central at a time, so it cannot serve Zwift and this app together.

If this is ever revisited, start with a throwaway page that connects, writes `RideOn`, and logs raw notification bytes on the real Play. That settles encryption and lock behaviour before any app work.

Sources: [ajchellew/zwiftplay](https://www.github.com/ajchellew/zwiftplay), [makinolo.com Zwift Ride protocol](https://www.makinolo.com/blog/2024/07/26/zwift-ride-protocol/), [makinolo.com Zwift Play](https://www.makinolo.com/blog/2023/10/08/connecting-to-zwift-play-controllers/), [rainyx/zwift-joypad-android](https://github.com/rainyx/zwift-joypad-android), [Alexey-Stp/my_ride_control issue 3](https://github.com/Alexey-Stp/my_ride_control/issues/3), [SwiftControl](https://github.com/jonasbark/swiftcontrol).

## Options considered

| Option | App change | Works without focus | Notes |
| --- | --- | --- | --- |
| Bluetooth remote that sends arrow keys | None | No | Cheapest. Keys reach only the focused window. Check which keys the remote sends. |
| ESP32 or nRF52840 as a Bluetooth keyboard | None | No | See [Zwift-Control](https://www.github.com/Berg0162/Zwift-Control) and [briandorey.com](https://briandorey.com/post/zwift-esp32-bluetooth-keyboard-controller). Same focus limit. |
| Arduino with native USB, as a keyboard | None | No | Wired, no pairing. Needs a board with native USB (Pro Micro, Leonardo, Pico). Same focus limit. |
| **Arduino over USB serial, read with Web Serial** | Small | **Yes** | Chosen. Works with any Arduino, including an Uno. |
| Custom BLE device read with Web Bluetooth | Small | Yes | Possible later for a wireless version. |
| Real cassette and derailleur | Mode setting | n/a | Rejected for now: the trainer bike's shifter is worn, and the app records the virtual gear. |

### Shimano Di2

Di2 buttons are a possible source of nice-feeling, sweatproof buttons. What is known:

- [One write-up](https://briandorey.com/post/shimano-di2-bluetooth-keyboard-mod) (Nov 2025) turns a Di2 road shifter (the author's was an Ultegra ST-6870) into a Bluetooth keyboard. It reads the **raw switch contacts**: three wires, common, front, and rear, each wired to a pin of a Seeed XIAO nRF52840. The Di2 controller box is cut off and the battery is not used, so **it is destructive** and removes the shifter's normal Di2 function. The author gives no multimeter evidence for the wire colours.
- Whether a Di2 **blip** (the small satellite buttons) works the same way is **not verified**. Blips connect to the Di2 junction over Shimano's own wiring, and only the shifter case was documented. Check with a multimeter before cutting anything.
- Wiring Di2 parts to the Arduino sketch would need no app change: the board still sends `+` and `-`.
- Do not cut the parts of a working Di2 bike. Buy a used pair for this.

## Design

### Wire format

The board sends one ASCII character per press over USB serial at 115200 baud, 8N1:

- `+` means one gear harder
- `-` means one gear easier
- Any other byte (newline, carriage return, debug text) is ignored
- Nothing is sent on release, and nothing while a button is held (no auto-repeat)

This needs no framing, no handshake, and no timing: a lost or doubled character is one lost or doubled shift.

### App side

- `ShifterLink` (`src/ble/link.ts`): `onShift(cb)`, `onStatus(cb)`, `connect()`, `disconnect()`, `deviceName`, the same shape as the strap link.
- `SerialShifter` (`src/ble/serialShifter.ts`): picks a port with `navigator.serial.requestPort()` (needs a user gesture), opens it at 115200 baud, reads bytes, and emits a shift per `+` or `-`. An unplug closes the port and reports `disconnected`, which makes the controller retry with the usual backoff, reusing the port the browser already granted.
- `Controller`: a third device `shifter` next to `trainer` and `strap`. A shift event calls `shift(±1)`, so the existing rules apply (locked during calibration, a nudge of the target power during ERG, clamped to gears 1 to 24, merged sends).
- Top bar: a **Shifter** button, shown only when Web Serial exists (Chromium) or in `?mock`.
- `MockShifter` (`src/ble/mock.ts`): `press(±1)` and `unplug()`.

### Firmware

`hardware/shifter/shifter.ino`: pins 2 (harder) and 3 (easier) with internal pull-ups, each button wired to GND, a 30 ms debounce, one character per press. Works on any Arduino.

## Functional requirements

1. **FR-12.1** The app offers a **Shifter** device button when Web Serial is available, or in mock mode. Otherwise the button is absent and nothing else changes.
2. **FR-12.2** Pressing it opens the browser's port picker. After a port is chosen, the status runs connecting, then connected.
3. **FR-12.3** A `+` byte shifts one gear harder and a `-` byte one gear easier, with the same rules as the keyboard (FR-3): clamped to 1 to 24, ignored during calibration, nudging the target power during an ERG step (FR-10), merged sends. The button is hidden with physical gears (FR-17.5).
4. **FR-12.4** Other bytes are ignored.
5. **FR-12.5** Shifts arrive whether or not the app window has focus.
6. **FR-12.6** If the device is unplugged mid-ride, the ride continues unaffected, the status shows reconnecting, and the link retries with the same backoff as the other devices (1, 2, 4, 8, then every 10 s). When the board is plugged in again, it reconnects without a new picker.
7. **FR-12.7** A refused or failed connection shows a readable error ("Shifter: …") and leaves the app usable.
8. **FR-12.8** The shifter is never required to start or finish a ride, and recording does not depend on it.
9. **FR-12.9** The keyboard and on-screen buttons keep working in parallel.

## Non-functional requirements

- No new runtime dependency. One dev dependency, `@types/w3c-web-serial`, for types.
- Needs Chrome or Chromium on a computer over HTTPS or localhost. Firefox, Safari, and iOS have no Web Serial.
- On Linux the user needs read and write access to the serial device (usually the `dialout` or `uucp` group).
- Background throttling: the page must stay open. A minimized window is fine. A hidden tab may be throttled by the browser, and the app's other timers have the same limit, so keep the ride tab in a visible window.

## Test plan

Automated (done on the branch, `tests/serialShifter.test.ts`):

1. `parseShifts` maps `+` and `-` and ignores other bytes.
2. `SerialShifter` against a fake port emits one shift per character, in order, and reports `disconnected` when the stream ends.
3. The controller shifts on mock presses, clamps, and goes to `reconnecting` on `unplug()`.

On hardware (not yet done):

1. Flash `shifter.ino`. Open a serial monitor and press each button: one character per press, none on release, none while held, no double characters from bounce.
2. In the app, press **Connect Shifter** and pick the board. The status turns connected and the button shows the device name.
3. Press harder and easier: the gear tile changes by one per press, and the trainer's resistance follows within a second.
4. Put a video window in front of the app. Shifts still arrive.
5. Pull the cable out mid-ride. The ride keeps recording, the status shows reconnecting, and plugging it back in reconnects without a picker.
6. Mash both buttons at once and hold them. No crash, no runaway shifts.
7. Ride with sweaty hands, wire strain, and the cable routed under the bar tape. Check for ghost presses.
8. In an ERG step, the buttons nudge the target power, as the keyboard does.
9. Repeat 1 to 3 with the real buttons (and, if used, Di2 parts).

## Hardware notes

- Two momentary switches, one to pin 2 and one to pin 3, each also to GND. No resistors needed.
- A 1 to 2 m USB extension cable to the handlebar. Strain-relieve it and keep it clear of the laptop so a tug cannot pull it off the desk.
- Sweatproofing: sealed switches or Di2 parts, and heat shrink or conformal coating on the joints.
- Any board with a USB serial port works for the serial approach. A native-USB board (Pro Micro, Leonardo, Pico) can instead act as a keyboard, but that loses the focus-free behaviour.

## Open questions and future work

- Does a Di2 blip expose plain switch contacts? Check with a multimeter.
- Which buttons should the first hardware have? The Di2 route needs a used pair of blips and a board.
- A wireless version: a BLE board with a custom GATT service, read through Web Bluetooth (works without focus, no cable).
- More actions (pause, skip, gradient up and down) on extra buttons. The wire format would gain new characters.
- Auto-connect to a previously granted port on page load, using `navigator.serial.getPorts()`, so no click is needed after a restart.
- Zwift Play or Click support, if the Play's protocol turns out to be easier than the research suggests (see the probe-page step above).
