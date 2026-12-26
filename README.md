# Parborne

A browser app that turns a smart trainer with a single rear sprocket (a Van Rysel D100, D500 or RCR fitted with a Zwift Cog) into a **virtually geared bike**, or simulates the road while you shift your own bike's gears, using only open Bluetooth standards. No Zwift, no Zwift hardware, and no account needed.

You shift with the arrow keys or on-screen buttons. The app tells the trainer to simulate a road whose resistance matches the chosen virtual gear (24 gears), records the ride once per second, and exports a `.fit` file for Strava (compatible with Strava, with no account link). It can also run structured workouts, with the trainer holding a target power (ERG) or you in charge of gear and gradient.

> **Status: work in progress.** Everything below is implemented and unit-tested against mock devices. The Bluetooth link, ERG control and the lap export are written but untested on real hardware, and the `.fit` file is not yet checked against Strava. Add `?mock` to the URL to run without a trainer. See [Roadmap](#roadmap).

The [user guide](docs/user-guide.md) (also built into the app, linked from **☰ → Settings → About**) covers the first ride, the main features, and working with a coach or an AI agent. The [release history](RELEASE_HISTORY.md) lists what changed in each version.

## Requirements

- Chrome or Chromium (Web Bluetooth) on Linux (BlueZ 5.41+) or Android. No iOS, Safari or Firefox.
- Served over HTTPS or `localhost`.
- On Linux you may need `chrome://flags/#enable-experimental-web-platform-features`.
- Node.js and npm to run it from source.

## Getting started

```sh
npm install
npm run dev          # http://localhost:5173/ (add ?mock for a fake trainer and strap)
```

1. Click **Connect Trainer** (and optionally **Connect HR**). The browser asks you to pick the device. If a connection drops, the app reconnects by itself.
2. On the first run, choose how you shift (see [Virtual or physical gears](#virtual-or-physical-gears)), then enter your weight, and with virtual gears the chainring and cog you ride in. You can change them later in **☰ → Settings**.
3. Optionally pick a [workout](#structured-workouts). The default is a free ride.
4. Press **Start** (or Space) and choose what to ride. A route or workout has **Load ride**. When you are ready, press **Start** again (the app goes to full screen), ride, and press **Stop** to finish. A dialog then offers the `.fit` file and a picture of the ride.

The screen stays on while a ride is running.

## The ride view

- **Gear tile:** the current virtual gear (1 to 24, starting at 12) and its ratio. During an ERG step it shows the target power instead. With physical gears there is no gear tile.
- **ERG badge:** in the title bar while the trainer holds a target power.
- **Tiles:** power, 3 s power, cadence, heart rate, speed (virtual) and distance (virtual), each with average and maximum where useful, and the ride time. Behind most tiles is a rolling graph of the last 1, 3, 5 or 10 minutes (setting "Graph window"). Missing readings leave gaps; they are never drawn as zero.
- **Gradient:** the base gradient, from −5 % to +15 % in 0.5 % steps.
- **Buttons:** Easier and Harder shift gears (with physical gears they appear only in an ERG step, where they change the target power), Start / Pause / Resume, Skip (with a workout or route) and Stop.
- Readings older than 3 s count as missing.

### Controls

| Key          | Action                                                                                                                                        |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| → / ←        | Shift harder / easier                                                                                                                         |
| ↑ / ↓        | Gradient +0.5% / −0.5%                                                                                                                        |
| Space        | Start, pause or resume                                                                                                                        |
| Enter, Enter | Skip to the next workout step, or on a route to the next gradient change. The first press frames **Skip**, the second one, within 3 s, skips. |
| F            | Full screen on or off                                                                                                                         |
| D            | Show or hide the debug drawer                                                                                                                 |

Stop is a button only and asks for confirmation. The shift and gradient controls do nothing during an ERG step.

## Structured workouts

Press **Start** and choose **Structured workout…** (the other choices are **Free ride** and **Route…**). Pick the workout and, if it has parameters, confirm their values with **Load ride**. The app shows the workout as ready, and it begins when you press **Start**. The choice cannot be changed during a ride. A workout is a list of timed steps:

- **steady** with a power target: in **ERG** control the trainer holds the power (FTMS Set Target Power); in **sim** control the target is only shown and you shift to hit it
- **free**: no target, you shift; may set a gradient
- **ramp**: a target that moves in a straight line (`from`, then `to` or `perMinute`); in ERG the trainer follows it second by second
- **max**: a maximum effort in simulation; shows its running average, and can ask for a threshold power estimate
- **repeat**: a list of the above run a number of times

Built in: 17 workouts in eight types (test, recovery, endurance, tempo and sweet spot, threshold, VO2max, sprint, strength and climbing), including a **Threshold test 20 min**, a **Ramp test**, one **Threshold test series**, two by-feel workouts that need no numbers, and workouts ridden in simulation with gradient (big-gear strength, climb repeats). Every power is a share of your **power profile** (☰ → Power profile), so one file fits any rider. With no threshold power set, every workout starts with an easy 150 W example value and you can ride at once. If you do not know your threshold power, the profile dialog offers a rough estimate from a fitness level and your mass, and while none is set, a ride with 20 minutes of power offers 95 % of your best 20 minutes. The **Threshold test series** records each all-out effort, tells you the next length to ride (3, 12, then 7 min), and works out threshold power and W′ when it has a short and a long effort. Nothing is stored until you choose it on the result card.

**Parameters.** A workout can declare up to 8 parameters (warm-up power, your threshold power, the number of repeats, a duration in minutes…). When you select it, a dialog asks for them, pre-filled with the values you used last time, with a live preview of the target graph, number of steps and total time. Out-of-range values, values off the step, and combinations that make a workout invalid (for example more than 6 hours) are refused. The values are fixed for the ride and remembered per workout on this device.

**During a workout** the ride view shows the whole workout as a target graph with a "now" marker, the current step with a large countdown, a preview of the next step, "ERG" or "Free" to say who is in control, and the target power large beside your power. In the last 10 s of a step the countdown and next-step preview change colour and pulse (no sound). **Skip** (or `Enter` twice) ends the step at once; skipping the last step completes the workout. Pausing and auto-pausing stop the workout clock. When the workout is complete the trainer returns to simulation with your last gear and gradient, recording continues, and you can keep riding or stop.

**Soft start and adjusting ERG.** A trainer in ERG sets the resistance that gives the target power at your current cadence, so from a standstill it is very hard to get going. The app therefore holds the trainer at 40 W until you pedal at 35 rpm or more, then raises the power by 10 W per second up to the target ("target 150 W (easing in)"). It does the same after a pause, or if you stop pedalling for 2 seconds. In an ERG step, **Harder** and **Easier** (or → and ←) raise and lower the target by 5 W for that step only; the gear tile shows the change, and the next step starts as planned. Test steps (the 20 min effort, the ramp, and the series efforts) cannot be changed, so their results stay comparable.

**Test estimates.** A max step with `ftpEstimate` shows a result card when it ends: duration, average and maximum power, and an estimate of 95 % of the average. If the step did not run its full length the card says so instead. A ramp with `ftpEstimate` shows the best minute and 75 % of it. The card asks "Set as my threshold power" or "Keep my current value": nothing changes until you choose (a measured value is only raised, by the ride itself), and the profile is written to `profile.json` in the coach folder.

**If the trainer cannot do ERG** (it does not advertise target-power support, or rejects the command), you are told before the start, and ERG steps run as free steps with the target shown. A workout is never blocked.

### Your own workouts

The **Workout** picker has search, type chips with counts, duration chips, a "No numbers" chip, favorites (★), and a Recent list. Open **Workout**, then "Add your own workout", and paste JSON or choose a file. A malformed file is rejected with a message naming the problem and where it is (for example `segments[2].watts: must be a whole number from 1 to 2000 (got 0)`) and nothing changes. Imported workouts are stored on this device and can be deleted; built-ins cannot. A workout can be previewed before it is selected.

```json
{
  "name": "Short intervals",
  "parameters": [
    {
      "id": "ftp",
      "label": "Your threshold power",
      "unit": "W",
      "default": 200,
      "min": 80,
      "max": 500
    },
    { "id": "reps", "label": "Repetitions", "default": 6, "min": 1, "max": 12 }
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
          "name": "Hard",
          "seconds": 60,
          "watts": { "param": "ftp", "factor": 1.1 }
        },
        { "type": "free", "name": "Easy", "seconds": 60 }
      ]
    },
    { "type": "free", "name": "Cool-down", "seconds": 300, "gradient": 0 }
  ]
}
```

Times are whole seconds and power whole watts. Anywhere a whole number is expected you can write `{ "param": "id", "factor": 60 }` instead: the parameter value times the factor, rounded (60 turns minutes into seconds, 1.05 gives 105 % of a threshold power). Limits: segment 1 to 21 600 s, whole workout at most 6 h, watts 1 to 2000, repeat count 1 to 99, repeats do not nest, every declared parameter must be used. Each parameter alone is also checked at its `min` and `max`. The full format is in [docs/workout-format.md](docs/workout-format.md), which is also built into the app as a web page (linked from the add-workout box). The [PRD](specs/FR-10%20Structured%20workouts%20PRD.md#workout-format) has the requirements behind it.

## Routes

Press **Start** and choose **Route…** to ride a real road from a GPX file (or a route file exported from this app). The app resamples it to 25 m steps, smooths the elevation, and sets the trainer's gradient from the profile, scaled by the **difficulty** (10 to 100 %). Several routes are built in; add your own with **Add a route** at the bottom of the list, or let a coach drop GPX files into the coach folder.

**The route list.** Search by name, filter with the **Length**, **Climb**, and **Time** dropdowns and the **★ Star** pill (the dropdowns show how many routes each value would give), and sort by name, length, ascent, steepness (average gradient, steepest first), or time. Favorites are listed first, and the three routes you rode last are listed under **Recent**. Each row shows an elevation thumbnail, the length, the ascent, the average gradient (ascent divided by length), and the estimated time. Tap a row to see the profile, the map, the numbers behind the time, and **Load ride**, **Export**, and (for your own routes) **Delete**. The built-in routes are listed, filtered, and timed without loading their files; a route loads when you open or select it.

**Speed on a route.** On a route the speed comes from your power, not from the wheel: the app integrates `m · dv/dt = P / v − F(v)` with

```
F(v) = m · g · (s · d + crr) + ½ · 1.2 · CdA · (v + w) · |v + w|
```

where `v` is the speed over the road, `m` your mass plus the bike's, `s` the gradient, `d` the difficulty, `w` the headwind (negative from behind), and `crr` and `CdA` come from the settings. So the time depends on your power, the road, and the wind, and not on the gear or on how much resistance the trainer manages to give. Speed builds up and carries over a crest. It is never below 0 or above 70 km/h, stops when the trainer sends no power, and starts from 0 after a pause or a reload. Free rides and workouts keep the trainer's wheel speed times the gear factor.

**Wind.** A route can have one wind, the same on every ride of it, read from its GPX file. It is an extension on `<trk>` (or `<rte>`): the direction it comes from in degrees (0 to less than 360, clockwise from north) and the speed in metres per second (0 to 25):

```xml
<gpx xmlns="http://www.topografix.com/GPX/1/1" xmlns:ta="urn:trainer-app:gpx:1" …>
  <trk>
    <name>Coast road</name>
    <extensions><ta:wind from="270" speed="5.0"/></extensions>
    <trkseg>…</trkseg>
  </trk>
</gpx>
```

As the road turns, the wind is a headwind, a tailwind, or a side wind. The map shows it as an arrow with its speed, the route figures say "Headwind 12 km/h" or "Tailwind 8 km/h", and the route list and start dialog say "Wind 18 km/h from W". The wind cannot be edited in the app: for another wind, import a GPX file with that wind, which is a route of its own.

**The time estimate.** The time is for a steady power held on the whole route, so it needs a threshold power (☰ → Power profile). Choose the effort with **Change** on the line at the top: **Easy** is 60 % of your threshold power, **Steady** (the default) 75 %, **Hard** 90 %. The app solves `P = v · F(v)` above for every part of the route, with its headwind. The speed is limited to 70 km/h and is never below 3 km/h, and the estimate is the moving time: pauses and skipped distance are not counted. The expanded row shows the power, mass, and difficulty the time rests on. It is a planning aid, not a promise: a rider whose real sustainable power is below the threshold power shown will take longer. Without a threshold power no time is shown, and the Time filter and sort are off. A rough check by hand: on a calm climb of 7 % at 225 W with 85 kg, expect about 13 km/h, and a flat road about 36 km/h.

**The overview map.** On a screen of at least 700 × 500 px, the **List / Map** switch in the picker shows your routes on a world map, with a marker at the start of each one. Drag to pan, and zoom in five steps (world, continent, country, region, and local) with **+** and **−**, the wheel, a pinch, or a double-click; arrow keys and **+** / **−** work too. Markers that would overlap are merged and show the number of routes. A marker opens a card with the facts of the route, its line on the map, **Load ride**, and **Details**, which opens its row in the list. The map zooms in on the selected route, and goes back when you close the card. Search and filters apply to both views. The overview loads map pictures of the areas you look at, and needs **Map background**.

**The map.** Route maps (ride view, climb view, and preview) show dimmed [OpenTopoMap](https://opentopomap.org/about) tiles behind the line, north up. In the climb view the map follows you, about 5 km across, with most of it showing the road ahead, and **Whole route** / **Follow** switches between the two. The tile server sees your IP address and which area you look at; your rides, route files, and figures are not sent. Switch **Map background** off in **☰ → Settings** and no tile is requested. Offline, the line is drawn without the map (apart from tiles your browser still has).

**Route races.** Each route has a table of the 10 fastest times, and the fastest rides along as a **ghost** on the profile and the map, with the gap in seconds. A ride counts when it goes from the start to the end of the route at 100 % difficulty without a skip. The clock is a wall clock from **Start** to the finish line, so pauses and reloads count. A table belongs to the road and wind of a route (a fingerprint of its elevation, coordinates, step, and wind), not to its name. The times are kept on this device only, in IndexedDB, apart from the ride history; `?mock` rides have their own.

## Threshold power and races (beta)

**Threshold power** (critical power, CP, in the model `P(T) = CP + W′ / T`) is the rider's ability, and the one number for training and racing: it sets workout targets, power zones, route time estimates, and ride fields. It can be typed in, taken from a test, or **measured** (from two test efforts too) by two all-out races (**Start → Race**): a short one (Tokyo, or Zurich (short) for very strong riders) and a long one (Montreal). Each opens with a 3 minute warm-up that is not recorded, and paces the rider with prompts and, in the first half, a target power. A race counts only in one piece, at 100 % difficulty, without a skip.

Every recorded ride can raise it, from the best 3, 7, 12, and 20 minutes. A measured value cannot be edited. It declines by 1 % per 30 days after 90 days without an effort of at least 97 % of what it predicts, and after 180 days without a ride it is provisional until both races are ridden again. **☰ → Power profile** shows it with W′, the power curve they predict, and your best efforts. Everything is stored on the device. The [PRD](specs/FR-28%20Rider%20ability%20PRD.md) has the rules.

**Par and scores.** Once measured, **Race** lists seven built-in courses. **Par** is the time the speed model gives for the course at the one power `P(T) = (CP + W′ / T) · f(T)` for that time (`f` allows for fading beyond 20 minutes), and the score is `(time − par) / par`. Par rides along as a ghost, optionally with your best score converted to today’s par. Each course has a board of your own races, and the last ranked races give a **race form**, shown in the Race dialog. Entered and provisional abilities give unofficial scores. The [PRD](specs/FR-29%20Par,%20scores,%20and%20ghosts%20PRD.md) has the rules.

## Recording, export and history

- Samples are recorded once per second while the timer runs: power, cadence, heart rate, virtual speed and distance, gear (virtual gears only), gradient and, in a workout, the target power.
- **Pause** stops the timer. With **Auto-pause** on (default), the ride pauses after 5 s of zero power and zero cadence and resumes when you pedal.
- On **Stop** the ride is saved to history (the last 30 are kept on this device, shown in **☰ → History** as cards with a graph of your power, and can be deleted there) and a dialog opens with **Download .fit only** (named like `2026-12-19-1000-col-de-la-madone.fit`, with the route or workout name, or `ride` for a free ride, and the same base as the picture) and a 1080 × 698 px **ride card** with **Download PNG** and, where the browser can share files, **Share**. The route card shows the profile you rode, coloured by gradient, with distance and ascent on two milestones, and time, power, speed, and heart rate below. The workout card shows the segments (steps not reached are dimmed) with duration and TSS on the milestones, or after a test one with the result. The free ride card shows your power over time in the colours of your zones, with time and distance. Figures with no value are left out, and the card shows no threshold power or rider detail. Nothing downloads without a click. **☰ → History** opens the same dialog for past rides. The dialog has a **Strava** block: **Download .fit and open Strava** (downloads the file and opens Strava's upload page in a new tab) and **Copy description** (the figures of the ride as text to paste). Attach the picture on Strava by hand. The app makes no Strava request.
- **☰ → Backup data** downloads all the rider’s data as one file (rides, settings, profile, race times and boards, trainer profiles, and libraries) and imports such a file, for a move to another computer or address.
- The file has one lap for the whole ride, or, in a workout, **one lap per executed step** (each repeat iteration separately, a skipped step is a shorter lap, and any riding after the workout ended is a final lap). Fields without a reading are left out. The target power is not written to the file.
- If the page is reloaded or the tab closed mid-ride, the ride is saved every 10 s and the app offers to **resume** it (workout position included, parameters are not asked again; the time away counts as a pause), **export** it, or discard it.

## Virtual or physical gears

- **Virtual gears** (default): the bike stays in one gear, usually a fixed cog, and the app shifts 24 virtual gears with the arrow keys or the on-screen buttons. Pick this when the bike's own shifting is worn or missing.
- **Physical gears**: you shift your bike as on the road, and the app only simulates the road. It sends the road to the trainer unscaled (gear factor `k = 1`, the mass correction stays), and outside routes speed and distance are the trainer's own. There is no gear tile, no shift keys, no calibration ride, and no chainring, cog, or gear table settings. The gear is not recorded.

The first-run questions ask which one you want, and you can change it in **☰ → Settings** (not during a ride). Cadence, power, ERG, workouts, and routes work the same in both.

## Settings

**☰ → Settings** opens the settings, saved in localStorage:

| Setting                    | Meaning                                                          |
| -------------------------- | ---------------------------------------------------------------- |
| Gears                      | Virtual gears (default) or physical gears. Locked during a ride. |
| Chainring, cog             | The real bike, with virtual gears. Defaults 34 × 14.             |
| Rider, bike mass, CdA, Crr | The virtual road: defaults 75 kg, 10 kg, 0.32 m², 0.004.         |
| Trainer mass               | Kept per trainer: see [Trainer profiles](#trainer-profiles).     |
| Graph window               | 1, 3, 5 or 10 minutes for the tile graphs.                       |
| Auto-pause                 | On by default.                                                   |
| Ghost                      | Race the fastest time of a route. On by default.                 |

## Trainer profiles

The app keeps a profile for each trainer, on the device, under the trainer's Bluetooth name (two trainers with the same name share one). It shows the maker, model, and firmware where the trainer offers them, and holds two values:

- **Trainer mass:** the rider mass the trainer assumes when it turns gradient into resistance. Default 75 kg; after the update to 0.18, your old setting goes to the first trainer you connect.
- **Highest gradient:** the steepest gradient the trainer really delivers. Without a test, the range the trainer reports is used.

**☰ → Settings → Trainer test** offers one test for each, run on their own and not recorded as rides. For the mass, you keep an easy gear at about 18 km/h for four minutes while the app raises the gradient from 1 to 4 % and lowers it again; the mass follows from how the force grows with the gradient. A result is refused, with the reason, if the speed or the readings are too unsteady. The gradient test raises the gradient in steps of 2 % until the resistance stops rising. Nothing changes until you press **Save**. A profile can also be edited or deleted in **☰ → Settings**. The design is in `specs/FR-26 Trainer profiles PRD.md`.

## Coach folder

**☰ → Coach folder…** shares a folder on your computer with a coach or an AI agent that runs on the same machine. There is no server or account: the app and the agent read and write files in that folder, and nothing leaves the computer. It needs a Chromium browser (Chrome, Edge, or Chromium) on a computer. Firefox, Safari, and phones cannot share a folder.

- **Choose an empty folder of your own**, such as `~/trainer`. The browser refuses your home folder itself, Downloads, and system folders. The app creates `inbox/` and `rides/`, writes `SKILL.md` (the instructions for the agent, also in `skills/parborne-coach-folder/`), and writes the rides it still has from before.
- **In:** the agent drops workout files (see `docs/workout-format.md`) or GPX routes into `inbox/`. The app looks there when the app starts and when you press **Start**, then asks "2 new items in the coach folder" with **Add to my library** or **Later**. Added files move to `inbox/done/`. A file that is not valid moves to `inbox/rejected/` with a `.error.txt` that says why.
- **Out:** when you press **Stop**, the ride is written to `rides/` as `.fit` (for Strava), `.csv` (one row per second), and `.json` (summary: power, normalised power, heart rate, per-step results of a workout, route and difficulty). `profile.json` holds your threshold power and its state, W′, the test efforts, masses, and gearing. `library.json` lists every workout with its type.
- **After a restart** the browser may ask once more for permission. Press **Start** or open the Coach folder dialog and choose **Allow access**.

## Coach links

A coach that is in a chat window, with no access to the folder, can still say "ride this now": it gives you a link, and clicking it opens the app with one thing selected. You press **Start** as usual. A link never starts a ride, and never changes your library, saved values, or profile. Nothing is sent to a server: the content is after the `#` in the address.

```
<app address>#workout=builtin:sweet-spot-blocks&p.ftp=250&p.blocks=4
<app address>#route=builtin:mt-ventoux
<app address>#custom=<a workout file, percent-encoded>
<app address>#customz=<the same, deflated, as base64url>
```

- `workout` and `route` take an id from the library (`builtin:…` or `user:<n>`; `library.json` in the coach folder lists them). `p.<id>` sets a parameter of the workout for this ride only, and replaces the value from your power profile. Values outside the limits are moved to the nearest limit.
- `custom` and `customz` carry a one-off workout inside the link. It is not saved, so it is gone after a reload. The ride is recorded with `"origin": "link"`.
- A link waits while a dialog is open, and is ignored with a message while a ride is on. If the app is open in another tab, the link goes to that tab, because a trainer accepts only one Bluetooth connection.
- A link that does not work shows a message in plain words and a block of text with **Copy**, for you to paste to the coach.

The format, the ids of the built-in workouts and routes, and when to use a link and when the folder, are in their own skill, `skills/parborne-coach-links/SKILL.md`, which a coach in a chat window can use without the folder (the tables of built-ins there are generated by `npm run docs`). The app also writes it to `coach-links/SKILL.md` in the coach folder. The design is in `specs/FR-16 Coach links PRD.md`.

## Handlebar shifter (optional)

Two buttons on an Arduino-type board can shift gears, and they keep working while another window (a video, say) has focus. Press **Connect Shifter** (shown in Chrome or Chromium, which have Web Serial) and pick the board. After unplugging it, press **Connect Shifter** again; the app does not reconnect the shifter by itself.

- Flash `hardware/shifter/shifter.ino` onto any Arduino. Wire one button between pin 2 and GND (harder) and one between pin 3 and GND (easier); no resistors are needed. STL files for a printable case and button are in `hardware/shifter/case/`. The board sends `+` or `-` over USB serial at 115200 baud, one character per press.
- On Linux your user needs access to the serial port, usually by being in the `dialout` or `uucp` group.
- Tried on an Arduino Nano clone with a jumper wire for a button; not yet with real buttons on a ride. The Shifter button is hidden with physical gears. With `?mock` the Shifter button connects a fake one.

## Debug drawer, calibration and mock mode

Open the debug drawer with **☰ → Settings → Show debug drawer** (or press `D`): real speed, gear factor, the raw readings, the last command, the last commands and reconnect attempts. The drawer also lists the result of every test since the app was opened (trainer tests, calibration ride with its table, and 20 min, ramp, and series efforts). **Copy** puts the contents of the drawer on the clipboard. The **Calibration ride** (**☰ → Settings → Calibration ride**, also in the drawer) steps through all 24 gears at a steady cadence (about 25 s each, after a 30 s lead-in, at a gradient you choose) and tabulates the power, so you can check that each gear changes power by 5 to 20 % and check the trainer mass. Shifting is locked while it runs. It is only available with virtual gears.

With `?mock` in the URL the app uses a fake trainer and heart-rate strap, no Bluetooth needed. Click **Connect Trainer** (and **Connect HR**) as usual. The mock's power follows the gear, gradient and cadence, with a 20 s sawtooth on power and cadence so the graphs move; in ERG steps it holds the target power exactly. In mock mode, **Skip** does not cut a step or climb short: it records the data the rest of the step (or the way to the next gradient change) would have produced, so a long ride takes a few clicks. Use `?mock&nofill` to have Skip behave as with a real trainer (on a route, the skipped stretch turns grey). The debug drawer then sets the cadence, the variability of cadence and power (the height of the sawtooth), and a fixed power in place of the one from the resistance, and has a "Drop trainer" button for testing reconnects. The trainer test ignores the variability and the fixed power.

On the first run, a dialog asks whether you use virtual or physical gears, then your weights (and with virtual gears the chainring and cog). Add `?onboarding` to the URL to see it again without a fresh browser profile.

## Development

| Script            | Purpose                                                                |
| ----------------- | ---------------------------------------------------------------------- |
| `npm run dev`     | Vite dev server                                                        |
| `npm run docs`    | Build `docs/*.md` into `public/*.html` (also run by `dev` and `build`) |
| `npm run build`   | Build the docs, typecheck and build static files to `dist/`            |
| `npm run preview` | Serve the production build                                             |
| `npm test`        | Unit tests (Vitest)                                                    |
| `npm run lint`    | ESLint                                                                 |
| `npm run format`  | Prettier                                                               |

### Deployment

Every push to `main` is linted, tested, built and published to GitHub Pages by `.github/workflows/pages.yml`, at `https://app.parborne.com/`. Open that in Chrome and use "Install app" / "Add to Home screen" to put it on a phone or tablet. The sub-path comes from `base` in `vite.config.ts`; change it if the site moves. Any static host with HTTPS works.

The app is a static page that works without a server. An optional account (**☰ → Account**) uses [Supabase](supabase/README.md), see the [privacy notice](docs/privacy.md). Without one there are no network calls apart from the map tiles behind a route and in the route overview (from OpenTopoMap, which can be turned off), set up as a PWA (the offline check is still on the roadmap). The only runtime dependencies are Preact and the Barlow font; the Garmin FIT SDK is used by the tests only.

### How it works

The real bike has one fixed ratio (chainring ÷ cog). The app picks a virtual ratio from a gear table and scales the simulation it sends to the trainer, so that at the same cadence the pedals feel like that gear on a real road:

- gear factor `k = virtual ratio ÷ real ratio`
- virtual speed `= k × real speed` (shown, recorded and used for distance, except on a route, where it comes from your power)
- the whole resistance (gradient, rolling, air, and wind) is worked out by the app and sent as a gradient with FTMS _Set Indoor Bike Simulation Parameters_ (0x11), because trainers differ in which of the other fields they apply

With physical gears `k = 1`. Recorded power is always what the trainer measures. The maths and defaults are in the [MVP PRD](specs/FR-01%20MVP%20PRD.md) and the [wind and route speed PRD](specs/FR-24%20Wind%20and%20route%20speed%20PRD.md).

Commands go through one queue: at most 4 per second, and a pending one is replaced by a newer one. In simulation the gradient depends on the speed, so it is worked out and sent once a second (and after every reconnect); in ERG the target is resent every 5 s as a keep-alive. In an ERG step the command is FTMS _Set Target Power_ (0x05), limited to the trainer's Supported Power Range; entering a simulation step sends the simulation parameters again, which takes the trainer out of target-power mode.

A workout is a pure description: `workout.ts` parses and validates it, resolves the parameters into plain numbers, expands repeats into a flat list of steps, and computes the position in the workout from the timer seconds and the recorded skips. Because the position depends only on those, the same function rebuilds it after a reload and gives the laps for the `.fit` file. The controller follows the recorder's timer, so pauses stop the workout.

### Project layout

```
src/
  gearing.ts        pure gearing model: gear table, k, simulation params, FTMS encoding
  state.ts          latest readings, virtual speed and distance, averages
  workout.ts        workout format: parsing, validation, parameters, steps, position, laps
  workoutLibrary.ts built-in and imported workouts, derived facts, favorites, recents, last-used values
  libraryView.ts    filtering, sorting, and recents of the workout picker
  physics.ts        the forces on the rider, and the speed model of route rides
  route.ts          GPX and route files: parsing, wind, 25 m resampling, gradient and headwind lookups
  mapTiles.ts       the map behind a route: projection, view, tile selection, and the tile source
  overviewMap.ts    the route overview map: zoom steps, camera, and grouping of the markers
  routeFacts.ts     route facts, gradient summary, thumbnail points, and the ride time model
  routeView.ts      filtering, sorting, and recents of the route picker
  routeLibrary.ts   built-in and imported routes, favorites, last-ridden, effort
  race.ts           route races: course, race clock, which rides count, ranking, and the ghost
  raceStore.ts      the times of each course, in IndexedDB
  ability.ts        threshold power and W′: measuring, raising, and decline
  abilityRace.ts    the calibration races: courses, counting, and coaching
  par.ts            par, equivalent power, and the ghosts’ timelines; no browser APIs
  score.ts          scores, the board of your races, and race form; no browser APIs
  boardStore.ts     the boards, in IndexedDB
  courses.ts        the race courses
  powerProfile.ts   the stored ability, the test efforts, and parameter pre-filling
  recorder.ts       1 Hz sampling, pause and auto-pause, saving, recovery
  controller.ts     glue: shifting, throttled trainer commands, reconnect, recording, workout engine
  fit.ts            builds the .fit activity file
  fitEncoder.ts     writes the FIT binary format
  rideImage.ts      draws the card of a ride as an SVG string (rideImageRaster.ts turns it into a PNG)
  history.ts        rolling per-second history behind the tile graphs
  graph.ts          scales and SVG paths for those graphs
  calibration.ts    calibration ride
  storage.ts        IndexedDB (and in-memory) ride storage
  settings.ts       settings saved in localStorage
  download.ts       file download; wakelock.ts keeps the screen on
  types.ts          shared types
  ble/              FTMS and heart-rate parsers and links, device interfaces, mock devices
  ui/               Preact ride view, workout card, graphs and dialogs
docs/               user documentation (markdown, built to HTML by scripts/build-docs.mjs)
tests/              Vitest unit tests
specs/              Product requirements
```

## Roadmap

Done: gearing model, Bluetooth FTMS and heart-rate links (unit-tested against fake devices only), mock devices, state, recorder with recovery, `.fit` export and history list, controller, ride view, settings, calibration ride, history graphs, structured workouts with ERG.

Next:

- Upload an exported ride to strava.com/upload and check moving time, power, distance and the workout laps
- Run the acceptance list of the [structured workouts PRD](specs/FR-10%20Structured%20workouts%20PRD.md) on the real trainer: ERG accuracy at 70, 90 and 100 rpm, mode changes between ERG and simulation, the trainer's supported power range
- PWA offline check and a hardware calibration ride (trainer's assumed mass)

Out of scope so far: Zwift Click/Play controllers, Strava API upload, ANT+, iOS, an in-app workout editor, `.zwo` import, ramp segments, audio cues, FIT workout messages.

## Documentation

- [MVP PRD](specs/FR-01%20MVP%20PRD.md): requirements, gearing model, FIT output, acceptance criteria
- [Ride history graphs PRD](specs/FR-09%20Ride%20history%20graphs%20PRD.md): the rolling graphs behind the tiles
- [Structured workouts PRD](specs/FR-10%20Structured%20workouts%20PRD.md): workout format, ERG, parameters, laps
- [Route races PRD](specs/FR-25%20Route%20races%20PRD.md): the times of a route, and the ghost

## Licence

Copyright © 2026 Sebastian Bossung

Parborne is free software: you can redistribute it and modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. It is distributed in the hope that it will be useful, but without any warranty; without even the implied warranty of merchantability or fitness for a particular purpose. See [LICENSE](LICENSE) for the full text.

Parts that keep their own licences:

- Preact, Workbox, and the Barlow Semi Condensed font: see the [third-party notices](public/third-party-notices.txt).
- The routes in `routes/` contain data © OpenStreetMap contributors, available under the [Open Database License](https://www.openstreetmap.org/copyright).

Versions published before the change to the GPL remain available under the MIT License.
