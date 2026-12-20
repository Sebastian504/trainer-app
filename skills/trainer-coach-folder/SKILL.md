---
name: trainer-coach-folder
description: Coach a cyclist who rides a smart trainer with the Trainer app. Use when the user wants workouts or routes added to their trainer app, wants to look at a finished ride, or asks about their FTP, critical power, or training history. Works through plain files in a shared folder (the "coach folder"), so no server or API is involved.
---

# Trainer app: the coach folder

The rider uses a web app (the Trainer app) with a smart trainer. They chose a folder on this computer and shared it with the app. You and the app exchange files through it:

- **You write** workouts and routes into `inbox/`. The app offers them to the rider, who adds them to the app's library.
- **The app writes** every finished ride, and the rider's power profile (FTP, critical power, W′, and test efforts), into the folder. You read them.

Nothing else is needed. Do not look for a server, a port, or an API. The folder is the whole interface. The one addition is the **coach link** (see "Coach links" below): a link in the chat that selects something for the rider to ride now. It needs no folder.

The folder is wherever `SKILL.md` (this file) lives, unless the user names another. Everything below is relative to it.

## Layout

```
SKILL.md              this file, written by the app
profile.json          the rider's facts: FTP, critical power, W′, CP test efforts, masses, gearing. Read-only for you.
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
  "category": "tempo",
  "parameters": [
    {
      "id": "ftp",
      "label": "Your FTP",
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
| `max`    | `seconds`, `gradient`, `ftpEstimate` (true or false), `cpEffort` (true or false), `name`, `note`                          | A maximum effort. With `ftpEstimate: true` the app reports 95 % of the average as an FTP estimate. `cpEffort` is for the app's critical power test only: do not use it in your own files.                              |
| `repeat` | `count`, `segments`                                                                                                       | Runs the inner list `count` times. Inner segments are `steady`, `ramp`, `free`, or `max`. Repeats do not nest.                                                                                                         |

**`note`** is up to 120 characters on any segment: shown under the step name and in the next-step preview. Use it for what the rider should do or feel ("50 to 60 rpm in a hard gear", "hard, about 8 out of 10"). It does not change control, and the app does not check cadence.

**Parameters** let the rider adjust the workout before the ride: `{ "id", "label", "unit", "default", "min", "max", "step", "source", "scale" }`. `id` is lower-case letters, digits, and `_`, starting with a letter. A segment's `seconds`, `watts`, or `count` can be a number or `{ "param": "<id>", "factor": <number> }`. The value is the parameter times the factor, rounded to a whole number. Use factors for powers as a share of FTP (`0.9`) and for minutes as seconds (`60`).

**Rules that make files get rejected:**

- Times are whole seconds, powers whole watts. `seconds` is 1 to 21 600, `watts` is 1 to 2000, `count` is 1 to 99, and the whole workout is at most 6 hours.
- `gradient` is from −5 to 15 (percent).
- Every declared parameter must be used, and every `param` must be declared.
- The workout must stay valid with each parameter at its `min` and at its `max`, so a wide range with a big count can break the 6 hour limit.
- JSON has no comments and no trailing commas.

**Use the profile parameters instead of fixed watts.** A parameter with `"source": "ftp"` (or `"cp"`, or `"wprime"`) is pre-filled with the rider's current number from their power profile, so the workout stays right when the rider gets fitter. `scale` multiplies the profile value (a ramp that starts at 40 % of FTP: `"source": "ftp", "scale": 0.4`). Keep `default` at **150** for an FTP or CP parameter: it is used when the rider has no value yet and is easy for nearly everyone. Do not put the rider's FTP in as a default. Express powers as factors of the parameter (`0.9` for 90 %). The `source` values are `ftp` (W), `cp` (W), `wprime` (kJ), and `cpNextEffort` (the length of the next CP test effort, for the app's own test).

**W′ is for sizing efforts above CP.** A constant effort of `t` seconds can use `CP + W′ ÷ t` watts (W′ in joules, that is kJ × 1000). A file cannot add two parameters, so compute that number yourself from `profile.json` and write it as fixed `watts`, and tell the rider the CP and W′ you used.

**Workouts for riders who do not know their FTP.** Free-riding workouts with a `note` per segment and no parameter with a `source` need no numbers and are listed under "No FTP needed". If `profile.json` has no `ftp`, offer one of those, or the built-in "Ramp test" (the least demanding test, about 15 to 20 minutes). An FTP with `source: "estimated"` is a rough guess, not a test.

**Choose the control mode deliberately.** `erg` is right for intervals. The rider cannot shift or change the gradient in an ERG step. If the trainer cannot hold a target power, the app falls back to `sim` on its own.

## Adding a route

Write a `.gpx` file into `inbox/`. Requirements:

- A track (`trk`), or a route (`rte`), with `lat`, `lon`, **and an elevation (`ele`) on every point**. Without elevation the file is rejected with `trkpt N: no elevation`.
- 500 m to 300 km long, and at most 10 MB.
- The file name (without `.gpx`) is the route's name unless the GPX has its own `<name>`.

The app resamples to 25 m, smooths the elevation, and limits gradients to −20 to +30 %. It rides the route by distance: the app sets the trainer's gradient from the profile, so a 8 % ramp feels like 8 % (scaled by the rider's difficulty setting, 10 to 100 %).

### How long a route takes

The app's route list shows an estimated ride time for every route when the rider has an FTP. Use it to judge whether a route fits the time the rider has. `library.json` does not carry the time yet, so compute a rough check yourself from `profile.json` and a route's length and ascent, and tell the rider it is a planning aid.

- **What it is.** The time for one steady power held on the whole route, as moving time. Pauses and skipped distance are not counted. The power is the rider's FTP times an effort: Easy 60 %, Steady 75 % (the default), Hard 90 %. The app solves `P = v · (m · g · (s · d + crr) + ½ · 1.2 · CdA · v²)` for the speed `v` on every 25 m of the route, with `m` the rider's plus the bike's mass, `s` the gradient, `d` the difficulty (10 to 100 %), and the rider's `crr` and `CdA`. Speed is limited to 45 km/h on descents and is never below 3 km/h. The gear does not change the result.
- **The facts it uses.** For each route the app keeps the length, ascent, descent, the average gradient (ascent divided by length), and the route's length at each gradient in bands of 0.5 %.
- **By hand, as a rough check.** With only length and ascent, take the average gradient `s = ascent ÷ length`, solve the equation above for `v` at the steady power, and divide the length by `v`. At 225 W and 85 kg of rider and bike, a flat road gives about 36 km/h, 3 % about 23 km/h, 5 % about 16 km/h, 7 % about 13 km/h, and 10 % about 9 km/h. This is rough: a route that climbs and then descends takes longer than its average gradient says, because the descent cannot make up the time.
- **Judge it.** A rider whose real sustainable power is below the FTP in `profile.json` will take longer. A Hard effort is hard to hold for more than an hour, and a long route at Hard will take longer than estimated.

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
      "description": "Warm-up, hard intervals at 120 % of FTP with easy rest at 50 %, cool-down.",
      "type": "vo2max",
      "builtIn": true,
      "minutes": 38,
      "control": "erg",
      "needsRidersNumbers": true,
      "parameters": [
        {
          "id": "ftp",
          "label": "Your FTP",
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
- Routes carry an `id` (for coach links), length, ascent, and average gradient. Pick a route for its character: a long steady climb, a rolling ride, or a short steep one.
- The app rewrites the file when it starts, when the rider presses Start, and after they add something from the inbox. A workout you just dropped in `inbox/` appears in it only after the rider adds it.
- Do not drop a copy of something that is already listed. An identical workout is filed away unseen.

## Coach links: "ride this now"

The folder keeps things. A **coach link** says "ride this now": you give the rider a link in the chat, they click it, and the app opens with one thing already selected. The rider still presses Start. A link never starts a ride, never changes the library, and never changes anything the rider has stored. It needs no folder and no account, so it also works for a coach in a chat window.

**When to use which.**

- A workout or route that is already in the library, to ride now: a **link**.
- A one-off workout the rider should ride now and not keep: a **link** with `custom`.
- A workout or route the rider should keep: the **folder** (`inbox/`). A link to something you just dropped there works only after the rider has added it, and then by its new id (read it in `library.json`).
- Anything long: the **folder**. Keep a link under 2000 characters, because chat programs shorten or break long ones.

**The format.** The base address is `appUrl` in `profile.json`. Without the folder, use `https://sebastian504.github.io/trainer-app/` unless the rider says they use another copy. After the base comes `#` and `key=value` pairs joined by `&`:

