# Structured workouts – PRD

Dec 19, 2026 · @You

Extends the [MVP PRD](FR-01%20MVP%20PRD.md), which lists "ERG mode and structured workouts" as out of scope. This feature adds them. Requirement IDs continue the numbering (FR-10, after FR-9 in the [ride history graphs PRD](FR-09%20Ride%20history%20graphs%20PRD.md)). The [workout library PRD](FR-13%20Workout%20library%20PRD.md) extends the format and the library described here: ramp segments, notes, workout types, parameter sources, and a rider FTP.

## Overview

A workout is a list of timed segments. Each segment either asks the trainer to hold a fixed power (ERG), or leaves the rider in charge of gear and gradient, with or without a target to aim at. The app steps through the segments, controls the trainer accordingly, shows what is coming, and records one lap per segment so Strava shows the intervals.

Examples this has to support:

- **FTP test:** a 10 minute warm-up, three short openers, 5 minutes easy, then 20 minutes at maximum sustainable power, ending with an estimate of FTP.
- **Interval ride:** a warm-up, 5 × (3 minutes hard, 2 minutes easy), a cool-down.

The virtual gearing stays the core of the app. Workouts add a second way to ride, not a replacement: segments choose per segment whether the trainer holds the power (ERG) or the rider shifts (simulation).

Goals:

- Ride a preset workout with power targets over time, start to finish, on the real trainer.
- Mix ERG and gear-and-gradient segments in one workout.
- Reuse one workout file for any rider and any day: the key numbers (powers, durations, repeat counts) are parameters the rider confirms before the ride, with defaults from the file.
- Bring your own workouts through a small documented file format.
- Keep one lap per segment in the exported .fit file.
- Stay a static page: no network, no accounts, no new dependencies.

## Scope and non-goals

In scope:

- A workout format (JSON) with four segment kinds: steady, free, max effort and repeat
- Targets in watts, either fixed in the file or taken from parameters
- Workout parameters with defaults, asked before the ride (FR-10.14)
- A small library: built-in workouts plus your own, imported by pasting text or choosing a file
- A workout engine that follows the ride timer, with skip and pause
- ERG control through FTMS Set Target Power, with a fallback when the trainer does not support it
- Display: target graph, segment countdown, next-segment preview and a visual cue before a change
- One lap per segment in the .fit file, and recovery after a page reload
- An FTP estimate after a completed max-effort segment that asks for it

Out of scope:

- An FTP setting in this feature. A workout can still ask for FTP as a parameter and derive its targets from it (FR-10.14). The [workout library PRD](FR-13%20Workout%20library%20PRD.md) adds the rider's FTP and pre-fills matching parameters.
- An in-app workout editor
- `.zwo` import, ramp segments, distance-based segments
- Power nudging (±5% during a segment)
- Audio cues
- A guard against stalling in ERG at very low cadence
- FIT workout messages (the file has laps, not a structured workout definition)
- Showing the stored FTP anywhere in the app, or using it to fill parameters (the [workout library PRD](FR-13%20Workout%20library%20PRD.md) does both)

## Workout format

A workout is a JSON object. Times are whole seconds, power is whole watts. Wherever a segment takes a whole number (`seconds`, `watts`, `count`), it can instead take a parameter reference, so the same file works for different riders (see Parameters below).

