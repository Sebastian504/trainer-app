# Climbs – PRD

Dec 19, 2026 · @You

Extends the [MVP PRD](FR-01%20MVP%20PRD.md) and sits beside the [structured workouts PRD](FR-10%20Structured%20workouts%20PRD.md), which lists "distance-based segments" as out of scope. Requirement IDs continue the numbering (FR-11, after FR-10).

## Overview

A route is a real road, imported from a GPX file: the app turns its elevation into a gradient profile by distance. Riding a route means riding the whole file, start to finish, in simulation mode: as the virtual distance grows, the gradient the trainer simulates follows the road, and a marker moves along an elevation profile and a map. The rider still shifts gears; the virtual gearing is what makes a steep ramp possible to ride, which is the point of the app.

A route is a ride mode of its own, a third choice next to the free ride and a workout. It does not combine with workout steps, parameters or ERG. A rider who wants a warm-up includes it in the GPX file.

Goals:

- Ride a real climb with its actual gradient, on the real trainer, from the first metre to the summit.
- Import a route from a GPX file with no tools other than the app.
- Keep imported routes on the device, and export them so they can be shipped with a later version of the app.
- Let the rider scale the whole climb down with one number (difficulty), during the ride.
- Show where the rider is: elevation profile, map and the numbers that matter on a climb.
- Write altitude and position into the .fit file, so the ride shows its profile (and a map) on Strava.
- Stay a static page: no network, no accounts, no new dependencies.

## Scope and non-goals

In scope:

- GPX import (track or route points with elevation) and its processing into a smooth gradient profile
- A route library: built-in routes shipped with the app, imported routes on the device, preview, delete, export
- Selecting a route as the ride mode, and starting it
- Gradient from the profile, scaled by a difficulty setting that the rider changes with the gradient keys
- A marker moving on an elevation profile and on a map drawn from the route's coordinates (map tiles came later, with the [route map PRD](FR-20%20Route%20map%20PRD.md))
- Altitude, position, ascent and descent in the .fit file
- Recovery after a page reload

Out of scope:

- Riding part of a route by choice at the start, or scaling its length. A ride always starts at the first point of the whole file; for half a climb, import half a GPX. (Skip, FR-11.13, jumps ahead during the ride.)
- Combining a route with workout steps, targets, parameters or ERG
- Satellite images. Map tiles were out of scope here and are specified in the [route map PRD](FR-20%20Route%20map%20PRD.md)
- Editing a route in the app
- Per-kilometre laps
- Physics-based speed was out of scope here. It is now part of the [wind and route speed PRD](FR-24%20Wind%20and%20route%20speed%20PRD.md): on a route the speed comes from the rider's power.
- Downhill-specific behaviour, such as coasting or braking cues. Negative gradients are simulated like any other.
- Other file formats (.fit, .tcx, .kml) and importing from Strava or other services

## Route data

### GPX input

The app reads, in this order of preference:

1. `trk` elements: the points (`trkpt`) of all `trkseg` segments, in file order
2. if there is no track, `rte` elements: the `rtept` points

Waypoints are ignored. Every point needs `lat`, `lon` and an `<ele>` (elevation in metres). Time and all other fields are ignored. The route name is the first `<name>` of the track or route, or else the file name.

### Processing

1. Distance along the route is the sum of great-circle distances between consecutive points (haversine, Earth radius 6 371 008.8 m). Points closer than 1 m to the previous one are dropped.
2. The route is resampled to a point every 25 m by linear interpolation of latitude, longitude and elevation. The last point is the end of the route.
3. Elevation spikes are removed with a median over 5 points, then smoothed with a moving average over 100 m. The first and last elevation are kept.
4. The gradient of each 25 m step is the elevation change divided by 25 m, in percent, rounded to 0.1. Gradients are limited to −20 % to +30 %; anything beyond is bad data, and the import reports how many steps were limited.
5. Total distance and total ascent and descent (sum of elevation gains and losses of the smoothed profile) are computed.

