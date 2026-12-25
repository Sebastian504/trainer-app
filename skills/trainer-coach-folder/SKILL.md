---
name: trainer-coach-folder
description: Coach a cyclist who rides a smart trainer with the Trainer app. Use when the user wants workouts or routes added to their trainer app, wants to look at a finished ride, or asks about their threshold power, FTP, or training history. Works through plain files in a shared folder (the "coach folder"), so no server or API is involved.
---

# Trainer app: the coach folder

The rider uses a web app (the Trainer app) with a smart trainer. They chose a folder on this computer and shared it with the app. You and the app exchange files through it:

- **You write** workouts and routes into `inbox/`. The app offers them to the rider, who adds them to the app's library.
- **The app writes** every finished ride, and the rider's power profile (threshold power, W′, and test efforts), into the folder. You read them.

Nothing else is needed. Do not look for a server, a port, or an API. The folder is the whole interface. The one addition is the **coach link** (see "Coach links" below): a link in the chat that selects something for the rider to ride now.

The folder is wherever `SKILL.md` (this file) lives, unless the user names another. Everything below is relative to it.

## Layout

```
SKILL.md              this file, written by the app
coach-links/SKILL.md  the skill for coach links (ride this now), written by the app
profile.json          the rider's facts: threshold power, W′, test series efforts, zones, masses, gearing. Read-only for you.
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
  "description": "Warm-up, three 12 minute blocks at 90 % of threshold power, cool-down",
  "category": "tempo",
  "parameters": [
    {
      "id": "ftp",
      "label": "Your threshold power",
      "unit": "W",
      "default": 150,
      "min": 40,
      "max": 600,
      "step": 5,
      "source": "ftp"
    },
    { "id": "reps", "label": "Blocks", "default": 3, "min": 1, "max": 6 }
  ],
  "segments": [
    {
      "type": "steady",
      "name": "Warm-up",
      "seconds": 600,
      "watts": { "param": "ftp", "factor": 0.55 },
      "note": "Easy spinning."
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

**Top level:** `name` (required), `description`, `category`, `parameters` (up to 8), `segments` (at least one).

**Always give a workout a `category`.** It decides where the workout appears in the app's picker. One of: `test`, `recovery`, `endurance`, `tempo` (tempo and sweet spot), `threshold`, `vo2max`, `sprint`, `strength` (low cadence, big gear, and gradient, ridden in simulation). It describes the training purpose, not the length. A missing or unknown value files the workout under "Other", which is hard to find.

**Segments** (`type`):

| type     | fields                                                                                                                    | meaning                                                                                                                                                                                                                |
| -------- | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `steady` | `seconds`, `watts`, `control` (`"erg"` default, or `"sim"`), `gradient` (percent, used with `sim`), `name`, `note`        | A power target. With `erg` the trainer holds it. With `sim` it is only shown and the rider shifts to hit it. A `gradient` sets the base gradient when the step starts: use it with `sim` for climbs and big-gear work. |
| `ramp`   | `seconds`, `from`, exactly one of `to` or `perMinute` (watts gained per minute), `control`, `ftpEstimate`, `name`, `note` | A target that moves in a straight line, in watts. `from` and `to` must differ. In ERG the trainer follows it.                                                                                                          |
| `free`   | `seconds`, `gradient` (percent, optional), `name`, `note`                                                                 | No target. The rider shifts as usual.                                                                                                                                                                                  |
| `max`    | `seconds`, `gradient`, `ftpEstimate` (true or false), `cpEffort` (true or false), `name`, `note`                          | A maximum effort. With `ftpEstimate: true` the app reports 95 % of the average as a threshold power estimate. `cpEffort` is for the app's threshold test series only: do not use it in your own files.                 |
| `repeat` | `count`, `segments`                                                                                                       | Runs the inner list `count` times. Inner segments are `steady`, `ramp`, `free`, or `max`. Repeats do not nest.                                                                                                         |

**`note`** is up to 120 characters on any segment: shown under the step name and in the next-step preview. Use it for what the rider should do or feel ("50 to 60 rpm in a hard gear", "hard, about 8 out of 10"). It does not change control, and the app does not check cadence.

**Parameters** let the rider adjust the workout before the ride: `{ "id", "label", "unit", "default", "min", "max", "step", "source", "scale" }`. `id` is lower-case letters, digits, and `_`, starting with a letter. A segment's `seconds`, `watts`, or `count` can be a number or `{ "param": "<id>", "factor": <number> }`. The value is the parameter times the factor, rounded to a whole number. Use factors for powers as a share of threshold power (`0.9`) and for minutes as seconds (`60`).

**Rules that make files get rejected:**

- Times are whole seconds, powers whole watts. `seconds` is 1 to 21 600, `watts` is 1 to 2000, `count` is 1 to 99, and the whole workout is at most 6 hours.
- `gradient` is from −5 to 15 (percent).
- Every declared parameter must be used, and every `param` must be declared.
- The workout must stay valid with each parameter at its `min` and at its `max`, so a wide range with a big count can break the 6 hour limit.
- JSON has no comments and no trailing commas.

**Use the profile parameters instead of fixed watts.** A parameter with `"source": "ftp"` (or `"cp"`, or `"wprime"`) is pre-filled with the rider's current number from their power profile, so the workout stays right when the rider gets fitter. `scale` multiplies the profile value (a ramp that starts at 40 % of threshold power: `"source": "ftp", "scale": 0.4`). Keep `default` at **150** for an `ftp` or `cp` parameter: it is used when the rider has no value yet and is easy for nearly everyone. Do not put the rider's threshold power in as a default. Express powers as factors of the parameter (`0.9` for 90 %). The `source` values are `ftp` and `cp` (both the threshold power, W), `wprime` (kJ), and `cpNextEffort` (the length of the next effort of the test series, for the app's own test).

**W′ is for sizing efforts above threshold power.** A constant effort of `t` seconds can use `threshold + W′ ÷ t` watts (W′ in joules, that is kJ × 1000). A file cannot add two parameters, so compute that number yourself from `profile.json` and write it as fixed `watts`, and tell the rider the threshold power and W′ you used.

**Workouts for riders who do not know their threshold power.** Free-riding workouts with a `note` per segment and no parameter with a `source` need no numbers and are listed under "No numbers". If `profile.json` has no `ability`, offer one of those, or the built-in "Ramp test" (the least demanding test, about 15 to 20 minutes). A threshold power with `source: "estimated"` is a rough guess, not a test.

**Choose the control mode deliberately.** `erg` is right for intervals. The rider cannot shift or change the gradient in an ERG step. If the trainer cannot hold a target power, the app falls back to `sim` on its own.

## Adding a route

Write a `.gpx` file into `inbox/`. Requirements:

- A track (`trk`), or a route (`rte`), with `lat`, `lon`, **and an elevation (`ele`) on every point**. Without elevation the file is rejected with `trkpt N: no elevation`.
- 500 m to 300 km long, and at most 10 MB.
- The file name (without `.gpx`) is the route's name unless the GPX has its own `<name>`.

**Wind.** A route can carry one wind, which the rider feels and which changes their speed. Add it as an extension on `trk` (or on `rte` for route points), after `name` and `type` and before `trkseg`, with the app's namespace on the `gpx` element:

```xml
<gpx version="1.1" creator="coach" xmlns="http://www.topografix.com/GPX/1/1" xmlns:ta="urn:trainer-app:gpx:1">
  <trk>
    <name>Coast road, westerly</name>
    <extensions><ta:wind from="270" speed="5.0"/></extensions>
    <trkseg>…</trkseg>
  </trk>
