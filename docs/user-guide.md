# Trainer App: user guide

The Trainer App turns a smart trainer into a bike you can ride at home, in your browser. It needs no account and no extra hardware, and it sends nothing about you or your rides to a server (the maps are loaded from OpenTopoMap, and you can turn them off). It can simulate 24 virtual gears on a trainer with one sprocket, or leave the shifting to your own bike and only simulate the road. It runs structured workouts, rides real roads from GPX files, and records a `.fit` file for Strava.

It is also in the app, under **Help** in the **☰** menu. This guide covers the first ride, the main features, and how a coach or an AI agent can work with the app. The README and the PRDs in the project hold the details.

> **For your coach or AI assistant:** give it one of these two instruction files. Each page has a link to the plain file to download.
>
> - [**Coach folder skill**](../skills/trainer-coach-folder/SKILL.md): for an agent on your computer that reads your rides and writes workouts into a shared folder. ([plain file](skill-coach-folder.md))
> - [**Coach links skill**](../skills/trainer-coach-links/SKILL.md): for a coach in a chat window that sends you a link to ride a workout or route now. ([plain file](skill-coach-links.md))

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
6. Press **Stop** and confirm. A dialog offers **Download .fit only**, and for a route or workout ride a picture of the ride with **Download PNG** (and **Share** on phones).
7. Press **Download .fit and open Strava**, choose the file on Strava's upload page, and paste the description from **Copy description**. See [Putting a ride on Strava](#putting-a-ride-on-strava).

The screen stays on while a ride is running. If the page closes mid-ride, the app offers to resume, export, or discard the ride when you open it again.

**Installing it.** In Chrome, use **Install app** (or **Add to Home screen** on Android) for a full-screen app that also works offline. The app checks for a new version by itself and tells you in a snack bar ("Version 0.10.60 is available"). It installs with one reload when no ride is on. Your version is in **☰ → Settings → About**.

## The ride view

| Part     | What it shows                                                                                                                                                                           |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fields   | The values you chose: by default power, 3 s power, cadence, heart rate, speed, distance, time, and more where there is room.                                                            |
| Zones    | A label such as **Z4** and a row of boxes across the top of power and heart rate fields, one per zone, filled up to the current one, once the app knows your FTP or maximum heart rate. |
| Graphs   | Behind the power, cadence, heart rate, and speed fields, the last 1, 3, 5, or 10 minutes. A missing reading is a gap, never 0.                                                          |
| Gear     | The virtual gear (1 to 24) and its ratio. In an ERG step it shows the target power instead. Not shown with physical gears.                                                              |
| Gradient | The base gradient, from −5 % to +15 %.                                                                                                                                                  |
| Buttons  | Easier, Harder, Start / Pause / Resume, Skip (in a workout or on a route), and Stop.                                                                                                    |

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

| Field                                  | What it is                                                                                                              |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Power, W/kg                            | Now, over 3, 15, or 60 s, or the ride average. W/kg uses your own weight, without the bike.                             |
| Normalized power, % of FTP, step power | Step power is the average of the current workout step.                                                                  |
| Cadence, heart rate, speed             | Now or averaged. Cadence averages leave out the time you are not pedaling.                                              |
| VAM, climbed                           | On routes only, from the route’s elevation. VAM is metres climbed per hour.                                             |
| Work, energy                           | Work in kJ. Energy in kcal assumes that 24 % of what you burn reaches the pedals, so it is approximate.                 |
| W′ left, above CP                      | How much you have left above your critical power, and how much you have used. They need CP and W′ in the power profile. |

**W′ left** also says whether it will last to the end of a route or workout. **Amber** means you finish with less than 20 % to spare, and **red** means you run out before the end, with a line saying where. On a route it assumes that you keep the power and speed of the last minute. It is a rough guide, only as good as your CP and W′. A free ride has no end, so it shows the time until W′ is empty, without a color.

### Zones

There are seven **power zones**, from your FTP in the power profile, and five **heart rate zones**, from your maximum heart rate, which you enter in **☰ → Settings → Zones**. The same dialog shows both tables and lets you change the boundaries. Without an FTP or a maximum heart rate, there are simply no zones of that kind.

