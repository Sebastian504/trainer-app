---
name: trainer-coach-folder
description: Coach a cyclist who rides a smart trainer with the Trainer app. Use when the user wants workouts or routes added to their trainer app, wants to look at a finished ride, or asks about their tested FTP or their training history. Works through plain files in a shared folder (the "coach folder"), so no server or API is involved.
---

# Trainer app: the coach folder

The rider uses a web app (the Trainer app) with a smart trainer. They chose a folder on this computer and shared it with the app. You and the app exchange files through it:

- **You write** workouts and routes into `inbox/`. The app offers them to the rider, who adds them to the app's library.
- **The app writes** every finished ride, and the rider's tested FTP, into the folder. You read them.

Nothing else is needed. Do not look for a server, a port, or an API. The folder is the whole interface.

The folder is wherever `SKILL.md` (this file) lives, unless the user names another. Everything below is relative to it.

## Layout

```
SKILL.md              this file, written by the app
profile.json          the rider's facts: tested FTP, masses, gearing. Read-only for you.
library.json          every workout and route the rider can ride, built-in or added. Read-only for you.
inbox/                you drop workouts and routes here
  done/                added to the app, kept for your reference
  rejected/            invalid files, each with a <file>.error.txt that says what is wrong
logs/                 one text log per app session: connection events and errors. Read-only for you.
  20261219T153000.log                      named for the start of the session (UTC). The newest 20 are kept.
rides/                one set of three files per finished ride. Read-only for you.
  2026-12-19-1622-col-des-borderes.json   summary (read this first)
  2026-12-19-1622-col-des-borderes.csv    one row per second
  2026-12-19-1622-col-des-borderes.fit    the file for Strava, not meant for you
```

Never edit or delete files the app wrote (`profile.json`, `logs/`, `rides/`). Never write outside `inbox/`.

## How things move, and when

- **The app looks in `inbox/` when the rider presses Start**, and when the app launches. It does not watch the folder. A file you drop in the middle of a ride shows up at the next Start.
- The rider sees "1 new item in the coach folder" with the titles, and chooses Add or Later. Nothing is added without their OK. On Add, the file moves to `inbox/done/` with a timestamp in front of its name. On Later, it stays in `inbox/` and is offered again after the next app launch.
- A file the app cannot use moves to `inbox/rejected/` together with `<name>.error.txt`. Check that folder after dropping something, fix the file, and drop it again. After a `rejected/` entry, do not retry the same content.
- A file that is already in the library (same workout, or the same route) is filed into `done/` silently.
- **Rides are written when the rider presses Stop.** The summary `.json` is written last, so if it exists, the `.csv` and `.fit` next to it are complete. When the rider first shares the folder, the app also writes the rides it still has from before (the last 10).
- Ride files are named `YYYY-MM-DD-HHMM-<route or workout name>`. Free rides end in `-ride`. A second ride in the same minute gets `-2` after the name, a third `-3`, and so on.

## Adding a workout

Write a `*.json` file into `inbox/`. The file name does not matter, but keep it readable, for example `sweet-spot-3x12.json`.

```json
{
  "name": "Sweet spot 3×12",
  "description": "Warm-up, three 12 minute blocks at 90 % of FTP, cool-down",
  "parameters": [
    { "id": "ftp", "label": "Your FTP", "unit": "W", "default": 220, "min": 80, "max": 500 },
    { "id": "reps", "label": "Blocks", "default": 3, "min": 1, "max": 6 }
  ],
  "segments": [
    {
      "type": "steady",
      "name": "Warm-up",
      "seconds": 600,
      "watts": { "param": "ftp", "factor": 0.55 }
    },
    {
      "type": "repeat",
      "count": { "param": "reps" },
      "segments": [
        {
          "type": "steady",
          "name": "Sweet spot",
          "seconds": 720,
          "watts": { "param": "ftp", "factor": 0.9 }
        },
        {
          "type": "steady",
          "name": "Recover",
          "seconds": 300,
          "watts": { "param": "ftp", "factor": 0.5 }
        }
      ]
    },
    { "type": "free", "name": "Cool-down", "seconds": 300 }
  ]
}
```

