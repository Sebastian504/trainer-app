# Browser trainer app – MVP PRD

Dec 19, 2026 · @You

**Status: built, then extended.** This is the first version of the app. Later PRDs extend or change parts of it, and where they do, this document says so in place:

- [Ride history graphs](FR-09%20Ride%20history%20graphs%20PRD.md) (FR-9): graphs behind the tiles.
- [Structured workouts](FR-10%20Structured%20workouts%20PRD.md) (FR-10): ERG and workouts, laps per step.
- [Climbs](FR-11%20Climbs%20PRD.md) (FR-11): GPX routes, altitude and position in the .fit file.
- [Handlebar shifter](FR-12%20Handlebar%20shifter%20PRD.md) (FR-12): two buttons over USB serial (prototype, on a branch).
- [Workout library](FR-13%20Workout%20library%20PRD.md) (FR-13): more workouts, types, FTP, and critical power.
- [Coach folder](FR-14%20Coach%20folder%20PRD.md) (FR-14): a shared folder with a coach, and ride files.

## Overview

The MVP is a single static web page that turns a Van Rysel smart trainer fitted with a Zwift Cog into a virtually geared bike, using only open Bluetooth standards. The rider shifts with the arrow keys or on-screen buttons. The app sets trainer resistance over Bluetooth FTMS, records the ride, and exports a .fit file that the rider uploads to Strava by hand.

The Zwift Cog is a single rear sprocket, so the bike has one fixed physical gear. All gearing happens in software: the app tells the trainer to simulate a road whose resistance matches the chosen virtual gear.

Goals:

- Ride with 24 virtual gears without Zwift, Zwift hardware or any proprietary protocol.
- Record power, cadence, speed, distance and heart rate once per second.
- Export a valid .fit activity that strava.com/upload accepts.
- No install and no backend: one page in Chrome on Linux or Android.

## Scope and non-goals

The MVP covers one rider doing a free ride on a trainer, from connecting to exporting the file.

In scope:

- Connecting the trainer (Bluetooth FTMS), plus an optional heart-rate strap (Bluetooth Heart Rate Service)
- Virtual shifting with keyboard and on-screen buttons
- Free-ride mode with a gradient the rider sets
- Live dashboard
- Recording with start, pause, resume and stop
- Saving the ride as it goes, so a page reload loses nothing
- .fit export as a download
- Settings for drivetrain, rider and physics, saved on the device

Out of scope:

- Zwift Click, Play or Ride controllers, and Zwift’s own virtual-shifting protocol
- The Strava API, OAuth, or any network calls after the page loads (the page may check for and apply its own update, see Non-functional requirements)
- Routes, GPX files, maps, and scripted gradient profiles (added later: [Climbs PRD](FR-11%20Climbs%20PRD.md))
- ERG mode and structured workouts (added later: [Structured workouts PRD](FR-10%20Structured%20workouts%20PRD.md))
- ANT+, multiplayer, accounts, cloud sync
- iOS, Safari and Firefox (no Web Bluetooth)

## Target environment and hardware

The app runs in a Chromium-based browser over Web Bluetooth. It must be served from HTTPS or localhost.

| Item | Assumption | Notes |
| --- | --- | --- |
| Trainer | Van Rysel D100, D500 or RCR (Magene-built) | Bluetooth FTMS, service 0x1826. The D100 has no ANT+ FE-C. |
| Rear sprocket | Zwift Cog, 14 teeth | Configurable setting. Unconfirmed, see Open questions. |
| Chainring | Rider’s own, e.g. 50 or 34 teeth | Configurable. A front derailleur still shifts physically; the app needs to know which ring is in use. |
| Heart rate | Any Bluetooth strap with service 0x180D | Optional. |
| Desktop | Linux, Chrome or Chromium, BlueZ | Main development target. |
| Phone | Android, Chrome | Keep the screen on with the Screen Wake Lock API. |

## Functional requirements

The requirements are grouped by area. Each ID can be referenced from code, tests and commits.