- During the ride, power and heart rate fields carry their zone (except the whole-ride averages and normalized power), and so does the target power of a workout step. The zone of the power now comes from the 3 s average, so it does not flicker.
- After the ride, the ride dialog shows the time in each zone. A ride keeps the zones it started with, so a new FTP does not change old rides.
- If a ride held a higher heart rate than your stored maximum for 5 s, the ride dialog offers to use it.
- The default boundaries are Strava’s. The zones agree with Strava only if your FTP and maximum heart rate are the same there; Strava may estimate your FTP by itself.

With **auto-pause** on (the default), the ride pauses after 5 s of no power and no cadence, and resumes when you pedal.

## Main features

### Virtual and physical gears

With **virtual gears** the bike stays in one gear and the app shifts 24 gears by changing the resistance the trainer applies. With **physical gears** you shift your own bike, and the app sends the road unscaled. You choose at the first run and can change it in the settings, but not during a ride. Everything else works the same in both.

### Handlebar shifter (optional)

With virtual gears, you can shift with two buttons on the handlebars instead of the keyboard. They keep working while another window (a video, say) has focus. You build it yourself from an Arduino-type board and two momentary buttons, and it connects to the computer with a USB cable. It needs Chrome or Chromium on a computer.

1. **Wire the buttons.** One between pin 2 and GND (harder), and one between pin 3 and GND (easier). No resistors are needed. Sealed buttons cope better with sweat. STL files for a printable case and button are in `hardware/shifter/case/`.
2. **Put the program on the board.** Upload `hardware/shifter/shifter.ino` from the app's source code with the Arduino IDE or `arduino-cli`. For a Nano clone, you may have to choose the old bootloader if the upload fails with `not in sync`.
3. **Connect it.** Close any serial monitor, press **Connect Shifter** in the app, and pick the board. On Linux, your user must be in the `dialout` or `uucp` group.

In an ERG step, the buttons raise and lower the target power, as the arrow keys do. The shifter is never needed for a ride: the keyboard and the on-screen buttons keep working. With physical gears, there is no **Shifter** button.

### Connecting by itself at the next start

The app remembers the devices you connect, and connects them again when you open it, as far as the browser lets it. Where it cannot, or a device is switched off, nothing happens, and you connect with the button as usual. Press a connected device's button to disconnect it, and the app no longer connects it by itself.

Chrome does not do this out of the box. Each setting below is per browser and computer.

**Trainer and heart-rate strap.** Open `chrome://flags/#enable-web-bluetooth-new-permissions-backend` (in Chromium, the same address), set it to **Enabled**, restart the browser, and connect each device once. The setting is experimental, so it may change with a browser update.

**Shifter.** Many boards, such as Nano clones with a CH340 chip, have no serial number, so the browser forgets them when they are unplugged or the browser closes. On Linux, a browser policy can permit them for good. For a CH340 board in Chromium, save this as `/etc/chromium/policies/managed/trainer-shifter.json` (Chrome uses `/etc/opt/chrome/policies/managed/`), and restart the browser:

```json
{
  "SerialAllowUsbDevicesForUrls": [
    {
      "devices": [{ "vendor_id": 6790, "product_id": 29987 }],
      "urls": ["https://sebastian504.github.io"]
    }
  ]
}
```

It permits every CH340 board (USB ID `1a86:7523`) for that address. Then connect the shifter once.

### Your trainer

The app remembers each trainer by its Bluetooth name, and uses its values as soon as it connects. The first time, it offers a test. Find it later under **☰ → Settings → Trainer test**, with the trainer connected and no ride running. There are two, and you run each on its own:

1. **Trainer mass.** Shift your bike to an easy gear and keep the wheel at about 18 km/h. For about four minutes the gradient rises from 1 to 4 % and falls again. The trainer mass is the rider weight the trainer assumes, which the app corrects for. It is not your weight.
2. **Highest gradient.** Shift to your easiest gear and pedal slowly. The gradient rises in steps of 2 % until the resistance stops rising. The steps get hard; the large **Stop** button ends them, and the result is then “at least” the last step.
   After either test, press **Save** to keep the result, or **Discard** to change nothing.