### Limits and rejection

At least 2 points, a route length from 500 m to 300 km, a file up to 10 MB. Latitude from −90 to 90, longitude from −180 to 180. A file with a point that has no elevation, with no track or route points, or that is not valid XML is rejected with a message naming the problem and, where it applies, the number of the point or the element, for example `trkpt 14: no elevation` or `no track or route points found`. A rejected file changes nothing.

### Stored form (the route file)

The processed route is what the app stores and exports, as a JSON object:

```json
{
  "format": "trainer-app-route",
  "version": 1,
  "name": "Furka",
  "step": 25,
  "elevation": [1436.2, 1437.1],
  "lat": [46.57231, 46.57244],
  "lon": [8.41507, 8.41522]
}
```

The three lists have the same length; elevation is in metres to 0.1, latitude and longitude in degrees to 5 decimals (about 1 m). Gradient, total ascent and descent are derived when the route is loaded, with the processing above, so the stored file is small (a 24 km route is under 40 KB). The importer accepts both a GPX file and a route file. A route file with a wrong `format`, an unknown `version`, lists of different length or unusable numbers is rejected with a message.

### Gradient at a distance

The gradient at distance `d` is interpolated linearly between the gradients of neighbouring steps, taken at the middle of each step, so it changes smoothly and never jumps by more than the difference between two neighbouring steps. Before the start and after the end, the end values apply.

## Functional requirements

