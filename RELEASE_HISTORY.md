# Release history

Each heading is a MINOR version, which comes with a new feature (and its PRD in `specs/`). The version is MAJOR.MINOR.REVISION; the revision rises with every update, starts again at 0 with each new minor version, and is not listed here. See `CLAUDE.md` for the rules. Newest first.

## 0.11: Strava hand-off

- The ride dialog has a **Strava** block. **Download .fit and open Strava** downloads the file and opens Strava's upload page in a new tab. **Copy description** copies the figures of the ride as a short text to paste into Strava.
- The app still sends nothing to Strava and needs no account link.
- In mock mode (`?mock`), **Skip** fills the skipped step or the way to the next climb with the data it would have recorded, to make test rides quickly.
- The frames of buttons, dialogs, and fields are brighter, so they stand out against the dark background.

## 0.10: Ride image

- After **Stop**, a dialog offers the ride instead of downloading the `.fit` by itself: **Download .fit**, and for a route or workout ride a 1080 × 1350 px picture with **Download PNG** and, where the browser can share files, **Share**.
- The route card shows the profile you rode, coloured by gradient, with distance, time, ascent, power, speed, and heart rate. The workout card shows the segments (steps not reached are dimmed) and the result of a test.
- **History** opens the same dialog for past rides.
- The `.fit` file is named like the picture: `2026-12-21-1000-col-de-la-madone.fit`.
- The app has a version number, shown in **☰ → Settings → About**, and a **User guide** as the first item of the **☰** menu. A snack bar announces a new version, and updates now install with one reload, also when the app was only resumed.

## 0.9: Physical gears

- Ride with the bike's own gears: the app only simulates the road. Chosen in the first-run questions or in the settings.

## 0.8: Coach links

- A coach in a chat window can give a link that opens the app with a workout or route selected (and parameters set). A link never starts a ride or changes your library.

## 0.7: Route library

- A route list with search, filters, sorting, favorites, recent routes, elevation thumbnails, and a time estimate from your FTP.
- More built-in routes: Albispass, Gotthard (Tremola), Nufenen Pass, Camino de St Jaques, Col de la Madone, and Wuling Pass.
- Dialogs close with a click on the background when nothing would be lost. ERG eases in from a standstill, and Harder and Easier adjust the target by 5 W.

## 0.6: Workout library

- A workout picker with search, type chips, duration chips, favorites, and recent workouts. Seventeen built-in workouts, and your own can be added and deleted.

## 0.5: Coach folder

- Share a folder with a coach or AI agent on the same computer: workouts and routes go in through `inbox/`, and rides, your power profile, and session logs come out.
- Better FTP test and three critical power tests. Plain-language connection errors that can be dismissed, and a session log.

## 0.4: Climbs

- Ride a real road from a GPX file: the app sets the gradient from the route's profile, scaled by the difficulty (10 to 100 %). Route card with profile and map, skip to the next climb, and built-in routes.
- Start dialog (free ride, workout, or route), first-run onboarding, burger menu, gear tables by chainring and cassette, and confirm dialogs.

## 0.3: Structured workouts

- Workouts of timed steps (steady, free, ramp, max, repeat) with ERG or simulation control, parameters, a target graph, countdowns, skip, FTP estimates, and one lap per step in the `.fit` file.
- Standalone documentation of the workout format.

## 0.2: Ride history graphs

- Rolling graphs of the last 1, 3, 5, or 10 minutes behind the live tiles.

## 0.1: First version

- Virtual gearing of a single-sprocket smart trainer over Bluetooth (FTMS), heart-rate strap, mock devices, recording once per second with pause and recovery, `.fit` export for Strava, ride history, and a calibration ride.
