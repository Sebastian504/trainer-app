# Route library – PRD

**Since FR-28** (0.21), threshold power takes the place of FTP and critical power: wherever this document says FTP or CP, the app uses and shows threshold power. See the [rider ability PRD](FR-28%20Rider%20ability%20PRD.md).

Dec 20, 2026 · @You

Extends the [climbs PRD](FR-11%20Climbs%20PRD.md), which gave the app routes, a route chooser, and a library of built-in and imported routes in a flat list. Requirement IDs continue the numbering (FR-15, after FR-14 in the [coach folder PRD](FR-14%20Coach%20folder%20PRD.md)). The picker follows the design of the [workout library PRD](FR-13%20Workout%20library%20PRD.md) (FR-13.15 to FR-13.17), so that the two choosers look and work alike.

## Overview

The route chooser is a plain list: one line per route with its length and ascent, and the buttons Preview, Export, Delete, and Select on every line. That was enough for three built-in routes. It does not scale to a rider who imports a dozen climbs, or whose coach drops new GPX files into the coach folder, and it does not answer the question a rider asks before every route ride: "how long will this take me?"

This feature gives the route chooser the same structure as the workout picker (search, filters, favorites, recents, a thumbnail on every row, an expandable row with the actions) and adds an estimate of the ride time. The estimate uses the resistance model the app already has (the virtual gearing model of the [MVP PRD](FR-01%20MVP%20PRD.md)) and the rider's FTP, so it exists only when an FTP is set.

Goals:

- Find a route among many by name, length, ascent, estimated time, or by favorite.
- Tell the rider how long a route takes at an effort they choose, from the physics the app already simulates, with the numbers shown so the rider can judge them.
- See what a route is like before opening it: a profile thumbnail and the average gradient on the row.
- Keep the chooser fast with hundreds of routes, and keep the built-in routes loading on demand (FR-11.12).
- Stay a static page: no network, no accounts, no new dependencies.

## Scope and non-goals

In scope:

- Per-route facts (length, ascent, descent, average gradient, the profile thumbnail) known without loading the full route
- Search, filters, sort order, favorites, recents, and rows with thumbnails and an expandable detail
- The ride time estimate: the model, the effort setting, where it is shown, and what it does when the FTP is missing
- The same estimate in the route preview and in the start dialog
- Updating the documentation and the coach skill

Out of scope:

- Changing how a route is ridden (FR-11.4 to FR-11.14). The estimate does not feed back into the ride. There is no pacing target and no ETA during the ride.
- Estimating from a power the rider types in (the estimate needs an FTP, by decision, so that one number explains it)
- Tags, folders, and renaming of routes
- Online route sources, ratings, and route recommendations
- Wind, drafting, or a different air density: the model is the app's own
- Showing the time of a workout. Workouts have their own duration.

## The ride time estimate

### What the app models

In the virtual gearing model, the trainer is told a gradient and a wind resistance that are scaled for the virtual gear, so that the force at the real wheel is `k` times the force a rider would feel on the real road at the virtual speed (`k` is the gear factor, virtual ratio divided by real ratio). The virtual speed is `k` times the real speed. Both sides of the power equation scale with `k`, so the power the rider produces is the power of the road, whatever the gear:

```
P = v · ( m · g · (s · d + crr) + cw · v² )
```

with `v` the virtual speed in m/s, `m` the rider's mass plus the bike's mass, `g` = 9.80665 m/s², `s` the route's gradient as a fraction, `d` the difficulty (FR-11.7) as a fraction, `crr` the rolling resistance, and `cw` = ½ · 1.2 · CdA the wind resistance coefficient. `m`, `crr`, and CdA are the rider's settings. This is the same model that `predictedPower` in the calibration check uses. The gear drops out, so the estimate does not depend on which gear the rider is in. It does depend on the difficulty, which multiplies the gradient.

### From power to time

The rider is assumed to hold one steady power on the whole route. For each step of the route (25 m, FR-11.1) the speed is the positive root of the equation above for the gradient of that step, and the time of the step is its length divided by that speed. The estimate is the sum over the route, in whole minutes.