1. **FR-11 Climbs**
   1. **FR-11.1 Route module.** A pure module parses a GPX document, processes it as above, validates and parses route files, and gives for a route: its length, total ascent and descent, the elevation and gradient at a distance, the ascent remaining after a distance, and the coordinates at a distance. It has no I/O.
   2. **FR-11.2 Import.** In the route chooser the rider adds a route by choosing a file or by pasting text (GPX or route file). A successful import shows the name, length and total ascent, adds the route to the library and selects it for preview. A failed import shows the message (see Limits and rejection) and changes nothing.
   3. **FR-11.3 Library.** The app ships with built-in routes (FR-11.12). Imported routes are stored on the device (FR-8.2 style: survive reloads) and can be deleted. Built-ins cannot be deleted. Every route can be exported as a route file download, named after the route. A route can be previewed before it is selected: name, length, ascent, elevation profile and map.
   4. **FR-11.4 Selecting and starting.** The rider picks a route while no ride is running. Free ride, a workout and a route are one choice: picking a route clears a workout and the other way round, and picking none is a free ride, which stays the default (FR-10.3). Selecting or clearing a route during a ride is not possible. Start begins recording and the route together. Skip (FR-10.5) does something else on a route: it jumps to the next gradient change (FR-11.13).
   5. **FR-11.5 Position and completion.** The position on the route is the ride's distance (FR-5.1, on a route from the speed model of [FR-24](FR-24%20Wind%20and%20route%20speed%20PRD.md)), counted from the start of the ride, plus the distance the rider skipped (FR-11.13). There is no separate clock, so pauses and auto-pauses stop the marker (FR-6.3). The only extra stored number is the skipped distance (FR-11.9, FR-11.11). When the distance reaches the length of the route, the route is complete: the base gradient becomes 0 %, the gradient keys work as in a free ride again, recording continues, and a message offers to keep riding or Stop.
   6. **FR-11.6 Gradient control.** Every second while a route is active, the base gradient becomes the profile gradient at the current distance times the difficulty (FR-11.7). It goes through the existing path (FR-2.3 to FR-2.5), so it is scaled for the virtual gear as in any ride, limited to the trainer's range (the "Resistance limited" indicator shows when that cuts the gradient), sent at most 4 times a second, and repeated every 5 s. The app's usual limit of −5 % to +15 % for the gradient keys does not apply to the profile; only the trainer's range does. The gear is as the rider left it: shifting works as always, ERG is never used.
   7. **FR-11.7 Difficulty.** A percentage from 10 to 100 in steps of 5, default 100, which multiplies every gradient of the route (so 50 % turns a 10 % ramp into 5 %, and a descent into a gentler descent). While a route is active, the gradient keys and buttons (↑ ↓, FR-4) change the difficulty instead of the gradient. The value is shown and can be changed during the ride, and a change applies at the next second. The last value is stored on the device (FR-8.2 style) and used for the next route; it is also stored with the ride (FR-11.9).
   8. **FR-11.8 Display.** The ride view gains, while a route is active, in the free area below the gear tile (as in FR-10.9):
      - an elevation profile of the whole route, filled and coloured by gradient band, with the part already ridden dimmed, skipped stretches greyed out, and a marker at the current position. The profile is coloured in sections of one gradient band (below 0 %, 0 to 4 %, 4 to 8 %, 8 to 12 %, above). A section is at least 200 m long, or 1/150 of the route on a long one; a shorter stretch joins the neighbour with the closer gradient, and a section takes the colour of its average gradient.
      - a map: the route drawn as a line from its coordinates, north up, scaled to fit, with the ridden part highlighted and a dot at the current position. No tiles, no network, no background. The [route map PRD](FR-20%20Route%20map%20PRD.md) (FR-20) later puts map tiles behind the line, which the rider can turn off.
      - the numbers: distance ridden and remaining, ascent remaining, current elevation, the current gradient (profile times difficulty, as sent) and the difficulty

      Free ride and workouts look as before. The difficulty control reads "Difficulty" in place of "Gradient" during a route.
   9. **FR-11.9 Recording.** Each sample carries the altitude and the position (latitude, longitude) at the route position (FR-11.5), and the base gradient as before (FR-6.2). The recorded distance stays continuous across a skip. The ride stores the route (the stored form, FR-11.1), the difficulty in force, and the distance and stretches skipped so far (FR-11.13), so the ride can be recovered and exported without the library. After completion, altitude and position stay at the end of the route.
   10. **FR-11.10 FIT export.** For a ride with a route, each record gets altitude and position (latitude and longitude in semicircles), and the lap and the session get total ascent and descent. There is one lap for the whole ride, as in FR-7. Every file is written with `sub_sport` virtual activity, so that Strava shows a Virtual Ride and keeps it off the public leaderboards of real roads. A route ride whose difficulty was below 100 % at any time, or in which a stretch was skipped (FR-11.13), gets no position, so that Strava draws no map and matches no segment with a gentler climb than the road, or across a jump; altitude, ascent, and descent stay. (Until Dec 25, 2026 such a ride was marked as indoor cycling instead. Strava imports that as a ride with an Indoor tag, keeps the positions, and matches segments once the tag is removed.) Strava places a full ride on the real road, as it does for virtual rides elsewhere; this is expected.
   11. **FR-11.11 Recovery.** After a reload, resuming a ride that had a route restores the route, the difficulty, and the skipped distance from the saved ride; the position follows from the restored distance plus the skipped distance. The time away counts as a pause (FR-6.4). The base gradient for the current position is sent on resume.
   12. **FR-11.12 Built-in routes.** Route files in the repository's `routes/` folder (GPX or route files) are processed at build time into route files and served with the page. The page lists them from a small index and loads a route when it is previewed or selected, so the main bundle does not grow with each route. They are available offline like the rest of the page. The processing is the same code as the import (FR-11.1), so a route looks the same whether it was imported or shipped.
   13. **FR-11.13 Skip to the next gradient change.** While a route is running, the Skip control (button, and `N`) jumps the route position to the start of the next section of the profile (FR-11.8), which is where its colour changes. It is disabled in the last section and when the route is complete. The skipped distance is added to the route position, and nothing is added to the ride's distance, so the recorded distance has no jump. The gradient for the new position is sent at once. The skipped total and the skipped stretches are stored with the ride (FR-11.9), and the total is shown in the ride summary of the [coach folder](FR-14%20Coach%20folder%20PRD.md) as `skippedM`. The skipped stretches are greyed out in the profile. The altitude jumped over does not count as climbed or descended, in the ride summary, the ride picture, and the totals of the .fit file. The altitude samples themselves do jump.
   14. **FR-11.14 Climb view.** The route card has a toggle, "Climb view" and "Ride view" (button, and `V`), whose last choice is stored on the device. The ride view is as in FR-11.8. The climb view makes the route card the main item: the elevation profile with the current gradient and the difficulty control over it, and the map filling the rest of the card, with the distance ridden and remaining, the ascent remaining, and the current elevation in the map's free corners. The tiles for power, cadence, and the others shrink to make room.