1. **FR-1 Device connection**
   1. FR-1.1 Connect the trainer with `navigator.bluetooth.requestDevice`, filtered on the FTMS service (0x1826).
   2. FR-1.2 Optionally connect a heart-rate strap, filtered on the Heart Rate service (0x180D). The strap is never required: a ride can be started, recorded and exported with only the trainer connected, and nothing prompts for a strap or blocks without one. A strap can be connected or disconnected at any point in a ride.
   3. FR-1.3 Show each device’s status: disconnected, connecting, connected, or reconnecting.
   4. FR-1.4 When a device disconnects (`gattserverdisconnected`), reconnect automatically with backoff (1, 2, 4, 8 s, then every 10 s). Recording keeps running, and samples with no data stay empty rather than being made up.
   5. FR-1.5 After reconnecting, take trainer control again and resend the current simulation settings.
   6. FR-1.6 A failed connection shows one readable message: which device, at which stage it failed (opening the connection, finding the expected service, or starting data and control), advice for the common causes (another app such as Zwift or a phone app already holds the connection, Bluetooth is off, the wrong device was picked, the browser blocked Bluetooth), the services the device did offer when they are known, and the browser's own error text at the end. Cancelling the device chooser is not an error. Each message has a Dismiss button, which hides it until the same problem happens again, and a Show details button that opens the debug drawer, whose session log section shows the latest connection events. The same text, with the connection events of the session, goes into the session log of the [coach folder](FR-14%20Coach%20folder%20PRD.md).
2. **FR-2 Trainer control (FTMS)**
   1. FR-2.1 On connect, read Fitness Machine Feature (0x2ACC) and Supported Inclination Range (0x2AD5). Subscribe to Indoor Bike Data (0x2AD2), Fitness Machine Status (0x2ADA), and indications on the Control Point (0x2AD9).
   2. FR-2.2 Request Control (opcode 0x00), then Start or Resume (0x07). Show a clear error if the trainer refuses.
   3. FR-2.3 Send Set Indoor Bike Simulation Parameters (0x11) with the wind speed, gradient, rolling resistance and wind coefficient worked out by the gearing model.
   4. FR-2.4 Send whenever the gear, the gradient or a setting changes. Merge bursts so at most 4 commands go out per second, and resend every 5 s as a keep-alive.
   5. FR-2.5 Wait for each command’s response (0x80) before sending the next. Log failures and show them in a debug panel.
3. **FR-3 Virtual shifting**
   1. FR-3.1 Keep a gear table of 24 ratios (default in the gearing model section) and a current gear index. The ride starts in gear 12.
   2. FR-3.2 Right arrow shifts one gear harder and left arrow one gear easier. Ignore key auto-repeat (`event.repeat`). Each shift is one step, and the index stays within 1 to 24.
   3. FR-3.3 Large on-screen Easier and Harder buttons do the same, with touch targets of at least 64 px.
   4. FR-3.4 A shift updates the display immediately and sends the new simulation settings within 100 ms.
4. **FR-4 Free-ride mode**
   1. FR-4.1 The rider sets a base gradient from −5% to +15% in 0.5% steps, using the up and down arrows or on-screen buttons. The default is 0%.
   2. FR-4.2 Rider mass, bike mass, CdA and rolling resistance come from Settings.
5. **FR-5 Live metrics**
   1. FR-5.1 Show power (instantaneous and 3 s average), cadence, heart rate, virtual speed, distance, elapsed time, gear (number and ratio) and gradient. Which values are shown, and in which order, is now the rider’s choice ([FR-21](FR-21%20Ride%20fields%20PRD.md)).
   2. FR-5.2 Show ride averages and maximums for power, cadence and heart rate. With no strap connected, the heart-rate tile shows “—”, and heart-rate averages leave out the time with no reading.
6. **FR-6 Recording**
   1. FR-6.1 Start, Pause, Resume and Stop. Stop asks for confirmation.
   2. FR-6.2 Take a sample once per second, based on wall-clock time, with: timestamp, power, cadence, heart rate, virtual speed, distance, gear index and base gradient.
   3. FR-6.3 Optional auto-pause, on by default: pause after 5 s with power and cadence both at 0, and resume as soon as either is above 0.
   4. FR-6.4 Save the ride in progress to IndexedDB at least every 10 s. After a reload, offer to resume the ride, export it, or discard it.
   5. FR-6.5 Start with no ride on first asks what to ride: a free ride, a structured workout ([FR-10.3](FR-10%20Structured%20workouts%20PRD.md)), or a route ([FR-11.4](FR-11%20Climbs%20PRD.md)). Space does the same. The title bar names the choice.
   6. FR-6.6 With no ride on and the trainer connected, if power stays above 80 W for 10 s, the app opens the same question once per launch, because the rider is probably about to start. It does not come back after a Stop, and it does not open over another dialog.