Two limits keep the result honest where the equation gives silly values:

- **Descents.** On a descent the equation gives speeds a rider would never hold at constant power, because they would stop pedalling hard. The speed is limited to 45 km/h. (Since [FR-24](FR-24%20Wind%20and%20route%20speed%20PRD.md) the limit is 70 km/h, the estimate counts the wind of the route, and the ride uses the same model.) The time on a descent is therefore never less than the length divided by 45 km/h.
- **Very slow speeds.** The speed is never less than 3 km/h, so that a bad file or a 30 % step cannot make the estimate explode. (At 225 W and a gradient of 30 %, the equation gives about 3 km/h for 85 kg of rider and bike, so the floor only matters for lower powers.)

The estimate is for the moving time: the rider's pauses, and any distance skipped with Skip (FR-11.13), are not counted. It is a time to plan with, not a promise.

### The power

The power is the rider's FTP (from the power profile, FR-13.8) times an effort:

| Effort | Share of FTP | Meant for |
| ------ | ------------ | --------- |
| Easy   | 60 %         | A long ride with room to spare |
| Steady | 75 %         | Default. A ride of an hour or more at a pace that can be held |
| Hard   | 90 %         | A climb the rider wants to ride near the limit, up to about an hour |

The effort is one setting for the whole chooser, stored on the device and shown next to the FTP line ("Times at Steady, 75 % of your FTP, 225 W"). Changing it recomputes every time at once.

### Without an FTP

With no FTP, the app does not estimate. The time is left out of every row, the Time filter and the Time sort option are disabled with a hint, and the FTP line offers "set up your FTP" (the same dialog as in the workout picker, FR-13.9). The rest of the chooser works normally. An estimated FTP (FR-13.11) counts as an FTP, and the line says "rough estimate" as it does in the workout picker.

### Where the estimate is shown

- On every row: "≈ 1 h 12 min".
- In the expanded row and in the preview: the time with the numbers behind it, "1 h 12 min at 225 W, 85 kg rider and bike, 3.0 W/kg for a 75 kg rider" and the difficulty it assumes. The preview shows the average speed too.
- In the start dialog, next to the chosen route.
- The estimate is not recorded with the ride. The history (FR-6) shows the real time.

## Browsing the library

### Per-route facts

Each route has, without loading its file:

- Length, ascent, and descent (already in the built-in index and in the imported route)
- **Average gradient**: ascent divided by length, in percent. It is a rough measure of how steep the route is, since it spreads the climbing over flat parts too.
- A **thumbnail**: the elevation profile, drawn as a small SVG of about 60 points.
- What the time estimate needs: the length of the route at each gradient (see FR-15.2).

The built-in index, which the build already writes (FR-11.12), carries the thumbnail points and the gradient summary for every built-in route. A built-in route is therefore listed, filtered, and timed without being fetched, and loads only when it is previewed or selected. The facts of an imported route are computed once from its file and cached.

### The picker

The picker also has a map view, which the [route overview map PRD](FR-23%20Route%20overview%20map%20PRD.md) describes. The layout and the behaviour of the list follow the workout picker, with these controls from top to bottom:

1. **The FTP line.** "Times at Steady, 75 % of your FTP (225 W) · Change", where Change opens a small menu with the three efforts. Without an FTP, "No FTP set: times are not shown. Set up your FTP."
2. **Search** by name.
3. **One row of five pills**, so nothing scrolls sideways, even at 360 px: **All**, **★ Star**, **Length ▾**, **Climb ▾**, **Time ▾**. All clears every filter and is lit when none is active. Star shows only favorites. The three dropdowns hold the buckets below, and a pill is lit when a value is chosen.
4. **The count and the sort order**: "5 of 23 routes", a **Sort** dropdown, and "Clear filters" when a filter is active.
5. **Recent**, then the list.