## Behaviour details

- **Same clock, same distance.** The route does not own time. A rider who stops pedalling for 5 s auto-pauses; distance stops; the marker stops.
- **Gear and speed.** The virtual speed is the real speed times the gear factor (gearing model, MVP PRD). Shifting to an easier gear lowers the factor, so progress along the route for the same cadence is slower, and the gradient is scaled for the gear as in a free ride (FR-2.3). Riding a steep ramp in a hard gear is as hard as it sounds.
- **Smoothness.** The profile is smoothed (100 m) so the trainer does not jump between values. Changing the difficulty shifts the gradient at once, which the trainer sees as one step.
- **After the summit.** The gradient is 0 %, the difficulty keys become gradient keys again, and the rest of the ride is a free ride.
- **Starting a route mid-way.** Not possible: a route always starts at its first point. The rider can jump ahead afterwards with Skip (FR-11.13).
- **Disconnect.** A trainer drop does not move the marker (the distance only advances with readings), and after the reconnect the current gradient is sent again (FR-1.5).
- **Imports on several devices.** Each device has its own library. Built-in routes are the way to have a route on every device.

## Non-functional requirements

| Area       | Requirement                                                                                                          |
| ---------- | -------------------------------------------------------------------------------------------------------------------- |
| Timing     | The gradient for a new second is sent within 250 ms of that second (it goes through the 4 commands per second limit). |
| Resilience | A reload, a Bluetooth drop and a closed tab lose at most 10 s of the ride (FR-6.4) and never lose the route or position. |
| Privacy    | No change. GPX files and rides stay on the device; map tiles: see the [route map PRD](FR-20%20Route%20map%20PRD.md).           |
| Offline    | No change. Built-in routes are served with the page and cached for offline use.                                      |
| Size       | The code adds under 10 KB gzipped. A route is under 100 KB stored, a 300 km route included. The ride holds its route (FR-11.9), so saving a ride every 10 s stays under 100 ms for a route of 24 km. |
| Code       | TypeScript in strict mode. Parsing, processing and the lookups are pure and unit-tested. No new runtime dependency; the GPX is read with the browser's XML parser. |

## Acceptance criteria and test plan

Done when every item below passes on the real trainer, in Chrome on Linux and on Android.