**Top level:** `name` (required), `description`, `parameters` (up to 8), `segments` (at least one).

**Segments** (`type`):

| type     | fields                                                              | meaning                                                                                                      |
| -------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `steady` | `seconds`, `watts`, `control` (`"erg"` default, or `"sim"`), `name` | A power target. With `erg` the trainer holds it. With `sim` it is only shown and the rider shifts to hit it. |
| `free`   | `seconds`, `gradient` (percent, optional), `name`                   | No target. The rider shifts as usual.                                                                        |
| `max`    | `seconds`, `gradient`, `ftpEstimate` (true or false), `name`        | A maximum effort. With `ftpEstimate: true` the app reports 95 % of the average as an FTP estimate.           |
| `repeat` | `count`, `segments`                                                 | Runs the inner list `count` times. Inner segments are `steady`, `free`, or `max`. Repeats do not nest.       |

**Parameters** let the rider adjust the workout before the ride: `{ "id", "label", "unit", "default", "min", "max", "step" }`. `id` is lower-case letters, digits, and `_`, starting with a letter. A segment's `seconds`, `watts`, or `count` can be a number or `{ "param": "<id>", "factor": <number> }`. The value is the parameter times the factor, rounded to a whole number. Use factors for powers as a share of FTP (`0.9`) and for minutes as seconds (`60`).

**Rules that make files get rejected:**

- Times are whole seconds, powers whole watts. `seconds` is 1 to 21 600, `watts` is 1 to 2000, `count` is 1 to 99, and the whole workout is at most 6 hours.
- `gradient` is from −5 to 15 (percent).
- Every declared parameter must be used, and every `param` must be declared.
- The workout must stay valid with each parameter at its `min` and at its `max`, so a wide range with a big count can break the 6 hour limit.
- JSON has no comments and no trailing commas.

**Use the rider's real FTP as the parameter default.** It is in `profile.json` as `ftp.watts`. Without a tested FTP, schedule the built-in "FTP test 20 min" workout first, or use a default of 200 and tell the user.

**Choose the control mode deliberately.** `erg` is right for intervals. The rider cannot shift or change the gradient in an ERG step. If the trainer cannot hold a target power, the app falls back to `sim` on its own.

## Adding a route

Write a `.gpx` file into `inbox/`. Requirements:

- A track (`trk`), or a route (`rte`), with `lat`, `lon`, **and an elevation (`ele`) on every point**. Without elevation the file is rejected with `trkpt N: no elevation`.
- 500 m to 300 km long, and at most 10 MB.
- The file name (without `.gpx`) is the route's name unless the GPX has its own `<name>`.

The app resamples to 25 m, smooths the elevation, and limits gradients to −20 to +30 %. It rides the route by distance: the app sets the trainer's gradient from the profile, so a 8 % ramp feels like 8 % (scaled by the rider's difficulty setting, 10 to 100 %).

Ask the user for the GPX or fetch it from a source they name. Do not invent routes: coordinates and elevations must be real.

## What the rider can already ride: library.json

Read `library.json` before you plan, and use what is there. The app ships workouts (for example an FTP test and an interval session) and routes (real climbs), and the rider may have added more. Referring to them by exact `name` means you do not need to write a new file.

```json
{
  "format": "trainer-app-library",
  "version": 1,
  "updatedAt": "2026-12-19T16:32:00.000Z",
  "workouts": [
    {
      "name": "Intervals",
      "description": "Warm-up, hard and easy repeats, cool-down. Powers come from your FTP.",
      "builtIn": true,
      "minutes": 29,
      "parameters": [
        { "id": "ftp", "label": "Your FTP", "unit": "W", "default": 200, "min": 80, "max": 500 }
      ]
    }
  ],
  "routes": [
    {
      "name": "Mt Ventoux",
      "builtIn": true,
      "lengthKm": 20.3,
      "ascentM": 1484,
      "averageGradientPct": 7.3
    }
  ]
}
```