</gpx>
```

`from` is the direction the wind comes from, in degrees clockwise from north (0 to less than 360). `speed` is in **metres per second**, 0 to 25 (18 km/h is 5.0); 0 means no wind. A missing or impossible value rejects the file. The wind is the same on every ride of the route and cannot be edited in the app: for another wind, write another file, with its own name.

The app resamples to 25 m, smooths the elevation, and limits gradients to −20 to +30 %. It rides the route by distance: the app sets the trainer's gradient from the profile, so a 8 % ramp feels like 8 % (scaled by the rider's difficulty setting, 10 to 100 %).

### How long a route takes

The app's route list shows an estimated ride time for every route when the rider has a threshold power. Use it to judge whether a route fits the time the rider has. `library.json` does not carry the time yet, so compute a rough check yourself from `profile.json` and a route's length and ascent, and tell the rider it is a planning aid.

- **What it is.** The time for one steady power held on the whole route, as moving time. Pauses and skipped distance are not counted. The power is the rider's threshold power times an effort: Easy 60 %, Steady 75 % (the default), Hard 90 %. The app solves `P = v · (m · g · (s · d + crr) + ½ · 1.2 · CdA · (v + w) · |v + w|)` for the speed `v` on every 25 m of the route, with `m` the rider's plus the bike's mass, `s` the gradient, `d` the difficulty (10 to 100 %), `w` the headwind (negative from behind), and the rider's `crr` and `CdA`. Speed is limited to 70 km/h and is never below 3 km/h. The gear does not change the result, and the ride itself uses the same model.
- **The facts it uses.** For each route the app keeps the length, ascent, descent, the average gradient (ascent divided by length), and the route's length at each gradient in bands of 0.5 %.
- **By hand, as a rough check.** With only length and ascent, take the average gradient `s = ascent ÷ length`, solve the equation above for `v` at the steady power, and divide the length by `v`. At 225 W and 85 kg of rider and bike, a flat road gives about 36 km/h, 3 % about 23 km/h, 5 % about 16 km/h, 7 % about 13 km/h, and 10 % about 9 km/h. These are calm figures: a route with a `wind` takes longer on a windy loop, and longer or shorter on a one-way route depending on its direction. This is rough: a route that climbs and then descends takes longer than its average gradient says, because the descent cannot make up the time.
- **Judge it.** A rider whose real sustainable power is below the threshold power in `profile.json` will take longer. A Hard effort is hard to hold for more than an hour, and a long route at Hard will take longer than estimated.

Ask the user for the GPX or fetch it from a source they name. Do not invent routes: coordinates and elevations must be real.

## What the rider can already ride: library.json

Read `library.json` before you plan or add a workout, and use what is there. The app ships about 17 workouts (tests, endurance, sweet spot, threshold, VO2max, sprints, strength and climbing) and routes (real climbs), and the rider may have added more. Check for a near duplicate by `type`, `minutes`, and `name` before you write a new file. Referring to an existing workout by exact `name` means you do not need to write one.

```json
{
  "format": "trainer-app-library",
  "version": 2,
  "updatedAt": "2026-12-19T16:32:00.000Z",
  "workouts": [
    {
      "id": "builtin:vo2max-intervals",
      "name": "VO2max intervals",
      "description": "Warm-up, hard intervals at 120 % of threshold power with easy rest at 50 %, cool-down.",
      "type": "vo2max",
      "builtIn": true,
      "minutes": 38,
      "control": "erg",
      "needsRidersNumbers": true,
      "parameters": [
        {
          "id": "ftp",
          "label": "Your threshold power",
          "unit": "W",
          "default": 150,
          "min": 40,
          "max": 600,
          "source": "ftp"
        }
      ]
    }
  ],
  "routes": [
    {
      "id": "builtin:mt-ventoux",
      "name": "Mt Ventoux",
      "builtIn": true,
      "lengthKm": 20.3,
      "ascentM": 1484,
      "averageGradientPct": 7.3
    }
  ]
}
```

- `type` is the `category` (`other` when the file has none). `minutes` is the length with the default parameter values. `control` is `erg`, `sim` (free riding or gear-and-gradient), or `mixed`. `needsRidersNumbers` is true when the workout has a parameter with a `source`. `parameters` are what the rider confirms before the ride. The app pre-fills the ones with a `source` from the power profile, so tell the rider only the other values, for example "VO2max intervals with 6 repeats".
- Routes carry an `id` (for coach links), length, ascent, average gradient, and, if they have one, the `wind` as `{ from, speed }` (degrees, m/s). Pick a route for its character: a long steady climb, a rolling ride, or a short steep one.
- The app rewrites the file when it starts, when the rider presses Start, and after they add something from the inbox. A workout you just dropped in `inbox/` appears in it only after the rider adds it.
- Do not drop a copy of something that is already listed. An identical workout is filed away unseen.

## Coach links

A **coach link** says "ride this now": a link in the chat that opens the app with one workout or route already selected. The rider still presses Start. It needs no folder, so it also works for a coach in a chat window. How to build one, and the ids of the built-in workouts and routes, are in the separate skill `trainer-coach-links` (the app also writes it to `coach-links/SKILL.md` in this folder).

- To ride something that is already in the library, or a one-off workout the rider should not keep: a **link**.
- To give the rider something to keep: the **folder** (`inbox/`). A link to something you just dropped there works only after the rider has added it, and then by its new id (read it in `library.json`).
- The base address of links is `appUrl` in `profile.json`.

## Threshold power and the test series

The app has one built-in workout, "Threshold test series": a warm-up, one all-out effort (a `max` step with `cpEffort`), and a cool-down. The app runs the series itself. It stores each effort, tells the rider which length to ride next, and works out threshold power and W′. You do not need to compute them: read `cpSeries` and `ability` in `profile.json` (below).

How the app does it, so you can explain it to the rider:

- An effort is one of three **bands**: short (2 to 4 min), medium (5 to 9 min), long (10 to 20 min). The classic protocol is 3, 12, and 7 minutes, and the app suggests them in that order. After 3 and 12 there is a provisional estimate, and the 7 minute effort completes it.
- The newest effort of each band counts, as long as it is no more than 42 days older than the newest effort. Older ones are expired.
- The efforts should be maximal and ridden rested, ideally on different days. An effort counts only if it ran its full length with power readings for at least 90 % of it.
- The estimate fits work (average power × seconds) against time: the slope is the threshold power (critical power), the intercept is W′. The app refuses a set whose powers do not fall with duration (an effort in a shorter band was probably not maximal), or with a threshold power outside 40 to 600 W or W′ outside 2 to 50 kJ.
- Nothing is stored until the rider chooses "Set as my threshold power" on the result card. The rider can also add an effort from another app, or enter a threshold power by hand.
- **The two races** (Start, then Race) measure the threshold power from a short and a long all-out effort, after which it cannot be edited: every ride can raise it, it declines by 1 % per 30 days after 90 days without an effort near the limit, and after 180 days without a ride it is provisional until both races are ridden again. You cannot prescribe them in a file; ask the rider to ride them.

To prescribe a test, tell the rider to open **Workout → Threshold test series**, which is already filled with the next effort length. Do not write your own test series files.

Use the result to set power targets, for example intervals at 108 % of threshold power (the built-in "Intervals above threshold"), or to size an effort above threshold power: a constant effort of `t` seconds can use `threshold + W′ ÷ t` watts. Compute that yourself and write it as fixed `watts`.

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
    "endAltitudeM": 1210,
    "race": { "counted": false, "reason": "The difficulty was below 100 %." }
  },
  "ftpUsedW": 220,
  "setup": {
    "gearing": "virtual",
    "chainringTeeth": 34,
    "cogTeeth": 14,
    "riderMassKg": 78,
    "bikeMassKg": 9,
    "gearPreset": "default"
  },
  "zones": {
    "power": {
      "ftpW": 220,
      "upToW": [121, 165, 198, 231, 264, 330],
      "seconds": [310, 1020, 1530, 900, 300, 100, 30]
    },
    "heartRate": {
      "maxHeartRate": 183,
      "upToBpm": [119, 148, 163, 178],
      "seconds": [120, 1400, 1800, 800, 70]
    }
  },
  "files": { "fit": "…fit", "samplesCsv": "…csv" }
}
```

