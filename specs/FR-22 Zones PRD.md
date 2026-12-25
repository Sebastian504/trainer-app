# Zones – PRD

Dec 22, 2026 · @You

Extends the [ride fields PRD](FR-21%20Ride%20fields%20PRD.md) and the power profile of the [workout library PRD](FR-13%20Workout%20library%20PRD.md). Requirement IDs continue the numbering (FR-22, after FR-21 in the ride fields PRD).

**Status: implemented in 0.14 (FR-22.1 to FR-22.10). The tests on a phone and against Strava with a real ride are still to do.**

**Since FR-28** (0.21), threshold power takes the place of FTP and critical power: wherever this document says FTP or CP, the app uses and shows threshold power. See the [rider ability PRD](FR-28%20Rider%20ability%20PRD.md).

## Overview

The app shows watts and beats per minute, but not how hard they are for this rider. This feature adds power zones from the rider's FTP and heart rate zones from the maximum heart rate. The zone is marked on the tiles during the ride, and the time in each zone is shown after it. The number of zones and the default boundaries are those of Strava, so a ride reads the same in both places.

Goals:

- See the zone of the current effort without doing sums.
- See after a ride how the time was spread over the zones.
- Never require an FTP or a maximum heart rate before riding.

## Scope and non-goals

In scope:

- 7 power zones and 5 heart rate zones, with editable boundaries
- A maximum heart rate, entered by hand
- A zone mark on power and heart rate tiles, and on the workout target
- Time in zone in the ride dialog and the coach folder

Out of scope:

- Time in zone during the ride
- Another number of zones, or zones from threshold heart rate
- Alerts for leaving a zone, workout targets given as zones, and ERG controlled by heart rate
- Time in zone on the ride image, in the history graphs, in the `.fit` file, and in the Strava description
- Reading FTP or zones from Strava. The app has no account link.

## Zones

| Zone | Power, % of FTP | Heart rate, % of maximum | Color |
| --- | --- | --- | --- |
| Z1 | up to 55 | up to 65 | Light grey |
| Z2 | up to 75 | up to 81 | Blue |
| Z3 | up to 90 | up to 89 | Green |
| Z4 | up to 105 | up to 97 | Yellow |
| Z5 | up to 120 | above 97 | Orange |
| Z6 | up to 150 | | Red |
| Z7 | above 150 | | Purple |

## Functional requirements

1. **FR-22 Zones**
   1. **FR-22.1 Zones.** There are 7 power zones and 5 heart rate zones, with the default boundaries above. A boundary in watts or bpm is its percentage of the FTP or maximum heart rate, rounded to the nearest whole number. A value equal to a boundary belongs to the lower zone.
   2. **FR-22.2 Anchors.** Power zones use the FTP of the power profile (FR-13.8), whatever its source. Heart rate zones use the maximum heart rate, 100 to 230 bpm, which the rider enters. It is not estimated from age. Without its anchor, a kind of zone does not exist: no mark, no time in zone, and no prompt to set it up.
   3. **FR-22.3 Settings.** **☰ → Settings → Zones** shows the maximum heart rate, a link to the FTP in the power profile, and both tables with the boundaries in percent and in watts or bpm. The rider edits the percentages, which must rise from zone to zone, and can restore the defaults. A new FTP or maximum heart rate moves the watts and bpm with it. During a ride the dialog is read-only.
   4. **FR-22.4 A higher maximum.** When a ride holds a heart rate above the stored maximum for at least 5 s, the ride dialog offers to store it ("Maximum heart rate 187, yours is 183. Use 187?"). It is never changed without a click. With no maximum stored, nothing is offered.
   5. **FR-22.5 Zone mark.** A tile whose value is in W, W/kg, % of FTP, or bpm (FR-21) shows the zone of its value as a label, such as "Z4", and a row of boxes across its top, one per zone (7 for power, 5 for heart rate). The boxes up to the current zone are filled in its color, and the higher ones are grey. The one exception is **Power now** and **W/kg now**, which take their zone from the 3 s average, so that the mark does not flicker. Whole-ride figures (the ride averages and normalized power) have no mark, since they mix hard and easy riding. A tile showing "—" has no mark. The marks also show before the ride starts and in the climb view.
   6. **FR-22.6 Target zone.** Where the target power is shown, during a workout step that has one, its zone is shown beside it.
   7. **FR-22.7 Colors.** The zone colors are used only on the zone boxes and bars, never as a tile background or as the color of a value. They are their own set, apart from the meanings of green and purple and from the gradient scale in the style guide. The label and the number of filled boxes carry the zone, so color is never the only sign.
   8. **FR-22.8 Time in zone.** The ride dialog shows one bar per zone, for power and for heart rate, with the time in each. It counts the recorded per-second values, not the 3 s average. Power at 0 W counts in Z1. Seconds with no reading are not counted, and pauses are not part of the ride.
   9. **FR-22.9 Zones of a ride.** At Start, the ride stores the FTP, maximum heart rate, and boundaries in force, and its time in zone is always computed from these. A later change does not alter old rides. A ride without a stored anchor, including every ride from before this feature, shows no time in that kind of zone.
   10. **FR-22.10 Coach folder.** `profile.json` gains the maximum heart rate and the boundaries. A ride summary gains the time in each zone and the values it was computed with. The coach folder skill documents both.