The [workout library PRD](FR-13%20Workout%20library%20PRD.md#format-changes) adds to this format: `category`, a per-segment `note`, `ramp` segments, `gradient` on `steady`, `cpEffort` on `max`, and parameter `source` and `scale`. They are described there and in `docs/workout-format.md`, not repeated here.

```json
{
  "name": "FTP test",
  "description": "Warm-up, then 20 min as hard as you can hold",
  "parameters": [
    { "id": "warmup", "label": "Warm-up power", "unit": "W", "default": 120, "min": 50, "max": 300 }
  ],
  "segments": [
    { "type": "steady", "name": "Warm-up", "seconds": 180, "watts": { "param": "warmup" }, "control": "erg" },
    { "type": "max", "name": "20 min test", "seconds": 1200, "ftpEstimate": true },
    { "type": "free", "name": "Cool-down", "seconds": 300 }
  ]
}
```

A second example derives every power from one FTP value and lets the rider choose the repeat count and interval length:

```json
{
  "name": "Intervals",
  "parameters": [
    { "id": "ftp", "label": "Your FTP", "unit": "W", "default": 200, "min": 80, "max": 500 },
    { "id": "reps", "label": "Repetitions", "default": 5, "min": 1, "max": 12 },
    { "id": "hard", "label": "Hard interval", "unit": "min", "default": 3, "min": 1, "max": 10 }
  ],
  "segments": [
    { "type": "steady", "name": "Warm-up", "seconds": 600, "watts": { "param": "ftp", "factor": 0.55 } },
    {
      "type": "repeat",
      "count": { "param": "reps" },
      "segments": [
        { "type": "steady", "name": "Hard", "seconds": { "param": "hard", "factor": 60 }, "watts": { "param": "ftp", "factor": 1.05 } },
        { "type": "steady", "name": "Easy", "seconds": 120, "watts": { "param": "ftp", "factor": 0.5 } }
      ]
    },
    { "type": "free", "name": "Cool-down", "seconds": 300 }
  ]
}
```

| Segment | Fields | Behaviour |
| --- | --- | --- |
| `steady` | `seconds`, `watts`, `control`: `"erg"` (default) or `"sim"`, optional `name` | A power target. In `erg` the trainer holds it. In `sim` the target is only shown and the rider shifts to hit it. |
| `free` | `seconds`, optional `gradient` (percent, −5 to 15), optional `name` | No target. Simulation mode, the rider shifts. |
| `max` | like `free`, plus optional `ftpEstimate` (boolean) | A maximum effort, always simulation mode. The app reports the segment's average power at its end. |
| `repeat` | `count`, `segments` (a list of `steady`, `free` or `max`) | The inner list runs `count` times. Repeats do not nest. |

### Parameters

A workout may declare up to 8 parameters. Each one is asked for before the ride (FR-10.14).

| Field | Meaning |
| --- | --- |
| `id` | Name used in references: lower-case letters, digits and `_`, starting with a letter, unique within the workout. |
| `label` | The question shown to the rider. |
| `unit` | Optional text shown next to the value, such as `W` or `min`. Display only. |
| `default` | The value pre-filled in the dialog. |
| `min`, `max` | The values the rider may enter, `min` ≤ `default` ≤ `max`. |
| `step` | Optional, default 1. Allows values such as 2.5 minutes with `step: 0.5`. |

A reference is `{ "param": "id" }` or `{ "param": "id", "factor": 0.9 }`. The value used is the parameter multiplied by the factor (default 1, must be greater than 0), rounded to the nearest whole number. A factor of 60 turns minutes into seconds. A factor of 0.9 gives 90% of an FTP value, so one file serves every rider without an FTP setting.

### Validation

Segment seconds 1 to 21 600, whole workout at most 6 hours, `watts` 1 to 2000, `count` 1 to 99, at least one segment. Parameters: unique ids, `min` ≤ `default` ≤ `max`, every reference names a declared parameter, every declared parameter is used somewhere (an unused one is probably a typo in an id), factors greater than 0. The file is checked with the defaults, and again with each parameter alone at its `min` and at its `max`, so a value inside the range cannot silently produce an invalid workout. Combinations of several parameters are checked when the rider confirms the dialog (FR-10.14). Anything invalid is rejected with a message that names the problem and where it is, for example `segments[2].watts: must be a whole number from 1 to 2000` or `parameters[1]: "reps" is never used`. Unknown fields are ignored.

## Functional requirements

1. **FR-10 Structured workouts**
   1. **FR-10.1 Format and parsing.** A pure module parses and validates the format above, resolves it with a set of parameter values into a plain workout with no parameters left, and expands repeats into a flat list of steps, each with its start time within the workout, duration, kind, control mode, optional target and optional gradient. Total duration and number of steps are available without running anything.
   2. **FR-10.2 Library.** The app ships a few built-in workouts, including at least an FTP test and an interval ride. Riders add their own by pasting JSON into a text box or choosing a file. Imported workouts are stored on the device (FR-8.2 style: survive reloads) and can be deleted. Built-ins cannot be deleted or edited. A workout can be previewed (name, total time, target graph, using its default parameter values) before it is selected.
   3. **FR-10.3 Starting.** The rider picks a workout while no ride is running, or picks none for a free ride, which stays the default. If the workout has parameters, the rider confirms them first (FR-10.14). Start begins recording and the workout together. Selecting or clearing a workout during a ride is not possible.
   4. **FR-10.4 Engine.** The workout follows the ride timer (FR-6), so pauses and auto-pauses stop the workout clock too. One-second resolution. Segment changes happen within 1 s of the planned time. When the last step ends, the workout is complete: the trainer returns to simulation with the rider's last gear and gradient, recording continues, and a message offers to keep riding or Stop.
   5. **FR-10.5 Skip.** A Skip control (button, and `N` on the keyboard) ends the current step and starts the next one immediately. The skipped step's lap is closed at that moment. Skipping the last step completes the workout. Skip is not offered when there is no workout. With a route, Skip does something else: it jumps to the next gradient change (FR-11.13).
   6. **FR-10.6 Trainer control in ERG segments.** On entering an ERG step, send Set Target Power (opcode 0x05, sint16 W) once, then again every 5 s as a keep-alive, and after any reconnect (FR-1.5). The command goes through the existing queue (FR-2.5). The target is limited to the trainer's Supported Power Range (0x2AD8) when the trainer reports it. While an ERG step is active, the gear tile shows the target power, the shift keys and buttons read −5 W and +5 W and change it for that step (test steps cannot be changed), and gradient changes do nothing.
   7. **FR-10.7 Trainer control in simulation segments.** On entering a `free`, `max` or `sim` step, send the simulation parameters again (FR-2.3) so the trainer leaves target-power mode. The gear stays as the rider last left it. If the segment sets a `gradient`, it becomes the base gradient at that moment, and the rider can still change it with the gradient keys. A `steady` step in `sim` control behaves like a free step, with the target shown on screen.
   8. **FR-10.8 No ERG support.** On connect, read the trainer's supported target settings (Fitness Machine Feature, 0x2ACC, already read per FR-2.1) and, for a workout with ERG steps, tell the rider before starting if the trainer cannot hold a target power. If the trainer rejects 0x05 at run time, or does not support it, the app runs those steps in `sim` control, shows a notice, and continues. A workout is never blocked by this.
   9. **FR-10.9 Display.** The ride view gains, while a workout is active:
      - a target graph in the free area below the gear tile: the whole workout as target power over time, with a "now" marker and the already ridden part dimmed
      - the current step's name, kind and target, and a large countdown of the time left in the step
      - a preview of the next step
      - a visual cue for the last 10 s of a step (the countdown and the next-step preview change colour and pulse), and an "ERG" or "Free" label so the rider knows who is in control
      - the current target under the power value ("target 250 W")

      There is no audio. Max-effort steps show the running average power of the segment so far.
   10. **FR-10.10 Recording.** Each recorded sample carries the target power in effect (none if there was none). The ride stores the resolved workout with the parameter values used, the position of every skip and the start time of every step, so laps and the workout position can be rebuilt.
   11. **FR-10.11 FIT export.** The .fit file has one lap per executed step. Each iteration of a repeat is its own lap, and a skipped step is a shorter lap. Every lap carries start time, elapsed and timer time, distance, and average and maximum power, cadence and heart rate, with the same "leave out what has no reading" rule as the session (FR-7.1 and the MVP FIT section). The session message keeps the totals for the whole ride. The workout name is not written into the file. The target power is not written to the records (the FIT record message has no field for it).
   12. **FR-10.12 Recovery.** After a page reload, resuming a ride that had a workout restores the workout at the right place, rebuilt from the saved resolved workout (the parameters are not asked again), the timer seconds already ridden and the recorded skips. The time away counts as a pause (as in FR-6.4). If the reload happened during an ERG step, the target power is sent again on resume.
   13. **FR-10.13 FTP estimate.** A `max` step with `ftpEstimate` set shows, when it ends, a result card with its duration, average power, maximum power and the estimate, which is 95% of the average power, rounded to whole watts. The estimate is shown only if the step ran for its full length, otherwise the card says it was not completed. Seconds with no power reading are left out of the average. When the ride is stopped, the app keeps the estimate as the rider's tested FTP, with the date, so that ride summaries can give intensity and training stress and the coach folder's `profile.json` can show it ([coach folder PRD](FR-14%20Coach%20folder%20PRD.md)). The first version of this feature did not store it. The [workout library PRD](FR-13%20Workout%20library%20PRD.md) (FR-13.12) changes the rule again: the rider is asked before a new value replaces the old one.
   14. **FR-10.14 Parameters.** When the rider selects a workout that declares parameters, a dialog asks for them before the ride can start.
      - One field per parameter, in file order, showing the label, the unit, the allowed range and a number input that respects `min`, `max` and `step`. The field is pre-filled with the value last used for this workout on this device, or the file's `default` if there is none, and a "Reset to defaults" button restores the file's defaults.
      - A live preview of the target graph, the number of steps and the total time updates as values change.
      - Values outside `min` to `max` or off the `step` are refused with a message next to the field. If the combination of values makes the workout invalid (for example a total over 6 hours), Start stays disabled and the message says why.
      - The confirmed values are fixed for the ride and saved with it (FR-10.10). Changing them means ending the ride.
      - Last-used values are stored on the device per workout and survive reloads. Deleting a workout deletes them.
      - A workout without parameters starts exactly as before, with no dialog.

## Behaviour details

- **Timer time, not wall-clock time.** The workout clock counts the same seconds as the ride timer. A 10-minute pause moves nothing in the workout.
- **Steps that start during a pause.** If a step boundary falls on a paused second, the change takes effect when riding resumes.
- **Free ride.** With no workout selected, nothing in the ride view changes from today. The new tiles and the target graph appear only with a workout.
- **Gear in ERG.** The gear index is kept. Returning to a simulation step restores the same gear that was set before the ERG step.
- **Auto-pause.** Auto-pause behaves as in FR-6.3. A rider who stops pedalling in an ERG step pauses the workout.
- **Disconnect.** A trainer drop during a step does not move the workout on. After reconnecting, the current step's control command is sent again.

## Non-functional requirements

| Area | Requirement |
| --- | --- |
| Timing | Step boundaries within 1 s. The new control command is sent within 250 ms of the boundary (it goes through the 4 commands per second limit). |
| Resilience | A reload, a Bluetooth drop and a closed tab lose at most 10 s of the ride (FR-6.4) and never lose the workout position. |
| Privacy | No change. Workouts and their results stay on the device. |
| Offline | No change. Built-in workouts are part of the page. |
| Bundle | Adds under 10 KB gzipped. No new dependencies. |
| Code | TypeScript in strict mode. Parsing, validation, expansion and the engine are pure and unit-tested. |

## Acceptance criteria and test plan

Done when every item below passes on the real trainer, in Chrome on Linux and on Android.

- [ ] The trainer reports whether it supports power targets, and the app shows it before a workout with ERG steps starts.
- [ ] In an ERG step the power holds the target within ±5% at 70, 90 and 100 rpm, and the shift keys do nothing.
- [ ] After an ERG step, a simulation step feels like the same gear as before it; the transition does not need a reconnect.
- [ ] A workout with parameters asks for them before the ride, pre-filled with the defaults (or the last values used). Changing a value updates the preview and the total time, and out-of-range values are refused.
- [ ] The same interval workout ridden with two different FTP values gives different targets, with no change to the file.
- [ ] After a reload mid-ride, the workout resumes with the same parameter values and does not ask again.
- [ ] The built-in FTP test runs end to end, shows the result card, and the estimate is 95% of the 20-minute average.
- [ ] An interval workout with a repeat runs every iteration, with the cue in the last 10 s of each step.
- [ ] Pausing and auto-pausing stop the workout clock; resuming continues in the same step.
- [ ] Skip works in the middle of a step and on the last step.
- [ ] A reload in the middle of a step brings back the workout at the right position, and ERG resumes after the dialog.
- [ ] The exported .fit has one lap per step, a skipped step is shorter, it decodes without errors, and Strava shows the laps.
- [ ] Pasting a malformed workout shows a message naming the problem and changes nothing.
- [ ] With the trainer's power-target support disabled (mock), the workout still runs, with a notice.
- [ ] Unit tests pass, and a whole workout runs against the mock trainer.

Test plan:

1. Unit tests: parsing and validation (valid, every error message, unused and unknown parameters, factors, values at `min` and `max`), parameter resolution (factor, rounding, minutes to seconds, a parameter as `count`), repeat expansion and total time, the engine with a fake clock (advance, pause, skip, last-step skip, completion), position rebuilt from timer seconds and skips, FIT laps with encode and decode.
2. Mock-device tests: the mock trainer gains a target-power mode (power follows the target, not the cadence) and an option to reject the command. Whole workouts run against it, including a dropped connection and a reload.
3. A real FTP test and an interval ride on the trainer, followed by a Strava upload to check the laps.

## Relationship to other features

- **Ride history graphs (FR-9).** The power history graph can show the target ahead of "now", using the configurable "now" position in FR-9.10. This is optional here: the workout works without it, with the target graph in FR-10.9 on its own.
- **Virtual gearing.** Unchanged in simulation steps. In ERG steps the gearing model is not used.

## Open questions and future work

Open questions:

- [ ] Does this trainer support Set Target Power, and what is its supported power range (0x2AD8)? To be read from the debug log on the first connect.
- [ ] The default parameter values and factors of the built-in workouts (warm-up power for the FTP test, FTP and the percentages for the interval ride). These are placeholders until you choose them for your own fitness. The rider can change them before every ride.
- [x] Should a parameter be able to name a setting it takes its default from, for example an FTP parameter filled from an FTP setting? Not in this version. Answered by the [workout library PRD](FR-13%20Workout%20library%20PRD.md) (parameter `source`).
- [ ] Should the rider be able to change the gradient in a `max` step, or should that be locked for a fair test? FR-10.7 allows it.
- [ ] How does the trainer behave when it changes between target-power mode and simulation mode (a pause in the resistance, a jump)? To be seen on the trainer.

Future work, after this feature:

- Power nudging of ±5% during a segment
- An FTP setting that pre-fills matching parameters and receives the FTP test's estimate (specified in the [workout library PRD](FR-13%20Workout%20library%20PRD.md))
- Audio cues, ramp segments, `.zwo` import, an in-app editor
- A guard against stalling in ERG at very low cadence
- FIT workout messages, so Strava and other tools see the structure
