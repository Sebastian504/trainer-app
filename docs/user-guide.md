# Parborne: user guide

Parborne turns a smart trainer into a bike you can ride at home, in your browser. It needs no account and no extra hardware, and it sends nothing about your rides to a server (the maps are loaded from OpenTopoMap, and you can turn them off). It can simulate 24 virtual gears on a trainer with one sprocket, or leave the shifting to your own bike and only simulate the road. It runs structured workouts, rides real roads from GPX files, and records a `.fit` file for Strava.

It is also in the app, under **Help** in the **☰** menu. This guide covers the first ride, the main features, and how a coach or an AI agent can work with the app. The README and the PRDs in the project hold the details.

> **For your coach or AI assistant:** give it one of these two instruction files. Each page has a link to the plain file to download.
>
> - [**Coach folder skill**](../skills/parborne-coach-folder/SKILL.md): for an agent on your computer that reads your rides and writes workouts into a shared folder. ([plain file](skill-coach-folder.md))
> - [**Coach links skill**](../skills/parborne-coach-links/SKILL.md): for a coach in a chat window that sends you a link to ride a workout or route now. ([plain file](skill-coach-links.md))

## Quick start

**What you need**

- A smart trainer that speaks Bluetooth FTMS (made for a Van Rysel D100, D500, or RCR with a Zwift Cog, but others work).
- Chrome or Chromium on Linux or Android. Web Bluetooth does not exist on iOS, Safari, or Firefox.
- Optional: a Bluetooth heart-rate strap.
- Optional: [two handlebar buttons](#handlebar-shifter-optional) to shift with.

**Your first ride**

1. Open the app. To try it first without a trainer, add `?mock` to the address: a fake trainer and strap stand in.
2. **First-run questions.** Choose how you shift: **virtual gears** (the app shifts for you, with the arrow keys or on-screen buttons) or **physical gears** (you shift your bike, and the app only simulates the road). Then enter your weight and, with virtual gears, the chainring and cog you ride in. You can change all of it later in **☰ → Settings**.
3. Press **Connect Trainer**, and optionally **Connect HR**, and pick the device in the browser's dialog. If a connection drops, the app reconnects by itself.
4. Press **Start** (or Space) and choose **Free ride**, a **Structured workout**, or a **Route**. A workout or route has **Load ride**. The app shows your choice with a big **Start ▶** button, so you can switch on the fan and clip in. Nothing is recorded until you press it (or Space). Starting a ride also switches to full screen; press F or Esc to leave it.
5. Ride. Shift with → and ←, change the gradient with ↑ and ↓ (virtual gears), pause with Space.
6. Press **Stop** and confirm. A dialog offers **Download .fit only** and a picture of the ride with **Download PNG** (and **Share** on phones).
7. Press **Download .fit and open Strava**, choose the file on Strava's upload page, and paste the description from **Copy description**. See [Putting a ride on Strava](#putting-a-ride-on-strava).

The screen stays on while a ride is running. If the page closes mid-ride, the app offers to resume, export, or discard the ride when you open it again.

**Installing it.** In Chrome, use **Install app** (or **Add to Home screen** on Android) for a full-screen app that also works offline. The app checks for a new version by itself and tells you in a snack bar ("Version 0.10.60 is available"). It installs with one reload when no ride is on. Your version is in **☰ → About**.

## The ride view

| Part     | What it shows                                                                                                                                                                                       |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fields   | The values you chose: by default power, 3 s power, cadence, heart rate, speed, distance, time, and more where there is room.                                                                        |
| Zones    | A label such as **Z4** and a row of boxes across the top of power and heart rate fields, one per zone, filled up to the current one, once the app knows your threshold power or maximum heart rate. |
| Graphs   | Behind the power, cadence, heart rate, and speed fields, the last 1, 3, 5, or 10 minutes. A missing reading is a gap, never 0.                                                                      |
| Gear     | The virtual gear (1 to 24) and its ratio. In an ERG step it shows the target power instead. Not shown with physical gears.                                                                          |
| Gradient | The base gradient, from −5 % to +15 %.                                                                                                                                                              |
| Buttons  | Easier, Harder, Start / Pause / Resume, Skip (in a workout or on a route), and Stop.                                                                                                                |

| Key          | Action                                                                                                                                        |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| → / ←        | Harder / easier gear (in an ERG step: target power ±5 W)                                                                                      |
| ↑ / ↓        | Gradient +0.5 % / −0.5 %                                                                                                                      |
| Space        | Start, pause, or resume                                                                                                                       |
| Enter, Enter | Skip to the next workout step, or on a route to the next gradient change. The first press frames **Skip**, the second one, within 3 s, skips. |
| F            | Full screen on or off                                                                                                                         |
| D            | Show or hide the debug drawer                                                                                                                 |

### Choosing your fields

**☰ → Settings → Ride fields** lists every field. Switch them on and off and move them up and down; the top one is shown large. The screen shows as many as fit, from the top of the list, and the list marks where the room ends. **Field size** (small, medium, or large) sets how big the numbers are. With **Hide fields without data** on, a field appears once there is something to show, such as heart rate once your strap sends it.

| Field                                        | What it is                                                                                                                       |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Power, W/kg                                  | Now, over 3, 15, or 60 s, or the ride average. W/kg uses your own weight, without the bike.                                      |
| Normalized power, % of threshold, step power | Step power is the average of the current workout step.                                                                           |
| Cadence, heart rate, speed                   | Now or averaged. Cadence averages leave out the time you are not pedaling.                                                       |
| VAM, climbed                                 | On routes only, from the route’s elevation. VAM is metres climbed per hour.                                                      |
| Work, energy                                 | Work in kJ. Energy in kcal assumes that 24 % of what you burn reaches the pedals, so it is approximate.                          |
| W′ left, above threshold                     | How much you have left above your threshold power, and how much you have used. They need a threshold power in the power profile. |

**W′ left** also says whether it will last to the end of a route or workout. **Amber** means you finish with less than 20 % to spare, and **red** means you run out before the end, with a line saying where. On a route it assumes that you keep the power and speed of the last minute. It is a rough guide, only as good as your threshold power and W′. A free ride has no end, so it shows the time until W′ is empty, without a color.

### Zones

There are seven **power zones**, from your threshold power in the power profile, and five **heart rate zones**, from your maximum heart rate, which you enter in **☰ → Settings → Zones**. The same dialog shows both tables and lets you change the boundaries. Without a threshold power or a maximum heart rate, there are simply no zones of that kind.

- During the ride, power and heart rate fields carry their zone (except the whole-ride averages and normalized power), and so does the target power of a workout step. The zone of the power now comes from the 3 s average, so it does not flicker.
- After the ride, the ride dialog shows the time in each zone. A ride keeps the zones it started with, so a new threshold power does not change old rides.
- If a ride held a higher heart rate than your stored maximum for 5 s, the ride dialog offers to use it.
- The default boundaries are Strava’s. The zones agree with Strava only if the FTP and maximum heart rate set there are your threshold power and maximum heart rate here; Strava may estimate FTP by itself.

With **auto-pause** on (the default), the ride pauses after 5 s of no power and no cadence, and resumes when you pedal.

## Main features

### Virtual and physical gears

With **virtual gears** the bike stays in one gear and the app shifts 24 gears by changing the resistance the trainer applies. With **physical gears** you shift your own bike, and the app sends the road unscaled. You choose at the first run and can change it in the settings, but not during a ride. Everything else works the same in both.

### Handlebar shifter (optional)

With virtual gears, you can shift with two buttons on the handlebars instead of the keyboard. They keep working while another window (a video, say) has focus. You build it yourself from an Arduino-type board and two momentary buttons, and it connects to the computer with a USB cable. It needs Chrome or Chromium on a computer.

1. **Wire the buttons.** One between pin 2 and GND (harder), and one between pin 3 and GND (easier). No resistors are needed. Sealed buttons cope better with sweat. STL files for a printable case and button are in `hardware/shifter/case/`.
2. **Put the program on the board.** Upload `hardware/shifter/shifter.ino` from the app's source code with the Arduino IDE or `arduino-cli`. For a Nano clone, you may have to choose the old bootloader if the upload fails with `not in sync`.
3. **Connect it.** Close any serial monitor, press **Connect Shifter** in the app, and pick the board. On Linux, your user must be in the `dialout` or `uucp` group.

If you unplug the board, press **Connect Shifter** again after plugging it back in. The app does not reconnect it by itself.

In an ERG step, the buttons raise and lower the target power, as the arrow keys do. The shifter is never needed for a ride: the keyboard and the on-screen buttons keep working. With physical gears, there is no **Shifter** button.

### Connecting by itself at the next start

The app remembers the trainer and heart-rate strap you connect, and connects them again when you open it, as far as the browser lets it. Where it cannot, or a device is switched off, nothing happens, and you connect with the button as usual. Press a connected device's button to disconnect it, and the app no longer connects it by itself. The shifter is always connected with its button.

Chrome does not do this out of the box. Open `chrome://flags/#enable-web-bluetooth-new-permissions-backend` (in Chromium, the same address), set it to **Enabled**, restart the browser, and connect each device once. The setting is per browser and computer, and it is experimental, so it may change with a browser update.

### Your trainer

The app remembers each trainer by its Bluetooth name, and uses its values as soon as it connects. The first time, it offers a test. Find it later under **☰ → Settings → Trainer test**, with the trainer connected and no ride running. There are two, and you run each on its own:

1. **Trainer mass.** Shift your bike to an easy gear and keep the wheel at about 18 km/h. For about four minutes the gradient rises from 1 to 4 % and falls again. The trainer mass is the rider weight the trainer assumes, which the app corrects for. It is not your weight.
2. **Highest gradient.** Shift to your easiest gear and pedal slowly. The gradient rises in steps of 2 % until the resistance stops rising. The steps get hard; the large **Stop** button ends them, and the result is then “at least” the last step.
   After either test, press **Save** to keep the result, or **Discard** to change nothing.

A test is not saved as a ride. It changes how a ride feels, not your time on a route. **☰ → Settings** shows the profile of the connected trainer, where you can type in another mass or delete the profile.

### Structured workouts

A workout is a list of timed steps: **steady** at a power target, **free** (you shift), **ramp**, **max** effort, and **repeat**. A steady step runs in **ERG** (the trainer holds the power) or in **simulation** (you shift to reach the target shown).

- 17 workouts are built in, in eight types: tests, recovery, endurance, tempo and sweet spot, threshold, VO2max, sprint, strength and climbing.
- Powers are shares of your **power profile** (**☰ → Power profile**), so one workout fits any rider. With no threshold power set, an easy example value is used and you can ride at once.
- During a workout the view shows the whole plan with a "now" marker, a countdown, and the next step. **Skip** ends a step at once.
- ERG eases in from a standstill, so you can get going from rest. The shift buttons become **−5 W** and **+5 W**, and change the target for the step. Test steps cannot be changed, so results stay comparable.
- **Tests:** the 20 minute threshold test, the ramp test, and the threshold test series end with a result card. After the 20 minute and ramp tests nothing is set until you press **Set as my threshold power**. An effort of the series fills one of the two efforts that measure your threshold power (see [Races](#races-and-your-threshold-power-beta)). A measured threshold power (see [Races](#races-and-your-threshold-power-beta)) is only raised by a test, like by any other ride.
- You can add your own workouts: **Workout → Add your own workout**, then paste the text or choose a file. The format is in the [workout format](workout-format.html) page.

### Routes

Choose **Route…** to ride a real road from a GPX file. The app sets the gradient from the road's profile, scaled by the **difficulty** (10 to 100 %, so a steep climb can be made gentler).

- The route list has search, filters for length, climb, and time, sorting, favorites, and your recent routes. Each row shows a profile, the length, the ascent, and the average gradient.
- **Map** (on a screen of at least 700 × 500 px) shows the same routes on a world map, at their starts. Drag to move, and zoom with **+** and **−**, the wheel, a pinch, or a double-click. A number stands for several routes close together. Pick a marker to zoom in on the route, with its line and **Load ride**, and close its card to go back; **Details** takes you to its row in the list. Search and filters work on the map too.
- With a threshold power in your power profile, each route shows an **estimated time** at an easy, steady, or hard effort. It is a planning aid, not a promise.
- On a route your **speed comes from your power**, not from how fast the wheel turns: your weight, drag, rolling resistance, the road, and the wind decide it, as outside. The gear makes no difference to your time. Speed builds up, carries over a crest, and starts from 0 after a pause. The top speed is 70 km/h.
- A route can have a **wind**, which you feel in the legs: a headwind or a tailwind as the road turns. An arrow on the map shows where it blows, and the figures beside it show the headwind or tailwind right now. It comes with the GPX file and cannot be changed in the app.
- Several routes are built in. Add your own with **Add a route**, in the list.
- The route is drawn on a topographic map, north up. In the climb view the map follows you, about 5 km across, with most of it showing the road ahead; **Whole route** and **Follow** switch between the two. Without a connection you see the line, and the map where your browser still has it.
- The maps come from OpenTopoMap, whose server sees your IP address and which area you look at (in the route overview, every area you move to), which for a loop from home can be where you live. To stop that, switch off **Map background** in **☰ → Settings**.
- **Skip** (Enter twice) jumps to the next change of colour in the profile. The part you skipped turns grey, and its ascent does not count as climbed. When you reach the end of the route, the ride goes on as a free ride.

### Racing your own times

Every route has a table of your 10 fastest times, and the fastest one rides with you as a **ghost**.

**Which rides count.** You ride the route from its start to its end, at 100 % difficulty all the way, and without a **Skip**. Virtual and physical gears share the table, as the gear does not change your time. A ride that does not count says why when it ends.

**The clock** starts when you press **Start** and stops when you cross the end of the route. It is a real clock: pauses, auto-pauses, a dropped trainer, and a reload all count, so a rest halfway up a climb is not free.

**The table** is in the expanded row of the route list, before the ride, and in the **Route complete** message and the ride dialog after it, with your new time highlighted. It shows rank, time, date, average power while moving, W/kg, heart rate, trainer, and setup (rider and bike weight, CdA, and rolling resistance). On a narrow screen, tap a row for the rest. **≠** marks a time ridden with another setup than your settings now, or on another trainer than the connected one. **×** deletes a time, after asking.

**The ghost** replays your fastest time, pauses included, on the elevation profile and the map. The figure beside the gradient is the gap: **−8 s** in green means you are 8 seconds ahead of it, **+12 s** in red that you are behind. The ghost leaves when the ride no longer counts, and says why. To ride without it, switch off **Ghost** in **☰ → Settings**.

**A new table** starts when the road or the wind of a route is different. The name does not matter: delete a route and import the same file again, and its times are back. Changes of your weight, CdA, or rolling resistance keep the table. The times are kept on this device only, and clearing the browser's data removes them.

### Races and your threshold power (beta)

Your **threshold power** is the one number for training and racing: roughly the power you can hold for a long, hard effort. It sets the power of your workouts, your power zones, and the route time estimates.

**Press Start, then Race.** Two races measure it, both all-out: a short one of about 2.5 minutes, then a long one of about 16 minutes, best ridden on another day (it opens 20 minutes after the short one). If you have been advised against hard exercise, do not ride them. Very strong riders get a longer course for the short race.

- Every race starts with a 3 minute **warm-up** on a flat road, which is not recorded. A graph suggests the effort: build up gently, one short push, then ease off. The road stays flat, and you shift as you like. **Skip** in the title bar (or Enter twice) ends it early. The race starts only when you press **Start**.
- A prompt in large type paces you, and in the first half a target power says how hard to start.
- A race counts only in one piece: from start to finish at 100 % difficulty, without a skip, a pause, a reload, or a gap of more than 5 seconds in the power readings. One that does not count says why, and you can ride it again at once.

**After that, every ride can raise it.** When your best 3, 7, 12, or 20 minutes are above what your threshold power predicts, it goes up, and the app tells you. It cannot be edited once measured.

**It declines** if nothing confirms it: after 90 days without an effort close to your limit, by 1 % for every further 30 days. After 180 days without a ride it is **provisional**, and both races measure it afresh.

**Tests instead of races.** An effort of the **Threshold test series** ridden in the last 180 days counts: one of 2 to 5 minutes replaces the short race, one of 10 to 20 minutes the long one. With both you are measured without racing.

**☰ → Power profile** shows your threshold power and W′, a curve of what they predict from 2 minutes to 3 hours with your best efforts as dots, and, until you are measured, which of the two efforts are done. If one came out wrong, press **Measure again**.

Once your value is measured, **Race** lists the race courses instead.

### Racing against par (beta)

**Par** is the time you should need on a course: the time the app’s speed model gives at the one steady power your threshold power predicts for that long. Your **score** is how far from par you finish, such as **−0:48 · −2.1 %**. Under par is better. So a strong rider and a weak one can compare scores, although their times are far apart.

- **Press Start, then Race.** Eight courses, from a few minutes to well over an hour, each with its length, ascent, your par, and your best score. Only races started here are scored; the same road chosen under **Route** keeps its table of times. On a computer or tablet, **Map** shows the courses where they are, each with your predicted time; press one to choose it. It needs **Map background** in the settings.
- Every race starts with the warm-up. The ready screen shows par.
- **The par ghost** rides the par ride: **8 s under par** in green, **12 s over par** in red. With **Your best** switched on (on the ready screen, or in **☰ → Settings**), your best score on the course rides too, converted to today’s par.
- A race counts from start to finish at 100 % difficulty without a skip. The clock runs through pauses.
- **It ranks** when your threshold power is measured. With an entered or provisional one, the score is **unofficial**. Without one there is no par, only your time.
- **Far under par** (more than 5 % above the power your threshold power predicts) does not rank either: you are stronger than we thought, and the ride raises your threshold power.
- A race in one piece, without a pause, also counts toward your threshold power at its own length.
- **Your board** keeps your 10 best ranked scores of each course, with the unofficial ones below. Deleting a race does not lower your threshold power. Each race on the board, and each calibration race that counted, also keeps your power and heart rate for every second, on this device only.
- **Race form** in the **Race** dialog is the average of your best 5 of the last 10 ranked races, as a share of what your threshold power predicts. It needs 3.

Nobody holds the same power for an hour as for 20 minutes, so beyond 20 minutes the expected power keeps falling, and par on a long climb allows for it. The values behind par are a first guess and may still change.

You do not have to race. Enter a value in **☰ → Power profile**, or ride with none at all.

### Recording, `.fit` file, and ride picture

- One sample per second: power, cadence, heart rate, speed, distance, gradient, and (in a workout) the target.
- **Stop** saves the ride to the history (the last 30 are kept on this device) and opens the ride dialog. **☰ → History** shows past rides as cards, each with its figures and a graph of your power: over the plan for a workout, over the elevation for a route, and coloured by zone for a free ride. Press a card to open its ride dialog, where **Delete ride** removes it from the history. Files you downloaded or that are in the coach folder stay, and so do your route race times and board entries. What was kept of a calibration race is deleted with its ride.
- **Download .fit only** gives the file for Strava, named like `2026-12-21-1000-col-de-la-madone.fit`. In a workout it has one lap per step.
- **Download PNG** gives a 1080 × 698 px picture, the shape Strava’s website shows. A **route card** shows the profile you rode, coloured by gradient, with distance and ascent on two milestones, and time, power, speed, and heart rate below. A **workout card** shows the planned steps (steps you did not reach are dimmed), with duration and TSS on the milestones; after a test, one milestone shows the result. A **free ride card** shows your power over time in the colours of your zones, with time and distance on the milestones. Figures with no value are left out, and the card shows no threshold power or personal detail.
- Nothing downloads without a click.

### Backup data

**☰ → Backup data** keeps your data safe, or takes it to another computer. **Download backup** gives one file with your rides, settings, power profile, race times and boards, trainer profiles, and imported workouts and routes. It holds your heart rate and weight, so keep it to yourself.

To bring it in, open **☰ → Backup data** there, or **Import a backup** on the first-run screen, and choose the file. Its rides and race times are added to those already there, and its settings, profile, and libraries replace them. Tick **Delete the rides, race times, and boards here** to take over only those of the file, for example to get rid of test rides. The history keeps the newest 30 rides, so without the tick older rides of the file may not fit. The app then restarts. The coach folder and the paired devices are not in the file: choose them again.

### Putting a ride on Strava

A route ridden with the **difficulty below 100 %**, even for part of the ride, or with a **Skip**, is saved without positions. Strava then shows no map for it, and it cannot take a segment record with a gentler climb or a shortcut.

Every file is marked as a **virtual ride**. Strava keeps virtual rides off the public segment leaderboards of real roads, but they count towards your power records.

The app is compatible with Strava, with no account link and no setup. It sends nothing to Strava; your browser only opens Strava's page. The ride dialog has a **Strava** block:

1. Press **Download .fit and open Strava**. The file downloads and Strava's upload page opens in a new tab. If the browser blocks the tab, the dialog shows the address as a link.
2. Press **Copy description** (a short text with the figures of the ride, and the test result of a test workout). If the browser refuses the clipboard, the text appears in a box to copy by hand.
3. On Strava's page, choose the downloaded file and paste the description. Strava names the activity itself, and you can edit it there.
4. Save the activity.
5. To add the picture of the ride, press **Download PNG** and attach it on Strava, or press **Share** on a phone. Strava has no way for an app to add a picture.

Strava's help describes the [file upload](https://support.strava.com/hc/en-us/articles/216917947-Uploading-and-Importing-Activities). The upload page is made for a computer; whether it takes a file on a phone is not yet confirmed.

### Settings and other tools

- **☰ → Settings:** gearing, masses, the trainer’s profile and test, aerodynamics, the graph window, auto-pause, the map background, the ghost, the ride fields, the zones, and the two entries below.
- **☰ → About:** the version, the user guide, the privacy notice, the source code, and the licences.
- **☰ → Power profile:** your threshold power, measured in two races, from a test, entered by hand, or a rough estimate.
- **☰ → Settings → Calibration ride** (virtual gears only): steps through all 24 gears so you can check that each one changes the power sensibly.
- **☰ → Settings → Show debug drawer** (or D): raw readings and the last commands, for when something does not connect.

## Working with a coach or an AI agent

A coach needs no server and no account. A coach, human or AI, can still work with it in two ways. Both leave you in control: nothing is added to your library or started without your click.

### The coach folder (for an agent on your computer)

**☰ → Coach folder…** shares one folder on your computer with the app. It needs Chrome, Edge, or Chromium on a computer.

- **In:** the agent writes workout files or GPX routes into the folder's `inbox/`. When you start the app or press **Start**, it asks "2 new items in the coach folder" with **Add to my library** or **Later**. A file that is not valid moves to `inbox/rejected/` with a note that says why.
- **Out:** when you press **Stop**, the app writes the ride to `rides/` as `.fit`, `.csv` (one row per second), and `.json` (a summary with power, normalized power, heart rate, per-step results, route, and difficulty). It also keeps `profile.json` (threshold power, W′, test efforts), `library.json` (everything you can ride), and session logs up to date.
- The app writes a `SKILL.md` into the folder (the [coach folder skill](../skills/parborne-coach-folder/SKILL.md)) that tells an agent how all of this works, so you can point an agent such as Claude Code at the folder and ask it to look at your last ride or build you a training week.
- After a restart the browser may ask once more for permission. Open the Coach folder dialog and choose **Allow access**.

### Coach links (for a coach in a chat window)

A coach that cannot see your folder can give you a link. Clicking it opens the app with one workout or route selected, and you press **Start** as usual.

- A link can name a built-in workout or route, set a workout's parameters for this ride only, or carry a one-off workout inside it.
- A link never starts a ride, and never changes your library, saved values, or profile. It waits while a dialog is open, and is ignored with a message during a ride.
- If a link does not work, the app says why in plain words and offers a text block to **Copy** and paste back to the coach.
- Give your coach the [coach links skill](../skills/parborne-coach-links/SKILL.md). It is also in the coach folder as `coach-links/SKILL.md`, and any chat assistant can use it.

### Account

An account is optional. It is meant for global boards, which are still being built, so for now it only holds your display name.

- **Sign up:** **☰ → Account**, enter your e-mail address, and type the code that is mailed to you. Then pick a display name.
- **Passkey:** while signed in, **Add a passkey** lets you sign in later with your fingerprint, face, screen lock, or password manager. An e-mail code always works too.
- **Sign out** forgets the account in this browser. Your rides stay.
- To have your account deleted, see the [privacy notice](privacy.html).

### Privacy

The app stores your settings, library, and history on your device. The coach folder is a folder you choose, and an agent only sees what is in it. A coach link carries its content in the address after `#`, which a browser never sends to a server. The one thing the app loads from elsewhere by itself is the map, behind a route and in the route overview: the addresses of the map pictures show which area is looked at. Your rides, route files, and figures are not sent, and **Map background** in the settings turns it off. If you make an account, the [privacy notice](privacy.html) says what it stores.

## Troubleshooting

- **The trainer does not appear in the browser's list.** Wake it by pedalling, and make sure no other app (a phone app, a head unit) is connected: a trainer accepts only one connection.
- **ERG does nothing.** If the trainer does not support target power, the app tells you before the start and runs ERG steps as free steps with the target shown.
- **A dialog is stuck behind another.** Result cards and the threshold power suggestion come first, then the ride dialog.
- **“Resistance looks wrong” appears on a climb.** The app compares your power with the speed and gradient of the last minute. If that fits a much lighter or heavier rider and bike than your settings say, check the masses in **☰ → Settings**. If they are right, run the **trainer test** (see [Your trainer](#your-trainer)). If the warning stays, the trainer is not giving the resistance the app asks for: the debug drawer (D) shows what was sent. On a route your time is not affected, because it comes from your power.
- **A new version does not show up.** Close the app completely and open it again, or look at **☰ → About** to see which version you have.