A test is not saved as a ride. It changes how a ride feels, not your time on a route. **☰ → Settings** shows the profile of the connected trainer, where you can type in another mass or delete the profile.

### Structured workouts

A workout is a list of timed steps: **steady** at a power target, **free** (you shift), **ramp**, **max** effort, and **repeat**. A steady step runs in **ERG** (the trainer holds the power) or in **simulation** (you shift to reach the target shown).

- 17 workouts are built in, in eight types: tests, recovery, endurance, tempo and sweet spot, threshold, VO2max, sprint, strength and climbing.
- Powers are shares of your **power profile** (**☰ → Power profile**: FTP, critical power, and W′), so one workout fits any rider. With no FTP set, an easy example value is used and you can ride at once.
- During a workout the view shows the whole plan with a "now" marker, a countdown, and the next step. **Skip** ends a step at once.
- ERG eases in from a standstill, so you can get going from rest. The shift buttons become **−5 W** and **+5 W**, and change the target for the step. Test steps cannot be changed, so results stay comparable.
- **Tests:** the FTP test, the ramp test, and the critical power test end with a result card. Nothing is stored as your FTP or critical power until you press **Set as my FTP** (or critical power).
- You can add your own workouts: **Workout → Add your own workout**, then paste the text or choose a file. The format is in the [workout format](workout-format.html) page.

### Routes

Choose **Route…** to ride a real road from a GPX file. The app sets the gradient from the road's profile, scaled by the **difficulty** (10 to 100 %, so a steep climb can be made gentler).

- The route list has search, filters for length, climb, and time, sorting, favorites, and your recent routes. Each row shows a profile, the length, the ascent, and the average gradient.
- **Map** (on a screen of at least 700 × 500 px) shows the same routes on a world map, at their starts. Drag to move, and zoom with **+** and **−**, the wheel, a pinch, or a double-click. A number stands for several routes close together. Pick a marker to zoom in on the route, with its line and **Load ride**, and close its card to go back; **Details** takes you to its row in the list. Search and filters work on the map too.
- With an FTP in your power profile, each route shows an **estimated time** at an easy, steady, or hard effort. It is a planning aid, not a promise.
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

### Recording, `.fit` file, and ride picture

- One sample per second: power, cadence, heart rate, speed, distance, gradient, and (in a workout) the target.
- **Stop** saves the ride to the history (the last 30 are kept on this device) and opens the ride dialog. **☰ → History** shows past rides as cards, each with its figures and a graph of your power: over the plan for a workout, over the elevation for a route, and coloured by zone for a free ride. Press a card to open its ride dialog, where **Delete ride** removes it from the history. Files you downloaded or that are in the coach folder stay, and so do your route race times.
- **Download .fit only** gives the file for Strava, named like `2026-12-21-1000-col-de-la-madone.fit`. In a workout it has one lap per step.
- **Download PNG** gives a 1080 × 1350 px picture. A **route card** shows the profile you rode, coloured by gradient, with distance, time, ascent, power, speed, and heart rate. A **workout card** shows the planned steps (steps you did not reach are dimmed) and the result of a test. Figures with no value are left out, and the card shows no FTP or personal detail.
- Nothing downloads without a click.

### Putting a ride on Strava

A route ridden with the **difficulty below 100 %**, even for part of the ride, or with a **Skip**, is saved as indoor cycling. Strava then shows no map and no elevation for it, and it cannot take a segment record with a gentler climb or a shortcut.

The app is compatible with Strava, with no account link and no setup. It sends nothing to Strava; your browser only opens Strava's page. The ride dialog has a **Strava** block:

1. Press **Download .fit and open Strava**. The file downloads and Strava's upload page opens in a new tab. If the browser blocks the tab, the dialog shows the address as a link.
2. Press **Copy description** (a short text with the figures of the ride, and the test result of a test workout). If the browser refuses the clipboard, the text appears in a box to copy by hand.
3. On Strava's page, choose the downloaded file and paste the description. Strava names the activity itself, and you can edit it there.
4. Save the activity.
5. To add the picture of a route or workout ride, press **Download PNG** and attach it on Strava, or press **Share** on a phone. Strava has no way for an app to add a picture.

