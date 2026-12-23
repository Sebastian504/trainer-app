# Wind and route speed – PRD

Dec 23, 2026 · @You

Extends the [climbs PRD](FR-11%20Climbs%20PRD.md), which gave the app routes, and the [route library PRD](FR-15%20Route%20library%20PRD.md), which estimates their ride time. It comes before the [route races PRD](FR-25%20Route%20races%20PRD.md), which needs comparable times. Requirement IDs continue the numbering (FR-24, after FR-23 in the [route overview map PRD](FR-23%20Route%20overview%20map%20PRD.md)).

**Status: implemented in 0.16 (FR-24.1 to FR-24.11), tested with unit tests and the mock trainer only. The acceptance list on the trainer is still to do.** Changes made while building:

- The top wind speed is 25 m/s (90 km/h), not 20, so that the built-in Dutch Headwind Championships can have its 80 km/h.
- The summary for the estimate groups the route by 0.5 % gradient and 0.5 m/s headwind, but keeps the mean gradient and headwind of each group. The middle of the group was off by more than 1 % on long, straight, flat roads.
- The session log gets a trainer command only when the gear, gradient, or a setting changes, since one is now sent every second.

## Overview

Two changes to how a route is ridden:

1. **Wind.** A route can carry one wind, a compass direction and a speed, read from the GPX file. It is the same on every ride of that route. As the road turns, it becomes a headwind, a tailwind, or a side wind.
2. **Speed from power.** On a route, the app computes the speed from the rider's power with a physics model, instead of taking the trainer's wheel speed times the gear factor. FR-11 left this out of scope. This PRD brings it in.

The second change is needed for the first and for racing. Today a rider is as fast as the wheel turns, which is right only while the trainer delivers the resistance it is asked for. When it cannot (its gradient range, the drag coefficient field, or a wind field it ignores), the rider moves faster than the road would allow. This has happened: before version 0.12 the app never sent more than about a tenth of the trainer's highest gradient, and climbs were ridden far too fast.

Goals:

- A route time that depends on power, weight, drag, rolling resistance, the road, and the wind, and not on the gear or on what the trainer manages to simulate.
- A wind that the rider feels in the legs and sees on the screen.
- A speed model that is tested against independently computed numbers.
- A resistance check that still works.

## Scope and non-goals

In scope:

- Wind in GPX files and route files
- The speed model for route rides, with virtual and physical gears
- Wind in the trainer commands, the ride view, and the time estimate
- Gradient-only trainer commands for all simulation rides, and the removal of gearing mode A
- The change to the resistance check (the mass plausibility check)

Out of scope:

- Editing the wind in the app. Editable wind would make times on a route incomparable (FR-25). A rider who wants another wind imports a GPX file with that wind, which is a route of its own.
- Wind that changes along the route or with time, gusts, and weather services
- Drafting, air density, side wind drag, wheel inertia, drivetrain losses, braking, and cornering
- The speed of free rides and workouts. It stays the wheel speed times the gear factor. (Their trainer commands change, see The trainer commands.)

## Wind data

### In a GPX file

The wind is an extension in the app's own namespace, on the `trk` element (or on `rte` when the route comes from route points):

```xml
<gpx version="1.1" creator="me"
     xmlns="http://www.topografix.com/GPX/1/1"
     xmlns:ta="urn:trainer-app:gpx:1">
  <trk>
    <name>Coast road</name>
    <extensions>
      <ta:wind from="270" speed="5.0"/>
    </extensions>
    <trkseg>…</trkseg>
  </trk>
</gpx>
```

- `from`: the direction the wind comes from, degrees clockwise from true north, 0 to less than 360.
- `speed`: metres per second, 0 to 25, kept to 0.1.

The element is found by namespace, not by prefix. It is read from the element the route name comes from (FR-11.1). Wind anywhere else, such as on a track point, is ignored. A `wind` element with a missing or unusable value rejects the file with a message that names the problem. A speed of 0 means calm and is stored as no wind.

### In a route file

The route file gets an optional field, and stays at version 1:

```json
"wind": { "from": 270, "speed": 5.0 }
```

Export, import, the built-in route index, and the route stored with a ride all keep it. An older version of the app ignores the field.

### Headwind

The headwind at a point of the route is `w = speed · cos(from − heading)`, positive against the rider and negative behind. The heading is the bearing of the road, taken over 100 m around the point so that coordinate noise does not make it jump.

## The speed model

### The forces

With `m` the rider's mass plus the bike's mass, `g` = 9.80665 m/s², `s` the profile gradient as a fraction times the difficulty (FR-11.7), `crr` the rolling resistance, `cw` = ½ · 1.2 · CdA, `v` the speed over the road, and `w` the headwind:

```
F(v) = m · g · (s + crr) + cw · (v + w) · |v + w|
m · dv/dt = P / v − F(v)
```

`P` is the power the trainer reports. The model has inertia, so speed builds up and carries over a crest. With the gradient, rolling, and drag terms this is the model of the trainer commands and of the time estimate; all three use the same functions.