- `kind` is `"free"`, `"workout"`, or `"route"`. `workout` and `route` are only present for that kind. `workout.origin` is `"link"` when the workout came in a coach link and is not in the library.
- Times and distances are in seconds, metres, and km/h as named. Powers are in watts. Gradients in the CSV are percent.
- Every average `cadence` leaves out the seconds at 0 rpm; average power keeps its zeros. Summaries written before version 0.13 count them in cadence too.
- `zones` has the time in each zone, lowest first: 7 power zones and 5 heart rate zones. `upToW` and `upToBpm` are the upper boundaries of every zone but the last, as they were when the ride started (so `ftpW` can differ from `ftpUsedW`, the threshold power when the file was written). A part is absent without its threshold power or maximum heart rate, or without readings, and rides from before version 0.14 have no `zones`.
- `timerSeconds` is the time the timer ran. Pauses are not counted. `elapsedSeconds` is start to end.
- `power.normalized`, `intensityFactor`, and `tss` need at least 30 s of power. The last two need a threshold power in the power profile (`ftpUsedW`).
- **Distance and speed are virtual** when `setup.gearing` is `"virtual"`. The app turns the rider's real gear on the trainer into a 24-step virtual gear. Speed and distance follow the virtual gear, not the flywheel. **On a route** they come from the rider's power with a physics model (weight, drag, rolling resistance, gradient, and wind), whatever the gear. A route ride's summary has `route.wind` if the route has one. Power and cadence are real. With `"physical"` the rider shifted the bike's own gears: speed and distance are the trainer's, and `chainringTeeth`, `cogTeeth`, and `gearPreset` are absent.
- **Difficulty** below 100 % means the rider chose gentler gradients. Take it into account when comparing two rides on the same route. `skippedM` is the part of a route the rider skipped, which is not in the ride's distance, nor is its ascent in `ascentRiddenM`.
- **Route races.** The app keeps the rider's 10 fastest times of each route. `route.race` is `{ "counted": true, "timeSeconds": 2537.3, "rank": 3 }` for a ride from the start to the end at 100 % difficulty without a skip, and otherwise `{ "counted": false, "reason": "…" }`. `timeSeconds` is wall-clock time from Start to the finish, pauses included, so it can be longer than `timerSeconds`. `rank` was the place at the finish (11 or more is not kept). Times of different rides of a route compare only if both count. Rides from before version 0.17 have no `race`.
- **Scored races** (version 0.22). A ride started from **Race** also has `route.score`: `{ "parSeconds": 298.4, "percent": -2.1, "ranked": true, "place": 1 }`. `percent` is the time against par, the time the rider should need given their threshold power; negative is better. It compares across courses and across riders, which raw times do not. With `ranked: false`, `unofficial` says why (`entered` or `provisional` threshold power, or `far`: so far under par that the threshold power was too low), and `place` is where it would have been on the rider's own board. A race without a score has `{ "none": "…" }` with the reason.