- [ ] A GPX file with a known climb imports, and the shown length and ascent are within 2 % of the values of the route planner it came from.
- [ ] Malformed files (no elevation, no points, not XML, too short, too long) are rejected with a message naming the problem, and the library does not change.
- [ ] A route file exported from the app imports again to an identical route.
- [ ] The built-in route is available on a second device without importing it, also offline.
- [ ] On a ride, the gradient the trainer is told follows the profile (the debug log shows the values changing smoothly with the distance), and the marker on the profile and the map moves with the distance.
- [ ] At 50 % difficulty the gradients sent are half of those at 100 %, and the keys change the difficulty in the ride and do not change the gradient.
- [ ] A gradient beyond the trainer's range is limited to the range and the "Resistance limited" indicator shows.
- [ ] Pausing and auto-pausing stop the marker.
- [ ] The route completes at the summit with a message, then the gradient is 0 % and the gradient keys work as before.
- [ ] Skip jumps to the next change of colour in the profile, the recorded distance has no jump, and the gradient changes at once. The skipped stretch is grey, and its ascent does not count as climbed. In the last section, Skip is disabled.
- [ ] After a skip and a reload, the position, the skipped distance, and the gradient come back. The exported .fit has continuous distance and altitude that follows the route position.
- [ ] V and the toggle switch between the ride view and the climb view, and the choice survives a reload.
- [ ] A reload in the middle of the climb brings back the route, the position and the difficulty, and the gradient is sent again.
- [ ] The exported .fit has altitude and position in its records, total ascent and descent, one lap, decodes without errors, and Strava shows the ride with its elevation (and a map).
- [ ] A free ride and a workout look and behave as before.
- [ ] Unit tests pass, and a whole route runs against the mock trainer.

Test plan:

1. Unit tests: GPX parsing (track, route, several segments, missing elevation, bad coordinates, not XML), processing (haversine distance, resampling, spike removal, smoothing keeps the ascent within tolerance, gradient limits), route file round trip and its errors, gradient and elevation at a distance (inside, before the start, after the end, interpolation), ascent remaining, coordinates at a distance, difficulty scaling and its range and step.
2. Controller tests against the mock trainer: a whole route with the gradient following the distance, the difficulty keys, the limit to the trainer's range, skipping to the next gradient change (and not in the last section), completion, a dropped connection and a reload.
3. FIT: encode and decode with altitude and position, the semicircle conversion, total ascent and descent, one lap.
4. A real climb on the trainer, followed by a Strava upload to check the elevation and the map.

## Relationship to other features

- **Structured workouts (FR-10).** A separate ride mode; the selection is shared (FR-11.4), so a route and a workout are never both active. Everything else (steps, ERG, parameters, the result card) is unchanged. The Skip control and the `N` key are shared: they skip a workout step with a workout and jump to the next gradient change with a route.
- **Virtual gearing (FR-2 to FR-5).** The core of a climb. The profile feeds the base gradient; the gear factor and the trainer limits apply as in any ride.
- **Ride history graphs (FR-9).** Unchanged. The tile graphs run as usual.
- **FIT export (FR-7).** Extended with altitude, position, ascent and descent (FR-11.10).

## Open questions and future work

Open questions:

- [x] How does Strava treat an indoor ride with positions: as a virtual or an outdoor ride, and does it match segments? Answered on the first uploads (Dec 19, 2026): with `sub_sport` indoor cycling, Strava drops the altitude and the position of a ride. With `virtual_activity` it shows the elevation and the position. The sport type setting (FR-8) then defaulted to virtual ride for this reason. Checked again on Dec 25, 2026: the positions of an indoor cycling file are only hidden, and segments are matched once the Indoor tag is removed. The setting is gone, every file is a virtual activity, and eased or skipped rides have no position (FR-11.10).
- [ ] How smooth does the trainer need the gradient to be? 25 m steps with 100 m smoothing are starting values, to be tuned on the trainer (a trainer may buzz with frequent changes).
- [ ] Is 10 % the right lowest difficulty?
- [ ] Which elevation source do the rider's GPX files come from, and how noisy are they? The smoothing may need a stronger setting for raw GPS elevation.
- [ ] Which routes ship first, and are the files free to redistribute? Only files the author owns or may share go into `routes/`.

Future work, after this feature:

- Riding a part of a route, or scaling its length
- A route mixed with workout steps (a warm-up, the climb, a cool-down) and ERG on a route (hold a power while the speed comes from physics)
- A speed model based on power and gradient
- Map tiles: done in the [route map PRD](FR-20%20Route%20map%20PRD.md)
- Laps per kilometre
- Other file formats and sharing routes between devices