### Rules

- **Integration.** The speed is integrated in steps of 0.1 s or less, over the real time since the last update, at most 3 s. It must start correctly from rest, including on a descent with no power, where `P / v` alone cannot be used.
- **Limits.** The speed is never below 0 (no rolling backwards) and never above 70 km/h.
- **No power reading.** A dropped or silent trainer stops the route: speed 0, no distance, as today.
- **Pause.** A pause or auto-pause stops the rider. After it, and after a reload, the speed starts at 0.
- **Skip.** The speed is kept across a skip (FR-11.13).
- **After the finish.** The model stays in use until Stop, with the gradient the rider sets with the keys, and no wind.
- **Where the speed goes.** While a route ride is recorded, the modelled speed and distance are the ride's speed and distance: tiles, history graphs, samples, route position, ride summary, and `.fit` file. Outside a recording, the speed shown is as today.

## The trainer commands

Trainers differ in which simulation fields they apply, and FTMS cannot say which (one flag covers the whole command). So the app relies on the gradient alone: **it computes the combined resistance itself and changes only the gradient.** This is today's gearing mode B, which becomes the only mode, for every ride in simulation: free rides, workout steps, and routes, with virtual and physical gears.

With `k` the gear factor, `v_p` the wheel speed, `M` the trainer's assumed mass, and `w` the headwind (0 off a route):

```
s' = k · (m / M) · (s + crr) + k³ · cw · (v_p + w/k) · |v_p + w/k| / (M · g) − crr
```

| Field | Sent |
| ----- | ---- |
| Gradient | `s'`, limited to the trainer's range as today |
| Wind speed | 0 |
| Wind coefficient | 0 |
| Rolling resistance | `crr` from the settings, which does not change during a ride |

- The gradient depends on the speed, so it is recomputed and sent once per second, as mode B does today, and at once on a change of gear, gradient, or setting, within the limit of 4 per second. With no speed reading, `v_p` is 0.
- A headwind or a hard gear at high speed reaches the trainer's gradient limit sooner than a separate coefficient did. "Resistance limited" shows it. Route times are not affected.
- Mode A, the **Gearing mode** setting, and the mode shown by the calibration ride and the debug drawer are removed. A stored setting of mode A is ignored.

## The resistance check

The app warns when the rider and bike mass that explains the last 60 s of climbing is far from the settings (`massCheck.ts`). It compares the work done with the height climbed, at the speed the gear implies. This is what makes it able to notice that the trainer holds back resistance.

**It must not use the modelled speed.** The model derives the speed from the power and the mass in the settings, so the check would get the settings back and never warn. The changes are:

- Each second of the window holds the power, the **gear speed** (`k` × wheel speed), the profile gradient with difficulty, and the headwind.
- The work against air is `cw · (v_g + w) · |v_g + w| · v_g` with `v_g` the gear speed. Without this, a strong wind would cause false warnings or hide real ones.
- The height climbed and the distance use the gear speed, as today.
- The window, the 3 % threshold, the 0.7 and 1.4 limits, and the resets stay.

The gear speed is used by this check, the calibration ride, and the trainer commands, and is not shown or recorded on a route. On a route the warning adds that the route time is not affected.

## Display

- **Ride and climb view:** an arrow on the map for the wind direction with its speed in km/h, and next to the route numbers "Headwind 12 km/h" or "Tailwind 8 km/h".
- **Route picker, preview, and start dialog:** "Wind 18 km/h from W" for a route with wind. Nothing for a calm route.

## Time estimate

The estimate (FR-15) uses the headwind of each step. Its gradient summary becomes a summary by gradient band and headwind (in steps of 0.5 m/s), so that the list still needs no full route. A calm route has one headwind value and the same size as today. The 70 km/h limit replaces the 45 km/h limit, so the estimate and the ride agree. The floor of 3 km/h stays in the estimate only.

## Functional requirements

1. **FR-24 Wind and route speed**
   1. **FR-24.1 Wind import.** GPX extension and route file field, with validation and rejection as above.
   2. **FR-24.2 Wind storage.** The wind is kept in the library, export, built-in index, and the ride. It cannot be edited.
   3. **FR-24.3 Headwind.** A pure function gives the headwind at a distance on a route.
   4. **FR-24.4 Speed model.** A pure module computes the new speed and distance from the speed, power, gradient, headwind, settings, and elapsed time, with the rules above. No I/O and no clock.
   5. **FR-24.5 Route rides.** A route ride uses the model for speed and distance, with virtual and physical gears.
   6. **FR-24.6 Trainer commands.** Gradient only, as above, for all simulation rides. Gearing mode A and its setting are removed.
   7. **FR-24.7 Resistance check.** As in The resistance check.
   8. **FR-24.8 Display.** As above.
   9. **FR-24.9 Estimate.** Wind in the time estimate, within 1 % of the estimate from the 25 m steps.
   10. **FR-24.10 Coach folder.** The ride summary and `library.json` carry the wind. The coach skill says how to write the extension into a GPX file.
   11. **FR-24.11 Documentation.** README, user guide, and both coach skills where they describe speed, routes, and the estimate.