```
<appUrl>#workout=builtin:sweet-spot-blocks&p.ftp=250&p.blocks=4
<appUrl>#route=builtin:mt-ventoux
<appUrl>#custom=<the workout JSON, percent-encoded>
<appUrl>#customz=<the workout JSON, raw-deflated, base64url without padding>
```

| key       | value                                                                                                                           |
| --------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `workout` | A workout id: `builtin:…` (table below) or `user:<n>` (read `library.json`).                                                    |
| `route`   | A route id: `builtin:…` (table below) or `user:<n>` (read `library.json`).                                                      |
| `custom`  | A workout file, as in "Adding a workout", as JSON, percent-encoded (`encodeURIComponent`, `urllib.parse.quote(text, safe="")`). |
| `customz` | The same JSON, compressed with raw deflate (RFC 1951) and encoded as base64url without padding. Shorter, but needs code.        |
| `p.<id>`  | The value of the workout's parameter `<id>`, a number. Used with `workout`, `custom`, and `customz`.                            |

**Rules.**

- **A link holds one thing.** The first of `workout`, `route`, `custom`, and `customz` wins, and the rest are ignored. A `p.` value may come before or after it, and is ignored with a route. Do not put a workout and a route in one link: send two.
- A `p.<id>` value replaces the starting value of that parameter, **including one the app would fill from the rider's FTP**. Set `p.ftp` only when you know a better number than `profile.json` has. A value outside `min` and `max` is moved to the nearest limit, and one between two steps to the nearest step. An unknown id or a value that is not a number is ignored. A combination that makes the workout invalid, such as over 6 hours, selects nothing.
- The values are not stored. They are gone when the rider reloads or selects something else.
- A `custom` workout goes through the same checks as a file in `inbox/`. It is **not saved**: it is not in the library, and a reload loses it. The ride is recorded as usual, with `"origin": "link"` under `workout` in the ride summary, so you can tell it from a library workout.
- If a ride is on, the app ignores the link and says so. If the rider has the app open in another tab, the link goes to that tab, and the new tab says so and can be closed.
- A link that fails shows the rider a message and a block of text to paste back to you: the problem code (`link.unknown-workout`, `link.unknown-route`, `link.custom-invalid`, `link.custom-unreadable`, `link.custom-too-large`, `link.params-invalid`, `link.empty`), what the app found, and the parser's messages. The code is also written to the newest file in `logs/`.