| Dropdown | Values |
| -------- | ------ |
| Length   | Up to 10 km, 10 to 20 km, 20 to 40 km, over 40 km |
| Climb    | Up to 300 m, 300 to 700 m, 700 to 1200 m, over 1200 m (ascent) |
| Time     | Up to 30 min, 30 to 60 min, 1 to 2 h, over 2 h (at the chosen effort) |

The upper edge of a range belongs to the lower range, as in the workout picker. Filters combine with AND. The Time pill is disabled without an FTP.

Sort order, stored for the session: **Name** (default, A to Z, case-insensitive), **Length**, **Ascent**, **Steepness** (average gradient, steepest first), and **Time** (shortest first, only with an FTP). Ties fall back to the name. Favorites are listed first in every order, as in the workout picker (FR-13.17).

**Recent** shows up to three routes ridden most recently, above the list and only while no filter or search is active, as in FR-13.17. A row shows "ridden 3 days ago".

### Rows

A row has the thumbnail, the name (with "yours" for an imported route), then "21 km · +1 600 m · 7.6 % · ≈ 1 h 40 min" and a favorite star. Tapping the row expands it. Only one row is expanded at a time. The expanded row has the profile and the map (today's preview), the table of the rider's times (see the [route races PRD](FR-25%20Route%20races%20PRD.md)), the estimate with its numbers, and the actions **Load ride**, **Export**, and, for a route of the rider's own, **Delete**. Targets are at least 44 px. Load ride is the main action: it chooses the route, and the ride begins with **Start** (FR-25).

## Functional requirements

1. **FR-15 Route library**
   1. **FR-15.1 Route facts.** A pure module derives, for a route, its length, ascent, descent, average gradient, the thumbnail points, and the gradient summary (FR-15.2). The built-in index written at build time contains these for each built-in route, computed by the same code. The facts of an imported route are computed on import and when the library is loaded, and are cached by the stored text so that a render never recomputes them.
   2. **FR-15.2 Gradient summary.** The summary is a list of the route's length in metres per gradient band of 0.5 % from −20 % to +30 %. It is enough to compute the estimate for any difficulty and any power without the full route: beside the metres it keeps the mean gradient of each band that has any (the middle of the band was off by more than 1 % on a long climb). The summary must give a time within 1 % of the estimate from the 25 m steps for every built-in route, for difficulties from 10 % to 100 %.
   3. **FR-15.3 Time model.** A pure function takes the summary (or the route's steps), the settings (rider and bike mass, CdA, crr), the power, and the difficulty, and returns the time in seconds and the average speed. It uses the model and the limits in The ride time estimate. It has no I/O.
   4. **FR-15.4 Effort.** The effort (Easy, Steady, or Hard) is stored on the device, defaults to Steady, and gives the power as the FTP times its share, rounded to whole watts. The difficulty the estimate assumes is the stored difficulty (FR-11.7).
   5. **FR-15.5 No FTP.** Without an FTP, no time is shown anywhere, the Time pill and the Time sort are disabled, and the FTP line offers to set one up. Setting an FTP in the power profile dialog (FR-13.9) shows the times when the dialog closes.
   6. **FR-15.6 Time display.** Times are shown as "≈ 45 min", "≈ 1 h 12 min", and, over 10 hours, "≈ 10 h", rounded to the nearest minute (to the nearest 5 minutes over 3 hours). The expanded row, the preview, and the start dialog give the power, the masses, and the difficulty the time rests on.
   7. **FR-15.7 Filters.** The picker offers search, the pills and dropdowns above, the count, and "Clear filters", with the behaviour of the workout picker (FR-13.15): filters combine with AND, the pills are real buttons with `aria-pressed` and the dropdowns have names, the state stays while the chooser is closed and reopened in the same session and starts empty after a reload, and an empty result says so and offers "Clear filters". The dropdowns show their counts, which respect the other active filters, as in FR-13.15.
   8. **FR-15.8 Sort.** The sort order is as described, with favorites first, and is stable.
   9. **FR-15.9 Rows and thumbnails.** Each row has the thumbnail, name, length, ascent, average gradient, the estimate (when an FTP is set), and the favorite star, and expands as described. The thumbnails are plain SVG, drawn once per route and reused.
   10. **FR-15.10 Favorites and recents.** The star toggles a favorite, stored on the device as a list of ids. The last-ridden time per route id is stored when a route ride starts. Deleting a route removes its favorite and its last-ridden time. Built-in routes keep stable ids across versions of the app (FR-11.12 ids are already their file names).
   11. **FR-15.11 Start dialog.** The start dialog shows the estimate next to the chosen route's name, with "≈ 1 h 12 min at 225 W".
   12. **FR-15.12 Import.** After an import (FR-11.2), the new route appears in the list, expanded, and the message names the route's length, ascent, and, with an FTP, the estimate. Imports through the coach folder (see the [coach folder PRD](FR-14%20Coach%20folder%20PRD.md)) are classified the same way and need no extra step.
   13. **FR-15.13 Existing behaviour.** Selecting, starting, exporting, deleting with confirmation, the Back button, and the built-in routes loading on demand all work as in the climbs PRD. A route that fails to load on selection shows the message as today.
   14. **FR-15.14 Documentation and skill.** The README, and `skills/trainer-coach-folder/SKILL.md` describe the time estimate (so that the coach can judge whether a route fits the time the rider has) and the facts used for it. The coach is told that the estimate is for a steady power and is a planning aid, and how to compute it by hand from a route's length and ascent only as a rough check.

## Behaviour details

- **The estimate follows the rider's numbers.** A change of FTP, effort, mass, CdA, crr, or difficulty changes every time at once. A ride in progress is not affected.
- **Climbs and descents.** A route that climbs 1 000 m and then descends the same height takes most of its time on the climb, and the 45 km/h limit keeps the descent from hiding that. A rider who wants to know the climbing time alone can import the climb alone, as the climbs PRD says.
- **Why the gear does not matter.** The same virtual speed needs the same power in every gear, so the estimate holds for any gear. The gear still changes how fast the pedals turn (a hard gear is a lower cadence at the same speed), and the trainer's limits (FR-11.6) can cut the gradient it is told, which makes the real ride faster than the estimate on the steepest parts at the easiest gears.
- **FTP and effort mismatch.** A rider whose real sustainable power is below the FTP shown will ride longer than estimated. The numbers on the expanded row are there so that this is visible.
- **A very short or flat route.** The estimate follows the same equation. A flat 20 km route at 225 W takes about 33 minutes, which is where the model puts a rider of this size.
- **A route with bad data.** The steps are already limited to −20 % to +30 % (FR-11.1), so the equation always has a solution within the limits above.
- **Many routes.** The picker lists up to 200 routes without lag (the non-functional requirements). More are accepted, but a very large library mostly runs into the storage limit of the device (see the open questions).

## Non-functional requirements

| Area | Requirement |
| ---- | ----------- |
| Scale | The picker stays smooth with 200 routes. Facts are computed once per change of the library, thumbnails are cached SVG, and the estimate for a route costs under 1 ms (it works on the 100-band summary, not on the full route). |
| Size | The built-in index grows by under 1 KB per built-in route (about 60 thumbnail points and 100 band lengths, stored compactly). The code adds under 6 KB gzipped. |
| Accuracy | The estimate from the summary is within 1 % of the estimate from the full route (FR-15.2). Against a ride on the trainer at the stated power, the estimate is within 10 % for a route of over 30 minutes without long descents (see the acceptance criteria). |
| Accessibility | Filters, dropdowns, and rows work with keyboard and screen reader, as in FR-13.15. Targets are at least 44 px. The thumbnails are decorative (empty alt text), and the row text carries the facts. |
| Privacy | No change. Nothing leaves the device. |
| Code | TypeScript in strict mode. Facts, the time model, filtering, and sorting are pure and unit-tested. No new runtime dependency. |

## Acceptance criteria and test plan

Done when every item below passes. The first group runs in the tests, the second on the real trainer, in Chrome on Linux and on Android.

Tests:

- [ ] The time function gives the known values: a flat route at 225 W, 85 kg, CdA 0.32, crr 0.004 gives a speed that satisfies the equation to within 0.1 %, a 10 % climb gives a lower speed than a 5 % climb, and a 0 W rider on a climb gets the 3 km/h floor.
- [ ] On a descent the speed is limited to 45 km/h and never higher.
- [ ] The gradient summary reproduces the time of the full route within 1 % for the three built-in routes and the sample climb at difficulties 10, 50, and 100 %.
- [ ] The estimate does not change with the gear, checked by computing the force and speed through `simulationParams` for three gears at a fixed power and comparing the resulting virtual speeds.
- [ ] Filtering and sorting, including the bucket edges, an empty result, favorites first, ties by name, and the Time options with and without an FTP.
- [ ] Favorites and last-ridden bookkeeping, and their removal when a route is deleted.
- [ ] The built-in index contains the facts for every built-in route (a test fails the build if one is missing), and the picker lists a built-in route and its estimate without a request for the route file.
- [ ] The pills are real buttons with `aria-pressed`, the dropdowns have accessible names, and the filter state survives closing and reopening the chooser.

On the trainer:

- [ ] The chooser with the three built-in routes and four imported ones: search, each filter, and each sort order give the right lists, and the pills fit one row at 360 px.
- [ ] With no FTP, no time is shown, the Time pill is disabled, and setting an FTP shows the times at once.
- [ ] Ride one built-in route at the steady power the estimate states (ERG is not available on a route, so hold the power by watching the tile). The real moving time is within 10 % of the estimate.
- [ ] Changing the effort and the difficulty changes the times as expected (a harder effort is faster, a lower difficulty is faster).
- [ ] The start dialog shows the same estimate as the row.

## Relationship to other features

- **Climbs (FR-11).** This PRD replaces the chooser's list, keeps the route format and the ride unchanged, and adds the per-route facts to the built-in index.
- **Workout library (FR-13).** The picker, the filter pills, favorites, recents, and the FTP line follow FR-13.15 to FR-13.17 and share their components where it makes sense. The power profile and its dialog (FR-13.8, FR-13.9) are where the FTP comes from.
- **Virtual gearing model (MVP PRD).** The estimate is the same physics the trainer is asked to produce, in the virtual world. It is the reason the estimate needs the rider's mass, CdA, and crr settings.
- **Coach folder (FR-14).** The coach can add routes as GPX files. The route list in `library.json` could carry the facts and the estimate (see future work).
- **Settings.** Rider mass, bike mass, CdA, and crr are used by the estimate. Changing them changes the times.

## Open questions and future work

Open questions:

- [ ] Are Steady at 75 % and Hard at 90 % of FTP the right defaults for riders of this app? A 90 % effort is hard to hold for more than an hour, and a long route at 90 % will be over-promised. Should the Hard estimate get a note above an hour?
- [ ] The 45 km/h limit on descents is a guess. A rider on a trainer does not coast, and a real descent on the trainer is limited by the trainer's lowest simulated gradient, so riders may take longer on descents than the estimate. Should the limit be a setting?
- [ ] Imported routes are stored in `localStorage`, which holds about 5 MB. A route of 24 km is 40 KB, so about 100 routes fit, fewer on some browsers. Should the library move to IndexedDB as part of this feature, or wait until riders hit the limit?
- [ ] Average gradient (ascent divided by length) describes a loop or a route with a long flat approach badly. Is a "steepest kilometre" fact worth the extra column?

Future work, after this feature:

- After a route ride, show the real time next to the estimate on the row ("took 1 h 18 min"), and let the history calibrate the estimate for the rider (a personal power for each effort)
- The routes in `library.json` of the coach folder, with facts and estimates, so the coach can plan a ride for the time the rider has
- A target time or an on-route pacing line in the ride view
- A power typed in by hand when there is no FTP
- Filters by steepness and by the steepest stretch, and tags
- Wind and drafting in the model