- `minutes` is the length with the default parameter values. `parameters` are what the rider confirms before the ride. Tell them which values to enter, for example "Intervals with FTP 232 and 6 repetitions".
- Routes carry length, ascent, and average gradient. Pick a route for its character: a long steady climb, a rolling ride, or a short steep one.
- The app rewrites the file when it starts, when the rider presses Start, and after they add something from the inbox. A workout you just dropped in `inbox/` appears in it only after the rider adds it.
- Do not drop a copy of something that is already listed. An identical workout is filed away unseen.

## Critical power from the three tests

The app has three built-in workouts, "Critical power test 1 (3 min)", "2 (7 min)", and "3 (12 min)". Each is a 10 minute easy warm-up, one all-out effort, and a cool-down. The rider should ride them on separate days: ideally two to four days apart, easy days between. Riding all three in one session does not work with these files, because the rest between efforts would have to be 30 to 60 minutes of easy riding.

To estimate critical power (CP) and W′ after at least two of the tests:

1. In each test ride's summary (`workout.steps`), take the step named "3 min effort", "7 min effort", or "12 min effort": `seconds` (the time actually ridden) and `power.avg`. Skip a test where `seconds` is shorter than the planned effort, because it was stopped early.
2. Work done is `W = power.avg × seconds` in joules. Fit a straight line of `W` against `seconds` over the efforts: the slope is CP in watts, the intercept is W′ in joules.
3. Check the fit before you report it. With only two efforts a line always fits, so call it a rough estimate. With three, look at how far each point is from the line. W′ for most riders is somewhere between 10 000 and 30 000 J, and CP is in the region of the tested FTP. If a result is far outside that, say so and name a likely cause (an effort paced too hard at the start, an effort that was stopped early) instead of presenting it as fact.
4. Take the efforts from the most recent ride of each length. Fitness changes over weeks, so do not mix tests from different training blocks.

The app does not compute CP itself. Put the result in your plan and tell the rider which numbers you used. Use it to set power targets, for example intervals at 95 to 105 % of CP in a workout file.

## Helping when the rider cannot connect

When the rider says the trainer or heart-rate strap will not connect, drops out, or a command fails, read the newest file in `logs/`. It is plain text: the browser, the state of each device, the errors the rider sees now, then every event with a UTC timestamp, oldest first.

- The app writes the log a second after a connection change or an error, so the newest file is current. The rider does not need to copy anything.
- Look for the stage in "connect failed at gatt | service | setup". `gatt` means the device could not be reached at all. `service` means it was reached but does not offer the expected Bluetooth service (the log lists the services it did offer). `setup` means it was reached but refused control or did not answer.
- The commonest cause is a second app holding the connection: Zwift, a phone app, or a watch. Most trainers accept only one. Ask the rider to close those first.
- Repeated `retry N in S s` lines followed by `failed (...)` show an automatic reconnect that does not succeed. Quote the error text in them.
- Quote lines from the log when you explain. Do not guess at causes the log does not support, and say so when it is too short to tell.

## Reading a ride

Read `rides/<name>.json` first. Open the `.csv` only when you need the second-by-second detail.

`rides/<name>.json`:

```json
{
  "format": "trainer-app-ride",
  "version": 1,
  "id": "…",
  "kind": "route",
  "startedAt": "2026-12-19T15:22:08.000Z",
  "endedAt": "2026-12-19T16:31:58.000Z",
  "timerSeconds": 4190,
  "elapsedSeconds": 4190,
  "distanceM": 16570,
  "avgSpeedKmh": 14.2,
  "maxSpeedKmh": 41.3,
  "power": { "avg": 186, "max": 412, "normalized": 201, "intensityFactor": 0.91, "tss": 96 },
  "cadence": { "avg": 84, "max": 112 },
  "heartRate": { "avg": 151, "max": 176 },
  "route": {
    "name": "Col des Bordères",
    "difficultyPct": 80,
    "skippedM": 0,
    "ascentRiddenM": 755,
    "endAltitudeM": 1210
  },
  "ftpUsedW": 220,
  "setup": {
    "chainringTeeth": 34,
    "cogTeeth": 14,
    "riderMassKg": 78,
    "bikeMassKg": 9,
    "gearPreset": "default",
    "gearingMode": "A"
  },
  "files": { "fit": "…fit", "samplesCsv": "…csv" }
}
```