## Non-functional requirements

| Area | Requirement |
| ---- | ----------- |
| Cost | One model update takes under 1 ms. |
| Size | The code adds under 3 KB gzipped. No new dependency. |
| Code | TypeScript in strict mode. Model, headwind, and parsing are pure and unit-tested. |
| Privacy | No change. |

## Tests

Speed has been wrong before, so these tests are part of the feature. Expected values are written as numbers in the tests, computed independently of the code under test. Defaults: 75 kg rider, 10 kg bike, CdA 0.32, crr 0.004.

### Steady speed

After enough time at constant power, within 0.5 %:

| Power | Gradient | Headwind | Speed |
| ----- | -------- | -------- | ----- |
| 200 W | 0 % | 0 | 9.57 m/s (34.4 km/h) |
| 200 W | 8 % | 0 | 2.80 m/s (10.1 km/h) |
| 193 W | 8 % | 0 | 2.70 m/s (9.7 km/h), the Gotthard ride that showed 23 km/h |
| 250 W | 5 % | 0 | 5.02 m/s (18.1 km/h) |
| 200 W | 0 % | +5 m/s | 6.73 m/s (24.2 km/h) |
| 200 W | 0 % | −5 m/s | 12.94 m/s (46.6 km/h) |
| 0 W | −5 % | 0 | 14.13 m/s (50.9 km/h) |

### Physics

- [ ] From rest at 200 W on the flat, 99 % of the steady speed is reached after about 61 s and 484 m (within 5 %).
- [ ] **Energy balance:** over a ride with changing power, gradient, and wind, the work of the rider equals the change in kinetic energy plus the work against gravity, rolling, and air, within 0.5 %. The same holds for every 60 s window of a climb.
- [ ] The result is the same within 0.5 % for updates every 0.25, 1, and 3 s.
- [ ] From rest with 0 W: rolls on a descent and with a strong tailwind, stays on a climb and on the flat with a headwind. Speed is never negative, `NaN`, or infinite, also with 0 W, 2 000 W, −20 %, and +30 %.
- [ ] The 70 km/h limit holds. A dropped trainer adds no distance. A pause, then resume, starts at 0.

### Wind and parsing

- [ ] Headwind for a road heading north with wind from 0°, 90°, 180°, and 270°: full headwind, none, full tailwind, none. A loop has both signs.
- [ ] GPX with the extension on `trk` and `rte`, with another prefix, without it, with bad values, and with speed 0. A route file round trip keeps the wind.

### Ride and trainer, against the mock

- [ ] The same power on the same route gives the same time within 1 % in the lowest, middle, and highest gear, with physical gears, and with a trainer limited to 2.7 % gradient.
- [ ] A whole route ride matches the time of the model alone within 1 %, and the estimate within 3 % for a route of 30 minutes or more.
- [ ] Every simulation command has wind speed 0 and coefficient 0. Its gradient, calm, with a headwind, and with a tailwind, describes a force of `k` times the road force, within the field resolution, checked against numbers computed by hand.
- [ ] A change of wheel speed changes the gradient sent within a second, also on a free ride.
- [ ] Free rides and workouts record the same speed and distance as before.

### Resistance check

- [ ] A steady climb of 85 kg gives 85 kg back, calm, with a 5 m/s headwind, and with a 5 m/s tailwind.
- [ ] The existing tests stay, including the Gotthard case.
- [ ] End to end on a route, with a trainer limited to 2.7 %, the warning appears. This test fails if the check is fed the modelled speed.
- [ ] With a trainer that delivers the resistance, no warning appears, calm or windy.

## Acceptance on the trainer

- [ ] A climb at steady power shows a speed close to what a road calculator gives for the same numbers.
- [ ] A headwind and a tailwind are felt.
- [ ] With the gradient following the speed once per second, the resistance does not surge or oscillate when accelerating, in the lowest and highest gear.
- [ ] Shifting changes the feel and cadence, and not the speed at equal power.
- [ ] The speed does not feel disconnected from the legs on a climb, a crest, and a descent.

## Changes to other documents

When the feature lands: the [MVP PRD](FR-01%20MVP%20PRD.md) (the gearing model, FR-8.4, and mode A), the [climbs PRD](FR-11%20Climbs%20PRD.md) (physics-based speed is no longer out of scope, FR-11.5 position), the [route library PRD](FR-15%20Route%20library%20PRD.md) (wind and the descent limit), README, user guide, coach skills, `RELEASE_HISTORY.md`, `package.json` (MINOR), and the status line here.

## Open questions

- [ ] Is one gradient update per second enough, or should it go up to the limit of 4 while the speed changes quickly?
- [ ] Is 70 km/h the right top speed? A real rider would brake on a steep, twisting descent.
- [ ] The model uses the trainer's power reading once it arrives. Is its update rate and delay good enough, or does it need smoothing?