7. **FR-7 Export**
   1. FR-7.1 On Stop, build a .fit file (FIT file output section) and download it as `YYYY-MM-DD-HHmm-<route or workout name>.fit` (`ride` for a free ride; see the Ride image PRD).
   2. FR-7.2 Keep the last 30 rides in IndexedDB (10 before [FR-27](FR-27%20Ride%20history%20PRD.md)), available to download again from the history.
   3. FR-7.3 When a coach folder is set up, every finished ride is also written to it as .fit, .csv, and a .json summary ([FR-14](FR-14%20Coach%20folder%20PRD.md)). The download in FR-7.1 is unchanged.
8. **FR-8 Settings**
   1. FR-8.1 Settings: chainring teeth, cog teeth, rider mass, bike mass, CdA, rolling resistance, the trainer’s assumed mass (since [FR-26](FR-26%20Trainer%20profiles%20PRD.md) kept in the profile of each trainer), a gear-table preset, auto-pause, the FIT sport type, and the window of the history graphs ([FR-9.3](FR-09%20Ride%20history%20graphs%20PRD.md)). The ride fields have their own dialog ([FR-21.7](FR-21%20Ride%20fields%20PRD.md)), and so do the maximum heart rate and the zones ([FR-22.3](FR-22%20Zones%20PRD.md)).
   2. FR-8.2 Settings are saved in localStorage and stay the same between sessions.
   3. FR-8.3 On the first run (no saved settings), a dialog asks for the chainring and cog the rider will leave the bike in, the rider's weight and the bike's weight. Everything else stays at its default; a rider who sees oddities runs the calibration ride. The dialog can be skipped, and Settings can open it again.
   4. FR-8.4 A calibration ride (☰ → Calibration ride) helps tune the trainer's assumed mass and checks the gear steps. After a 30 s lead-in, the rider holds 90 rpm (±5) while the app steps through gears 1 to 24, 25 s each, dropping the first 10 s of each step while the trainer settles. The rider picks the gradient for the ride (0, 1, 2, 3, or 5 %). Seconds below 20 rpm are left out, and a step needs at least 5 pedalling seconds to count. The result is a table with, for each gear, the measured power, the change from the step before, the power the model predicts, and the ratio of the two. It flags steps outside 5 to 20 %, steps where resistance was limited, and steps that were freewheeling or off cadence, and it summarises how many steps were in range, whether power rises with every gear, and the median of measured over model. A short text explains how to read the ratio: near 1.00 means the model fits, a steady offset suggests changing the trainer's assumed mass. The rider makes the change in Settings. Since [FR-26](FR-26%20Trainer%20profiles%20PRD.md) the trainer test measures the mass, and this ride checks the result. Shifting is locked during the ride.

## Virtual gearing model (option 1: gradient scaling)

The trainer works out resistance itself from simulation settings and its own flywheel speed, so it reacts instantly to cadence. The app only changes those settings so that, at the fixed real ratio, the pedals feel like the chosen virtual gear on a real road.

### Definitions