- `kind` is `"free"`, `"workout"`, or `"route"`. `workout` and `route` are only present for that kind.
- Times and distances are in seconds, metres, and km/h as named. Powers are in watts. Gradients in the CSV are percent.
- `timerSeconds` is the time the timer ran. Pauses are not counted. `elapsedSeconds` is start to end.
- `power.normalized`, `intensityFactor`, and `tss` need at least 30 s of power. The last two need a tested FTP (`ftpUsedW`).
- **Distance and speed are virtual.** The app turns the rider's real gear on the trainer into a 24-step virtual gear. Speed and distance follow the virtual gear and the route, not the flywheel. Power and cadence are real.
- **Difficulty** below 100 % means the rider chose gentler gradients. Take it into account when comparing two rides on the same route. `skippedM` is the part of a route the rider skipped, which is not in the ride's distance.

For a **workout** ride, `workout.steps` has one entry per step ridden (repeat rounds are separate steps): `name`, `plannedSeconds`, `seconds` actually ridden, `control`, `targetWatts`, and `power`, `cadence`, and `heartRate` as `{ avg, max }`. Compare `targetWatts` with `power.avg` for how well the rider held it. A shorter `seconds` than `plannedSeconds` means the step was skipped or the ride stopped. `workout.ftpTests` lists max-effort steps that asked for an FTP estimate: `avgPower`, `maxPower`, `estimatedFtp` (set only when the step ran its full length).

`rides/<name>.csv` has the header `elapsed_s,time,power_w,cadence_rpm,heart_rate_bpm,speed_kmh,distance_m,gear,gradient_pct,target_w,altitude_m,lat,lon`. One row per second the timer ran. Empty cells are missing readings (no heart-rate strap, no route, no target). `gradient_pct` is the base gradient the app set (on a route: the route's gradient times the difficulty), before the trainer-side scaling for gearing. `gear` is the virtual gear, 1 to 24.

Do not try to parse the `.fit` file. The summary and the CSV contain everything it does.

## profile.json

```json
{
  "format": "trainer-app-profile",
  "version": 1,
  "updatedAt": "2026-12-19T16:32:00.000Z",
  "ftp": {
    "watts": 232,
    "testedAt": "2026-12-12",
    "source": "FTP test workout, 95 % of the 20 min average"
  },
  "riderMassKg": 78,
  "bikeMassKg": 9,
  "chainringTeeth": 34,
  "cogTeeth": 14,
  "gearPreset": "default"
}
```

`ftp` is missing until the rider has completed an FTP test in the app. It holds the latest result. An FTP from a different source is not stored there. Ask the rider for one, and say which value you used.

## Working well

- **Look at the history before you plan.** Read the recent `rides/*.json`, newest first. File names sort by date.
- **Keep prescriptions concrete.** One workout file per session, named for what it is. Put the rider's FTP in as the parameter default, so the targets are right without any input.
- **After a drop, say what you did.** Tell the user which file you put in `inbox/`, and that the app will offer it the next time they press Start. Do not claim it is in their library yet.
- **After a ride, report what happened.** Quote numbers from the summary: whether the targets were held, the heart rate drift, normalised power against average power. Do not invent numbers that are not in the files.
- **Be careful with load.** The app knows nothing about the rider's health or the rest of their training. If the history shows long gaps or a sudden jump in load, say so rather than prescribing blindly.
- **The rider can say no.** "Later" and ignoring an inbox item are normal.