**Making `custom`.** Write the workout JSON as for the folder, then percent-encode all of it:

```js
const link = `${appUrl}#custom=${encodeURIComponent(JSON.stringify(workout))}`;
```

**Making `customz`**, when you can run code (the result is about half as long):

```python
import base64, json, zlib

body = json.dumps(workout, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
raw = zlib.compressobj(9, zlib.DEFLATED, -15)  # -15: raw deflate, no zlib header
z = base64.urlsafe_b64encode(raw.compress(body) + raw.flush()).rstrip(b"=").decode()
link = f"{app_url}#customz={z}"
```

```js
import { deflateRawSync } from 'node:zlib';

const z = deflateRawSync(Buffer.from(JSON.stringify(workout)), { level: 9 }).toString('base64url');
const link = `${appUrl}#customz=${z}`;
```

**The built-in workouts and routes.** This is a snapshot of the app when this skill was written. Parameters are written `id (unit, min to max, default)`. A parameter with a `source`, such as `ftp`, is pre-filled from the rider's profile, so leave `p.ftp` out unless you know better. Items the rider added are in `library.json`, with their ids.

<!-- prettier-ignore-start -->
<!-- built-ins:start (written by scripts/build-docs.mjs) -->

| id | name | what it is | parameters: `id (unit, min to max, default)` |
| --- | --- | --- | --- |
| `builtin:ftp-test` | FTP test 20 min | 10 min warm-up, 3 short openers, 5 min easy, then a 20 min maximum effort. | `ftp (W, 40 to 600, 150)` |
| `builtin:ramp-test` | Ramp test | The lowest-effort FTP test, about 15 to 20 minutes. | `start (W, 30 to 400, 100)`, `rate (W per min, 5 to 60, 20)`, `minutes (min, 5 to 40, 25)` |
| `builtin:critical-power-test` | Critical power test | One all-out effort between a warm-up and a cool-down. | `ftp (W, 40 to 600, 150)`, `effort (min, 2 to 20, 3)` |
| `builtin:easy-spin` | Easy spin | Light spinning at 45 % of FTP to loosen the legs and recover. | `ftp (W, 40 to 600, 150)`, `minutes (min, 5 to 120, 30)` |
| `builtin:endurance-ride` | Endurance ride | A ramped warm-up, then one steady block at 65 % of FTP, then a cool-down. | `ftp (W, 40 to 600, 150)`, `minutes (min, 10 to 240, 60)` |
| `builtin:endurance-by-feel` | Endurance by feel | Free riding at a conversational effort, with no power numbers: no FTP needed. | `minutes (min, 10 to 240, 60)` |
| `builtin:tempo-ride` | Tempo ride | Warm-up, one block at 80 % of FTP, cool-down. | `ftp (W, 40 to 600, 150)`, `minutes (min, 10 to 120, 30)` |
| `builtin:sweet-spot-blocks` | Sweet spot blocks | Warm-up, blocks at 90 % of FTP with 5 min at 50 % after each, cool-down. | `ftp (W, 40 to 600, 150)`, `blocks (1 to 6, 3)`, `minutes (min, 5 to 30, 12)` |
| `builtin:threshold-blocks` | Threshold blocks | Warm-up, blocks at 98 % of FTP with 5 min of recovery after each, cool-down. | `ftp (W, 40 to 600, 150)`, `blocks (1 to 5, 2)`, `minutes (min, 5 to 40, 20)` |
| `builtin:over-unders` | Over-unders | Warm-up, then 2 min just under FTP (92 %) and 1 min just over (105 %), repeated, then cool-down. | `ftp (W, 40 to 600, 150)`, `repeats (2 to 20, 8)` |
| `builtin:vo2max-intervals` | VO2max intervals | Warm-up, hard intervals at 120 % of FTP with easy rest at 50 %, cool-down. | `ftp (W, 40 to 600, 150)`, `repeats (1 to 12, 5)`, `minutes (min, 1 to 8, 3)`, `rest (min, 1 to 10, 3)` |
| `builtin:30-30-intervals` | 30/30 intervals | Warm-up, then 30 s at 130 % of FTP and 30 s at 50 %, repeated, then cool-down. | `ftp (W, 40 to 600, 150)`, `repeats (4 to 40, 15)` |
| `builtin:cp-intervals` | CP intervals | Intervals at 108 % of your critical power, with easy rest at 50 %. | `cp (W, 40 to 600, 150)`, `repeats (1 to 10, 5)`, `minutes (min, 1 to 8, 4)` |
| `builtin:intervals-by-feel` | Intervals by feel | Hard and easy repeats with no power numbers, by effort: no FTP needed. | `repeats (1 to 12, 5)`, `minutes (min, 1 to 8, 3)` |
| `builtin:sprints` | Sprints | Warm-up, then 10 s all-out sprints with 4 min easy between, cool-down. | `ftp (W, 40 to 600, 150)`, `repeats (2 to 15, 8)` |
| `builtin:big-gear-strength` | Big-gear strength | Warm-up, then 5 min blocks in simulation at a 4 % gradient, in a hard gear at 50 to 60 rpm, with the target of 85 % of FTP shown. | `ftp (W, 40 to 600, 150)`, `repeats (2 to 8, 5)` |
| `builtin:climb-repeats` | Climb repeats | Warm-up, then climbs at a 6 % gradient with the target of 88 % of FTP shown, easy descent at 0 % between, cool-down. | `ftp (W, 40 to 600, 150)`, `repeats (2 to 8, 4)`, `minutes (min, 3 to 20, 8)` |

| id | name |
| --- | --- |
| `builtin:albispass-from-z-rich` | Albispass from Zürich |
| `builtin:col-des-borderes` | Col des Borderes |
| `builtin:cully-chatel-stdenis` | Cully-Chatel-StDenis |
| `builtin:gotthard-tremola` | Gotthard (Tremola) |
| `builtin:mt-ventoux` | Mt Ventoux |
| `builtin:nufenen-pass-north` | Nufenen Pass (North) |
| `builtin:sample-climb` | Sample climb (synthetic) |

<!-- built-ins:end -->
<!-- prettier-ignore-end -->

## Critical power and the CP test series

The app has one built-in workout, "Critical power test": a warm-up, one all-out effort (a `max` step with `cpEffort`), and a cool-down. The app runs the series itself. It stores each effort, tells the rider which length to ride next, and works out CP and W′. You do not need to compute them: read `cpSeries` and `criticalPower` in `profile.json` (below).

How the app does it, so you can explain it to the rider:

- An effort is one of three **bands**: short (2 to 4 min), medium (5 to 9 min), long (10 to 20 min). The classic protocol is 3, 12, and 7 minutes, and the app suggests them in that order. After 3 and 12 there is a provisional estimate, and the 7 minute effort completes it.
- The newest effort of each band counts, as long as it is no more than 42 days older than the newest effort. Older ones are expired.
- The efforts should be maximal and ridden rested, ideally on different days. An effort counts only if it ran its full length with power readings for at least 90 % of it.
- The estimate fits work (average power × seconds) against time: the slope is CP, the intercept is W′. The app refuses a set whose powers do not fall with duration (an effort in a shorter band was probably not maximal), or with CP outside 40 to 600 W or W′ outside 2 to 50 kJ.
- Nothing is stored as the rider's CP until they choose "Set as my critical power" on the result card. The rider can also add an effort from another app, or enter CP and W′ by hand.

To prescribe a CP test, tell the rider to open **Workout → Critical power test**, which is already filled with the next effort length. Do not write your own CP test files.

Use the result to set power targets, for example intervals at 108 % of CP (the built-in "CP intervals"), or to size an effort above CP: a constant effort of `t` seconds can use `CP + W′ ÷ t` watts. Compute that yourself and write it as fixed `watts`.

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

- `kind` is `"free"`, `"workout"`, or `"route"`. `workout` and `route` are only present for that kind. `workout.origin` is `"link"` when the workout came in a coach link and is not in the library.
- Times and distances are in seconds, metres, and km/h as named. Powers are in watts. Gradients in the CSV are percent.
- `timerSeconds` is the time the timer ran. Pauses are not counted. `elapsedSeconds` is start to end.
- `power.normalized`, `intensityFactor`, and `tss` need at least 30 s of power. The last two need an FTP in the power profile (`ftpUsedW`).
- **Distance and speed are virtual.** The app turns the rider's real gear on the trainer into a 24-step virtual gear. Speed and distance follow the virtual gear and the route, not the flywheel. Power and cadence are real.
- **Difficulty** below 100 % means the rider chose gentler gradients. Take it into account when comparing two rides on the same route. `skippedM` is the part of a route the rider skipped, which is not in the ride's distance.

For a **workout** ride, `workout.steps` has one entry per step ridden (repeat rounds are separate steps): `name`, `plannedSeconds`, `seconds` actually ridden, `control`, `targetWatts`, and `power`, `cadence`, and `heartRate` as `{ avg, max }`. Compare `targetWatts` with `power.avg` for how well the rider held it. A shorter `seconds` than `plannedSeconds` means the step was skipped or the ride stopped. `targetEndWatts` is set for a ramp step (`targetWatts` is its start). `workout.ftpTests` lists the test steps: `kind` (`ftp` for a max effort, `ramp`, or `cp`), `avgPower`, `maxPower`, and `estimatedFtp` (set only when the step ran its full length: 95 % of the average for `ftp`, 75 % of the best minute for `ramp`). A `ramp` also has `bestMinutePower`, and a `cp` effort has `storedCpEffortW` when it was stored in the series. A test result becomes the rider's FTP or CP only when the rider chose it on the result card: check `profile.json`.

`rides/<name>.csv` has the header `elapsed_s,time,power_w,cadence_rpm,heart_rate_bpm,speed_kmh,distance_m,gear,gradient_pct,target_w,altitude_m,lat,lon`. One row per second the timer ran. Empty cells are missing readings (no heart-rate strap, no route, no target). `gradient_pct` is the base gradient the app set (on a route: the route's gradient times the difficulty), before the trainer-side scaling for gearing. `gear` is the virtual gear, 1 to 24.

Do not try to parse the `.fit` file. The summary and the CSV contain everything it does.

## profile.json

```json
{
  "format": "trainer-app-profile",
  "version": 2,
  "updatedAt": "2026-12-19T16:32:00.000Z",
  "appUrl": "https://sebastian504.github.io/trainer-app/",
  "ftp": { "watts": 232, "source": "tested", "date": "2026-12-12", "testedAt": "2026-12-12" },
  "criticalPower": { "watts": 262, "source": "tested", "date": "2026-12-15" },
  "wPrimeKj": { "kj": 18.4, "source": "tested", "date": "2026-12-15" },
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
  "cpSeries": { "estimate": { "cpWatts": 262, "wPrimeKj": 18.4, "complete": false } },
  "riderMassKg": 78,
  "bikeMassKg": 9,
  "chainringTeeth": 34,
  "cogTeeth": 14,
  "gearPreset": "default"
}
```

- `appUrl` is the address the rider's app is served from: the base of coach links.
- `ftp`, `criticalPower`, and `wPrimeKj` are missing until the rider has a value. `source` says where it came from: `tested` (an FTP, ramp, or CP test in the app), `entered` (typed by the rider, for example from a test elsewhere), or `estimated` (a rough guess from a fitness level or from a ride: treat it as approximate, and say so). `date` is when it was set.
- `cpEfforts` are the efforts of the critical power series: `minutes`, average `watts`, when (`at`), `source` (`ride` or `entered`), the `band`, and whether it currently `counts` (the newest of its band, not expired). `cpSeries.estimate` is what the app would work out from them now, either `{ cpWatts, wPrimeKj, complete }` (`complete` is false with only a short and a long effort) or `{ problem }` with the reason there is none. A stored `criticalPower` stays when efforts expire or are deleted, so it can be older than the efforts.
- The rider's FTP is often a rough estimate. If it is, or if `ftp` is missing, prefer by-feel workouts or the ramp test over precise power prescriptions.

## Working well

- **Look at the history before you plan.** Read the recent `rides/*.json`, newest first. File names sort by date.
- **Keep prescriptions concrete.** One workout file per session, named for what it is. Use profile parameters (`"source": "ftp"`) so the targets are right without any input, and always set a `category`.
- **After a drop, say what you did.** Tell the user which file you put in `inbox/`, and that the app will offer it the next time they press Start. Do not claim it is in their library yet.
- **After a ride, report what happened.** Quote numbers from the summary: whether the targets were held, the heart rate drift, normalised power against average power. Do not invent numbers that are not in the files.
- **Be careful with load.** The app knows nothing about the rider's health or the rest of their training. If the history shows long gaps or a sudden jump in load, say so rather than prescribing blindly.
- **The rider can say no.** "Later" and ignoring an inbox item are normal.
