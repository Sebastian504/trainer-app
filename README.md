# Trainer App

A browser app that turns a smart trainer with a single rear sprocket (a Van Rysel D100, D500 or RCR fitted with a Zwift Cog) into a **virtually geared bike**, using only open Bluetooth standards. No Zwift, no Zwift hardware, no backend.

You shift with the arrow keys or on-screen buttons. The app tells the trainer to simulate a road whose resistance matches the chosen virtual gear (24 gears), records the ride once per second, and exports a `.fit` file you upload to Strava by hand.

> **Status: work in progress.** The gearing model, recorder, controller, ride view and a mock trainer are done and tested. The Bluetooth link is written but untested on real hardware; FIT export is written but not yet checked against Strava. Add `?mock` to the URL to run without a trainer. See [Roadmap](#roadmap).

## How it works

The real bike has one fixed ratio (chainring ÷ cog). The app picks a virtual ratio from a gear table and scales the simulation it sends to the trainer, so that at the same cadence the pedals feel like that gear on a real road:

- gear factor `k = virtual ratio ÷ real ratio`
- virtual speed `= k × real speed` (shown, recorded and used for distance)
- gradient and wind-resistance coefficient are rescaled and sent with FTMS _Set Indoor Bike Simulation Parameters_ (0x11)

Recorded power is always what the trainer measures; the model only shapes resistance. The maths, defaults and a gradient-only fallback mode are in the [PRD](specs/MVP%20PRD.md).

## Requirements

- Chrome or Chromium (Web Bluetooth) on Linux (BlueZ 5.41+) or Android. No iOS, Safari or Firefox.
- Served over HTTPS or `localhost`.
- On Linux you may need `chrome://flags/#enable-experimental-web-platform-features`.
- Node.js and npm for development.

## Getting started

```sh
npm install
npm run dev          # http://localhost:5173 (add ?mock for a fake trainer and strap)
```

| Script            | Purpose                                     |
| ----------------- | ------------------------------------------- |
| `npm run dev`     | Vite dev server                             |
| `npm run build`   | Typecheck and build static files to `dist/` |
| `npm run preview` | Serve the production build                  |
| `npm test`        | Unit tests (Vitest)                         |
| `npm run lint`    | ESLint                                      |
| `npm run format`  | Prettier                                    |

## Controls

| Key   | Action                        |
| ----- | ----------------------------- |
| → / ← | Shift harder / easier         |
| ↑ / ↓ | Gradient +0.5% / −0.5%        |
| Space | Start, pause or resume        |
| N     | Skip to the next workout step |
| D     | Show or hide the debug drawer |

Stop is a button only and asks for confirmation. In mock mode the debug drawer has a cadence slider and a "Drop trainer" button for testing reconnects.

## Structured workouts

Pick a workout with the **Workout** button before you start. A workout is a list of timed steps: **ERG** steps ask the trainer to hold a power (FTMS Set Target Power), **free** steps leave gear and gradient to you, with or without a target shown. Workouts have parameters (for example your FTP) that you confirm before the ride, so one file serves every rider. The .fit export has one lap per step. Built in: an FTP test and an interval ride. Add your own by pasting JSON or choosing a file; the format is in the [PRD](specs/Structured%20workouts%20PRD.md#workout-format). If the trainer cannot hold a target power, ERG steps run as free steps with the target shown.

## Project layout

```
src/
  gearing.ts      pure gearing model: gear table, k, simulation params, FTMS encoding
  state.ts        latest readings, virtual speed and distance, averages
  fit.ts          builds the .fit activity file (Garmin FIT SDK)
  workout.ts      workout format: parsing, validation, parameters, steps, position, laps
  workoutLibrary.ts built-in and imported workouts, last-used parameter values
  recorder.ts     1 Hz sampling, pause and auto-pause, saving, recovery
  controller.ts   glue: shifting, throttled trainer commands, reconnect, recording
  storage.ts      IndexedDB (and in-memory) ride storage
  settings.ts     settings saved in localStorage
  ble/            FTMS and heart-rate parsers, device interfaces, mock devices
  ui/             Preact ride view and settings
tests/            Vitest unit tests
specs/            Product requirements
```

## Roadmap

Done: gearing model, Bluetooth FTMS and heart-rate links (unit-tested against fake devices only), mock devices, state, recorder with recovery, `.fit` export and history list, controller, ride view, settings.

Next:

- Upload an exported ride to strava.com/upload and check moving time, power and distance
- PWA offline check and a hardware calibration ride (trainer's assumed mass, mode A vs B)

Out of scope for the MVP: Zwift Click/Play controllers, Strava API upload, routes and GPX, ERG mode, ANT+, iOS.

## Documentation

- [MVP PRD](specs/MVP%20PRD.md): requirements, gearing model, FIT output, acceptance criteria

## Licence

[MIT](LICENSE)