- Real ratio r\_p = chainring teeth ÷ cog teeth (50/14 = 3.57; 34/14 = 2.43)
- Virtual ratio r\_v = the current gear-table entry
- Gear factor k = r\_v ÷ r\_p
- Real speed v\_p = the instantaneous speed the trainer reports in Indoor Bike Data, in m/s
- Virtual speed v\_v = k × v\_p. This is the speed displayed, used for distance, and recorded. On a route it is replaced by the speed from the rider’s power ([FR-24](FR-24%20Wind%20and%20route%20speed%20PRD.md#the-speed-model)).
- m = rider mass + bike mass; M = the mass the trainer assumes in its own physics (unknown, a setting with default 75 kg)
- s = base gradient as a fraction; crr = rolling resistance; c\_w = 0.5 × ρ × CdA, in kg/m

### Matching force

At the same cadence the virtual bike moves k times faster, so the rider must push k times the road force through the real ratio:

```latex
F_{trainer}(v_p) = k \cdot F_{road}(k\,v_p), \qquad F_{road}(v) = m g (s + c_{rr}) + c_w v^2
```

The trainer applies an FTMS force of the form M g (s’ + crr’) + c\_w’ v\_p², with wind speed 0. Matching the terms gives the values to send:

```latex
s' = k \frac{m}{M}(s + c_{rr}) - c_{rr}', \qquad c_w' = k^3 c_w, \qquad c_{rr}' = c_{rr}
```

The app no longer sends these field values: see Gradient only below.

Recorded power is always the power the trainer measures. The model only shapes resistance.

### Defaults

| Parameter | Default |
| --- | --- |
| Rider + bike mass m | 85 kg (75 + 10) |
| Trainer’s assumed mass M | 75 kg (to be calibrated) |
| crr | 0.004 |
| CdA | 0.32 m², ρ = 1.2 kg/m³, so c\_w = 0.19 kg/m |

The default gear table runs geometrically from 0.90 to 4.80, about 7.5% per step (roughly 34×38 up to 53×11):

```csv
gear,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24
ratio,0.90,0.97,1.04,1.12,1.20,1.30,1.39,1.50,1.61,1.73,1.86,2.00,2.16,2.32,2.49,2.68,2.88,3.10,3.34,3.59,3.86,4.15,4.46,4.80
```

Other gear tables are chosen in cassette notation, a ring pair and a cassette (FR-8.1): chainrings 53/39, 50/34 or 46/30, cassettes 11-28, 11-34 or 10-32. A table has 24 ratios, geometric from the lowest gear (small ring on the biggest cog, for example 34/34 = 1.00) to the highest (big ring on the smallest cog, for example 50/11 = 4.55). The default table above is the widest, about 53/34 with an 11-38 cassette.

With a 34×14 real ratio, k runs from 0.37 to 1.98, so c\_w’ stays between 0.01 and 1.49 kg/m, within the FTMS range.

### Encoding and clamping

- FTMS 0x11 fields: wind speed sint16 at 0.001 m/s, gradient sint16 at 0.01%, crr uint8 at 0.0001, c\_w uint8 at 0.01 kg/m.
- Limit s’ to the trainer’s Supported Inclination Range (but send descents down to at least −10 %, because the RCR’s range starts at 0 %), and c\_w’ to 0–2.55 kg/m. When a value is limited, show a “resistance limited” indicator, and note in the session log when limiting starts (with the wanted and sent gradient) and ends.
- While recording (not in ERG), work out once per second the rider and bike mass that the last 60 s fit: work minus air resistance, over g × (climbed height + crr × distance). Only when those 60 s average 3 % or more. If it is below 70 % or above 140 % of the mass in Settings, warn in the snack bar (at most every 5 minutes) and note it in the session log.

### Gradient only

The trainer is sent a gradient that holds the whole resistance, with wind speed and wind coefficient 0, because trainers differ in which fields they apply. It is worked out once a second from the speed. The field-based mode A and the choice between the modes were removed with the [wind and route speed PRD](FR-24%20Wind%20and%20route%20speed%20PRD.md#the-trainer-commands), which has the formula.

## Technical architecture and BLE details

The app is a client-only TypeScript app built with Vite and served as static files. It’s a PWA, so it works offline after the first load. The modules below are the ones of the first version. Later features add their own (the workout engine and library, the route module, the coach folder, the history buffer), described in their PRDs.

*Diagram: Shifts become simulation parameters; samples become a .fit file (data flow · 8 modules, no network)*

The gearing model is the only part that sends commands to the trainer. Everything else reads data and records it.

### Modules

| Module | Job | Tested by |
| --- | --- | --- |
| `ble/ftms.ts` | Connect, take control, parse Indoor Bike Data, send control-point commands one at a time | Parser unit tests with captured byte arrays |
| `ble/hr.ts` | Parse Heart Rate Measurement (0x2A37), 8- or 16-bit values | Parser unit tests |
| `ble/mock.ts` | Fake trainer and strap that produce data from the current resistance, for development without hardware | Used in end-to-end tests |
| `gearing.ts` | Gear table, k, simulation settings, encoding, limits. Pure functions | Unit tests against hand-worked values |
| `state.ts` | Combines the latest readings, computes virtual speed and distance, averages | Unit tests |
| `recorder.ts` | 1 Hz wall-clock sampling, pause and auto-pause, saving to IndexedDB, recovery after reload | Unit tests with a fake clock |
| `fit.ts` | Builds the .fit file with the app’s own FIT encoder (`fitEncoder.ts`) | Decode round-trip tests and the FIT SDK’s own checks |
| `ui/` | Dashboard, controls, settings, history. Plain TypeScript or Preact, kept light | Manual testing |

### BLE notes

- Indoor Bike Data (0x2AD2) starts with a 16-bit flags field. Bit 0 (“More Data”) is inverted: 0 means instantaneous speed is present. Speed is in 0.01 km/h, cadence in 0.5 rpm, power as sint16 in W.
- Trainers may split fields across several notifications. Update only the fields present in each notification.
- Control-point commands must go out one at a time. Keep a queue, wait for the 0x80 response (with a 2 s timeout) before sending the next, and drop simulation commands that have been replaced by newer ones.
- Ask for the screen wake lock while riding, and ask again when the page becomes visible.
- Linux: Web Bluetooth needs BlueZ 5.41 or later. If `navigator.bluetooth` is missing, tell the user to enable `chrome://flags/#enable-experimental-web-platform-features`.

## UI and controls

One full-screen ride view, readable from 2 m away on a laptop or a phone in landscape. The look follows the [style guide](styleguide.md). Gradient, power, and gear are the items a rider reads first. The gradient is deliberately large, as large as the power or larger: it gives the rider orientation on what the road is doing. On a phone, everything is smaller, and the shift buttons never cover a value.

### Ride view layout

- **Top bar:** Connect Trainer and Connect HR (optional) buttons with status dots, a “resistance limited” indicator, Start/Pause, Skip (when a workout or route is chosen), Stop, the name of the chosen ride (free ride, workout, or route), and a ☰ menu with Settings, History, Controls (the keys), Coach folder, Calibration ride, Debug drawer, and Full screen.
- **Left:** the gradient in large type with − and + buttons. With a workout, the workout card sits above it. With a route, the route card takes its place and shows the gradient on the elevation profile ([Climbs PRD](FR-11%20Climbs%20PRD.md)).
- **Milestones:** below the gradient, or on a route stacked to the right of the map, how much is left: distance and climbing on a route, time and steps in a workout, and the next round distance and time in a free ride.
- **Right:** power, 3 s power, cadence, heart rate, speed, distance, and time in a grid of tiles, with power the largest.
- **Bottom bar:** large Easier and Harder buttons on either side of the current gear and its ratio.
- **Debug drawer** (collapsed): raw FTMS values, the last simulation command sent, control-point responses, and reconnect log.

### Keyboard

| Key | Action |
| --- | --- |
| Right arrow | Shift one gear harder |
| Left arrow | Shift one gear easier |
| Up arrow | Gradient +0.5% |
| Down arrow | Gradient −0.5% |
| Space | Start, pause or resume |
| D | Show or hide the debug drawer |
| N | Skip: the next workout step, or on a route the next gradient change ([FR-10.5](FR-10%20Structured%20workouts%20PRD.md), [FR-11.13](FR-11%20Climbs%20PRD.md)) |
| V | On a route, switch between the ride view and the climb view ([FR-11.14](FR-11%20Climbs%20PRD.md)) |

Stop is a button only, with a confirmation, so it can’t be hit by accident. Dark theme by default.

## FIT file output

Each ride produces one FIT activity file, built with the app’s own FIT encoder. The Garmin FIT JavaScript SDK is used by the tests only, to check the output, and is not shipped. Messages are written in this order:

| Order | Message | Content |
| --- | --- | --- |
| 1 | file\_id | type activity, manufacturer development (255), product 1, random serial number, time\_created |
| 2 | device\_info | creator device, software version |
| 3 | event | timer start |
| 4 | record (one per sample) | timestamp, power, cadence, heart\_rate, enhanced\_speed (m/s, virtual), distance (m, virtual). Fields with no reading are left out, so a ride with no strap has no heart\_rate field anywhere, and the lap and session leave out average and max heart rate. |
| 5 | event | timer stop on each pause, timer start on each resume |
| 6 | lap | one lap for the whole ride: start time, elapsed and timer time, distance, average and max power, cadence and heart rate. With a workout, one lap per step instead ([FR-10.11](FR-10%20Structured%20workouts%20PRD.md)). With a route, altitude and position are added to the records and ascent and descent to lap and session ([FR-11.10](FR-11%20Climbs%20PRD.md)). |
| 7 | session | sport cycling, sub-sport from Settings, same totals as the lap |
| 8 | activity | 1 session, local timestamp, total timer time |

- The sub-sport defaults to `virtual_activity`, so Strava shows the ride as a Virtual Ride. The first version defaulted to `indoor_cycling`, but Strava drops the altitude and position of an `indoor_cycling` ride, which a route ride needs ([Climbs PRD](FR-11%20Climbs%20PRD.md)). The rider can switch back in Settings.
- The file has no GPS. Strava takes distance from the record and session fields.
- Pauses are written as timer events, so moving time is right on Strava.
- Check: decode each exported file with the SDK’s decoder in tests and check it reports no errors. Before release, upload a 60-minute ride by hand to strava.com/upload.

## Non-functional requirements

| Area | Requirement |
| --- | --- |
| Shift latency | Key press to command sent: under 100 ms. Felt resistance change depends on the trainer; target under 1 s. |
| Recording | Once per second, no gaps over 2 s during a 2-hour ride while devices are connected. |
| Resilience | Survives a Bluetooth disconnect, a page reload and a closed tab without losing saved samples (at most 10 s lost). |
| Privacy | No network requests from the app's own code after the page loads, and no analytics. All data stays on the device, apart from files the rider chooses to write to a folder ([coach folder](FR-14%20Coach%20folder%20PRD.md)). The service worker may fetch a new version of the page itself. |
| Offline | A PWA with a service worker; works with no connection after the first visit. A new version is applied at launch with one reload, and never while a ride is on. |
| Code | TypeScript in strict mode. Unit tests with Vitest for the parsers, gearing, recorder and FIT encoding. ESLint and Prettier. |
| Bundle | Under 300 KB gzipped, including the FIT encoder. |
| Licence | GPL-3.0-or-later; everything shipped with the app must be compatible with it. |

## Acceptance criteria and test plan

The MVP is done when every item below passes on the real trainer, in Chrome on both Linux and Android.

- [ ] The trainer connects, shows live data, and reconnects on its own after being powered off and on for 20 s, with recording still running. The same holds for a heart-rate strap when one is used.
- [ ] At a steady 90 rpm and 0% gradient, power rises with each gear from 1 to 24. Each step changes power by 5–20%.
- [ ] At 0% gradient, gear 12 (ratio 2.00) and 90 rpm, virtual speed is 22.7 km/h ± 5% (90 rpm × 2.00 × 2.105 m).
- [ ] Changing the gradient from 0% to +8% at the same gear and cadence clearly raises power. A value outside the trainer’s range lights the “resistance limited” indicator.
- [ ] Reloading the page mid-ride brings up the recovery prompt. Resuming gives one continuous file.
- [ ] A 60-minute ride with two pauses exports a .fit file that the FIT SDK decodes without errors. Strava accepts it and shows the right moving time, average power, average heart rate and distance.
- [ ] A ride with only the trainer connected (no heart-rate strap) records, exports and uploads to Strava with no errors and no heart-rate data.
- [ ] Unit tests pass, and the mock trainer can run an entire ride with no hardware.

Test plan:

1. Unit tests: FTMS and HR parsers using captured byte arrays, gearing maths against hand-worked values, recorder with a fake clock, FIT encode then decode.
2. Mock-device tests: the whole flow in the browser with `ble/mock.ts`.
3. Calibration ride: 10 minutes stepping through all gears at 90 rpm with the debug drawer open, to tune the trainer’s assumed mass.
4. Endurance ride: 2 hours on Android with the screen kept on.

## Open questions and future work

Open questions:

- [ ] Exact trainer model (D100, D500 or RCR) and its supported gradient range, read from 0x2AD5 on first connect.
- [x] Does the trainer use the crr and c\_w fields of command 0x11, or only the gradient? The app no longer depends on it: it sends the gradient only ([FR-24](FR-24%20Wind%20and%20route%20speed%20PRD.md)).
- [ ] What mass does the trainer assume in its simulation? The 75 kg default needs calibrating.
- [ ] Is the Zwift Cog 14 teeth on this trainer? Count the teeth.
- [ ] Can the trainer hold high resistance at low flywheel speed (hard gear, low cadence, steep climb)? If not, show the limit indicator instead of the target.
- [ ] Which chainring will be used? Make it a setting or a quick switch in the top bar.

Future work, after the MVP:

- Direct Strava upload with OAuth and `POST /uploads`, through a small serverless function that holds the client secret
- ERG mode and structured workouts, e.g. importing .zwo files
- Gradient profiles from GPX routes
- Shifting with the Zwift Click, using the open-source BikeControl decoding
- Gear changes as FIT events, and auto-shifting to hold a target cadence