For a **workout** ride, `workout.steps` has one entry per step ridden (repeat rounds are separate steps): `name`, `plannedSeconds`, `seconds` actually ridden, `control`, `targetWatts`, and `power`, `cadence`, and `heartRate` as `{ avg, max }`. Compare `targetWatts` with `power.avg` for how well the rider held it. A shorter `seconds` than `plannedSeconds` means the step was skipped or the ride stopped. `targetEndWatts` is set for a ramp step (`targetWatts` is its start). `workout.ftpTests` lists the test steps: `kind` (`ftp` for a max effort, `ramp`, or `cp`), `avgPower`, `maxPower`, and `estimatedFtp` (set only when the step ran its full length: 95 % of the average for `ftp`, 75 % of the best minute for `ramp`). A `ramp` also has `bestMinutePower`, and a `cp` effort has `storedCpEffortW` when it was stored in the series. A test result becomes the rider's threshold power only when the rider chose it on the result card, or, once it is measured, when the ride raised it: check `profile.json`.

`rides/<name>.csv` has the header `elapsed_s,time,power_w,cadence_rpm,heart_rate_bpm,speed_kmh,distance_m,gear,gradient_pct,target_w,altitude_m,lat,lon`. One row per second the timer ran. Empty cells are missing readings (no heart-rate strap, no route, no target). `gradient_pct` is the base gradient the app set (on a route: the route's gradient times the difficulty), before the trainer-side scaling for gearing. `gear` is the virtual gear, 1 to 24. With physical gears the `gear` column is absent.

Do not try to parse the `.fit` file. The summary and the CSV contain everything it does.

## profile.json

```json
{
  "format": "trainer-app-profile",
  "version": 2,
  "updatedAt": "2026-12-19T16:32:00.000Z",
  "appUrl": "https://sebastian504.github.io/trainer-app/",
  "ability": {
    "state": "measured",
    "thresholdWatts": 232,
    "wPrimeKj": 18.4,
    "source": "tested",
    "date": "2026-12-15"
  },
  "cpEfforts": [
    {
      "minutes": 3,
      "watts": 330,
      "at": "2026-12-10T16:30:00.000Z",
      "source": "ride",
      "band": "short",
      "counts": true
    }
  ],
  "cpSeries": { "estimate": { "cpWatts": 232, "wPrimeKj": 18.4, "complete": false } },
  "maxHeartRate": 183,
  "powerZones": {
    "upToPctThreshold": [55, 75, 90, 105, 120, 150],
    "upToW": [128, 174, 209, 244, 278, 348]
  },
  "heartRateZones": { "upToPctMax": [65, 81, 89, 97], "upToBpm": [119, 148, 163, 178] },
  "riderMassKg": 78,
  "bikeMassKg": 9,
  "gearing": "virtual",
  "chainringTeeth": 34,
  "cogTeeth": 14,
  "gearPreset": "default"
}
```

- `gearing` is `"virtual"` or `"physical"`. With `"physical"` the rider shifts the bike and the three gear fields are absent.
- `powerZones` and `heartRateZones` are the rider’s zone boundaries (upper limit of every zone but the last). `maxHeartRate` is entered by the rider and is missing until they do, and so is `upToBpm`; `upToW` needs a threshold power. Use these zones when you talk about intensity.
- `appUrl` is the address the rider's app is served from: the base of coach links.
- `ability` is missing until the rider has a value. `thresholdWatts` is the one number for training and racing (critical power; it is usually a few percent above an FTP). `state` is `entered` (not measured; `source` then says where it came from: `tested` in the app, `entered` by the rider, or `estimated`, a rough guess you should treat as approximate), `measured` (by the two races), or `provisional` (measured, but no ride for 180 days). `date` is when it was set or last raised.
- `cpEfforts` are the efforts of the threshold test series: `minutes`, average `watts`, when (`at`), `source` (`ride` or `entered`), the `band`, and whether it currently `counts` (the newest of its band, not expired). `cpSeries.estimate` is what the app would work out from them now, either `{ cpWatts, wPrimeKj, complete }` (`complete` is false with only a short and a long effort) or `{ problem }` with the reason there is none. The `ability` stays when efforts expire or are deleted, so it can be older than the efforts.
- An entered threshold power is often a rough estimate. If it is, or if `ability` is missing, prefer by-feel workouts or the ramp test over precise power prescriptions.

## Working well

- **Look at the history before you plan.** Read the recent `rides/*.json`, newest first. File names sort by date.
- **Keep prescriptions concrete.** One workout file per session, named for what it is. Use profile parameters (`"source": "ftp"`, the threshold power) so the targets are right without any input, and always set a `category`.
- **After a drop, say what you did.** Tell the user which file you put in `inbox/`, and that the app will offer it the next time they press Start. Do not claim it is in their library yet.
- **After a ride, report what happened.** Quote numbers from the summary: whether the targets were held, the heart rate drift, normalised power against average power. Do not invent numbers that are not in the files.
- **Be careful with load.** The app knows nothing about the rider's health or the rest of their training. If the history shows long gaps or a sudden jump in load, say so rather than prescribing blindly.
- **The rider can say no.** "Later" and ignoring an inbox item are normal.