## Behaviour details

- **Same zones as Strava.** The boundaries match Strava's defaults, but the zones agree only if the FTP and the maximum heart rate are the same in both. Strava may estimate the FTP by itself. The documentation says so.
- **No FTP, with a maximum heart rate** (or the reverse): the one kind of zone works, and the other is absent.
- **Workout FTP.** A workout ridden with an FTP other than the profile's does not change the zones.
- **Resumed ride.** It keeps the zones it started with.

## Non-functional requirements

| Area | Requirement |
| --- | --- |
| Readability | Text keeps a contrast of at least 7:1. The boxes and label fit the smallest field size (FR-21.9) without shrinking the value. |
| Privacy | Nothing leaves the device except through the coach folder the rider has chosen. |
| Compatibility | Rides and profiles from before this feature load unchanged. |
| Code | TypeScript in strict mode. Boundaries, the zone of a value, and time in zone are pure functions with unit tests. |

## Changes to other documents

- [Ride fields PRD](FR-21%20Ride%20fields%20PRD.md): zones add marks to the fields, not new fields.
- [Workout library PRD](FR-13%20Workout%20library%20PRD.md): zones are no longer out of scope.
- [MVP PRD](FR-01%20MVP%20PRD.md): FR-8.1 points here.
- [User guide](../docs/user-guide.md): the zones, the maximum heart rate, and how they relate to Strava.
- [Coach folder skill](../skills/trainer-coach-folder/SKILL.md): the new data (FR-22.10).
- [Style guide](styleguide.md): the zone colors.
- `RELEASE_HISTORY.md` and `package.json` (0.14) when the feature lands.

## Acceptance criteria and test plan

The feature is done when every item below passes in Chrome on Linux and on Android.

- [ ] With an FTP of 200 W, the zone boundaries are 110, 150, 180, 210, 240, and 300 W.
- [ ] With a maximum of 183 bpm, the zone boundaries are 119, 148, 163, and 178 bpm.
- [ ] With neither anchor set, the ride view and the ride dialog are as before this feature.
- [ ] The mark follows the effort and is absent on a "—" tile.
- [ ] Changing the FTP after a ride leaves that ride's time in zone unchanged.
- [ ] A ride above the stored maximum heart rate offers the new value, and a single spike does not.
- [ ] Every zone label and row of boxes is readable on a phone at the small field size.
- [ ] Unit tests pass.

Test plan:

1. Unit tests: boundaries and rounding, the zone of values on a boundary, time in zone with gaps and pauses, the zones stored with a ride, and the 5 s rule.
2. Mock-device tests: a workout against the mock trainer and strap, checking the marks and the ride dialog.
3. Screenshot check at phone and laptop sizes.
4. A real ride compared with Strava's zone times for the same file.

## Open questions

- [ ] Should the FTP and the maximum heart rate later sit in one rider profile, instead of the FTP in the power profile and the maximum in the zone settings?
- [ ] Power at a steady value on a boundary can still switch zones with the 3 s average. Is that enough smoothing on the real trainer?