Strava's help describes the [file upload](https://support.strava.com/hc/en-us/articles/216917947-Uploading-and-Importing-Activities). The upload page is made for a computer; whether it takes a file on a phone is not yet confirmed.

### Settings and other tools

- **☰ → Settings:** gearing, masses, the trainer’s profile and test, aerodynamics, the `.fit` sport type, the graph window, auto-pause, the map background, the ghost, the ride fields, the zones, the two entries below, and **About** with the version.
- **☰ → Power profile:** FTP, critical power, and W′, from a test or a rough estimate.
- **☰ → Settings → Calibration ride** (virtual gears only): steps through all 24 gears so you can check that each one changes the power sensibly.
- **☰ → Settings → Show debug drawer** (or D): raw readings and the last commands, for when something does not connect.

## Working with a coach or an AI agent

The app has no server and no account. A coach, human or AI, can still work with it in two ways. Both leave you in control: nothing is added to your library or started without your click.

### The coach folder (for an agent on your computer)

**☰ → Coach folder…** shares one folder on your computer with the app. It needs Chrome, Edge, or Chromium on a computer.

- **In:** the agent writes workout files or GPX routes into the folder's `inbox/`. When you start the app or press **Start**, it asks "2 new items in the coach folder" with **Add to my library** or **Later**. A file that is not valid moves to `inbox/rejected/` with a note that says why.
- **Out:** when you press **Stop**, the app writes the ride to `rides/` as `.fit`, `.csv` (one row per second), and `.json` (a summary with power, normalized power, heart rate, per-step results, route, and difficulty). It also keeps `profile.json` (FTP, critical power, W′, test efforts), `library.json` (everything you can ride), and session logs up to date.
- The app writes a `SKILL.md` into the folder (the [coach folder skill](../skills/trainer-coach-folder/SKILL.md)) that tells an agent how all of this works, so you can point an agent such as Claude Code at the folder and ask it to look at your last ride or build you a training week.
- After a restart the browser may ask once more for permission. Open the Coach folder dialog and choose **Allow access**.

### Coach links (for a coach in a chat window)

A coach that cannot see your folder can give you a link. Clicking it opens the app with one workout or route selected, and you press **Start** as usual.

- A link can name a built-in workout or route, set a workout's parameters for this ride only, or carry a one-off workout inside it.
- A link never starts a ride, and never changes your library, saved values, or profile. It waits while a dialog is open, and is ignored with a message during a ride.
- If a link does not work, the app says why in plain words and offers a text block to **Copy** and paste back to the coach.
- Give your coach the [coach links skill](../skills/trainer-coach-links/SKILL.md). It is also in the coach folder as `coach-links/SKILL.md`, and any chat assistant can use it.

### Privacy

The app stores your settings, library, and history on your device. The coach folder is a folder you choose, and an agent only sees what is in it. A coach link carries its content in the address after `#`, which a browser never sends to a server. The one thing the app loads from elsewhere by itself is the map, behind a route and in the route overview: the addresses of the map pictures show which area is looked at. Your rides, route files, and figures are not sent, and **Map background** in the settings turns it off.

## Troubleshooting

- **The trainer does not appear in the browser's list.** Wake it by pedalling, and make sure no other app (a phone app, a head unit) is connected: a trainer accepts only one connection.
- **ERG does nothing.** If the trainer does not support target power, the app tells you before the start and runs ERG steps as free steps with the target shown.
- **A dialog is stuck behind another.** Result cards and the FTP suggestion come first, then the ride dialog.
- **“Resistance looks wrong” appears on a climb.** The app compares your power with the speed and gradient of the last minute. If that fits a much lighter or heavier rider and bike than your settings say, check the masses in **☰ → Settings**. If they are right, run the **trainer test** (see [Your trainer](#your-trainer)). If the warning stays, the trainer is not giving the resistance the app asks for: the debug drawer (D) shows what was sent. On a route your time is not affected, because it comes from your power.
- **A new version does not show up.** Close the app completely and open it again, or look at **☰ → Settings → About** to see which version you have.
