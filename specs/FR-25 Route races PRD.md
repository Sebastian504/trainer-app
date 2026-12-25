# Route races – PRD

Dec 23, 2026 · @You

Extends the [route library PRD](FR-15%20Route%20library%20PRD.md). It needs the [wind and route speed PRD](FR-24%20Wind%20and%20route%20speed%20PRD.md) (FR-24), which makes route times depend on power and not on the gear or the trainer. Requirement IDs continue the numbering (FR-25, after FR-24).

**Status: implemented in 0.17 (FR-25.1 to FR-25.8), tested with unit tests and the mock trainer only. The acceptance check on the trainer is still to do.** Choices made while building:

- The times are in an IndexedDB database of their own, `trainer-app-races` (`trainer-app-races-mock` for `?mock`).
- A ride during which a calibration ride ran does not count, as the calibration sets the gradient.
- A ride that was interrupted before this feature landed does not count, as its clock did not run.
- The preview is the expanded route row. The card on the overview map shows the best time only.
- The route-complete message has the table in a box of its own that scrolls, so that it does not push the ride off the screen.
- A gap of 100 seconds or more reads as minutes and seconds ("+2:10").
- A ride started from **Race** shows the score, the board, and the par ghost of the [par and scores PRD](FR-29%20Par,%20scores,%20and%20ghosts%20PRD.md) instead of this table and ghost.

## Overview

The rider races against their own times. Each route has a top 10, shown before and after the ride, and the fastest time rides along as a ghost.

Goals:

- Know the time to beat before starting.
- See during the ride whether you are ahead or behind, and by how much.
- See after the ride where it ranks.
- Compare only rides made under the same conditions.

## Scope and non-goals

In scope: the top 10 per route, the ghost, the gap, and deleting an entry.

Out of scope:

- Several riders or profiles
- Sharing, online leaderboards, and export or import of times
- More than one ghost, ghosts for sections, and split times
- Times from rides made before this feature

## Which rides count

A ride enters the table when all of these hold:

- It reaches the end of the route, having started at its start.
- The difficulty was 100 % the whole time.
- Nothing was skipped.

Virtual and physical gears share one table, as the gear does not affect the time (FR-24).

## The race time

Choosing a ride (**Load ride**) only sets it up: the rider gets ready and then presses **Start**. The clock starts at Start and stops when the rider crosses the end of the route, to 0.1 s. It runs in wall-clock time: pauses, auto-pauses, dropped connections, and a reload all count. Otherwise a rest in the middle of a climb would be free. The entry is saved at the finish, so it does not depend on Stop.

## Which table

A table belongs to a **course**: a fingerprint of the route's elevation, coordinates, step, and wind. The name and the library id are not part of it (ids of imported routes can be reused after a delete).

- The same road with another wind is another course.
- Deleting a route keeps its times. Importing the same file again brings them back.
- A built-in route that changes in a new version of the app starts a new table.

Each entry also carries the version of the speed model. FR-24 did not give the model a version number, so this feature adds one, starting at 1. If the model ever changes in a way that changes times, only entries of the current version are ranked, and the older ones are listed below as earlier times.

Changes of mass, CdA, or crr do **not** start a new table. Each entry shows the values it was ridden with.

## The table

The 10 fastest entries of the course, fastest first. Equal times rank by date, older first.

| Column | |
| ------ | - |
| Rank | |
| Time | "42:17.3" or "1:02:05.0" |
| Date | |
| Power | Average over the race time while moving, watts |
| W/kg | For the rider's mass at that ride |
| Heart rate | Average, if a strap was connected |
| Trainer | Its Bluetooth name. Both names if the trainer was changed during the ride |
| Setup | Rider and bike kg, CdA, crr |

On a narrow screen: rank, time, date, and W/kg; a tap shows the rest. A difference in setup to the current settings, or a trainer other than the connected one, is marked. All trainers share one table: the trainer does not change how power becomes speed, but each measures power a little differently, so the name is shown. Each entry can be deleted, after a confirmation.

**Before the ride:** in the expanded route row and the preview, and the best time in the start dialog ("Best 42:17 on Dec 23"). Without entries: "No times yet. Finish the route at 100 % without a skip."

**After the ride:** in the route-complete message and the post-ride dialog, with the new entry highlighted: "3rd of 7" or "New best, 24 s faster". An 11th-place ride is shown below the table and not kept. A ride that does not count says why.

## The ghost

The ghost replays the fastest entry of the course as it was at Start: where that ride was after the same race time, pauses included.

- **Marker:** a small ghost icon of the app's own design, on the elevation profile and on the map: a round-topped, half-transparent figure with two eyes, a cycling helmet, and one tail that trails back. It is drawn above the route and below the rider's marker.
- **Gap:** "−8 s" (ahead) or "+12 s" (behind): the rider's race time now less the ghost's race time at the same position. Green when ahead, red when behind; the sign carries the meaning without the colour.
- **Finish:** a ghost that has finished waits at the end.
- **No ghost:** without an entry, or when the ride already does not count (difficulty below 100 % or a skip). A note says why it left.
- The ghost can be switched off with **Ghost** in **☰ → Settings**, on by default. The gap goes with it.
- With reduced motion, the icon does not animate.

## Storage

Entries are kept in IndexedDB, in a store of their own, separate from the ride history (which keeps 30 rides, see [FR-27](FR-27%20Ride%20history%20PRD.md)). An entry holds the course, the date, the values of the table (including the trainer), the model version, and a trace: the route position in whole metres for every second of race time (about 20 KB per hour). The 10 best entries per course are kept.

The times are on this device only. Clearing the browser's data removes them. Rides in mock mode (`?mock`) have their own tables.

## Functional requirements

1. **FR-25 Route races**
   1. **FR-25.1 Course.** A pure function gives the fingerprint of a route.
   2. **FR-25.2 Race time.** The clock and the finish as above, restored after a reload.
   3. **FR-25.3 Eligibility.** A pure function says whether a ride counts, and if not, why.
   4. **FR-25.4 Store.** Add, list, delete, and trim to 10 per course. A failure to save never disturbs the ride and is reported.
   5. **FR-25.5 Table.** Before and after the ride, as above. The ride stores the trainer's name, which does not need a trainer profile (FR-26).
   6. **FR-25.6 Ghost.** Position and gap from a trace, marker, and setting.
   7. **FR-25.7 Coach folder.** The ride summary gets the race time and rank, or why the ride did not count.
   8. **FR-25.8 Documentation.** README, user guide, and the coach folder skill.

## Non-functional requirements

| Area | Requirement |
| ---- | ----------- |
| Smoothness | The ghost glides like the rider's marker. |
| Accessibility | The table is a real table. The gap is read as "8 seconds ahead". Targets are at least 44 px. |
| Size | The code adds under 6 KB gzipped. |
| Privacy | Nothing leaves the device. |
| Code | TypeScript in strict mode. Course, eligibility, ranking, ghost position, and gap are pure and unit-tested. |

## Acceptance criteria and test plan

- [x] The fingerprint is the same for the same file imported twice and differs for another wind, elevation, or path.
- [x] A ride with a skip, with difficulty below 100 % at any time, or without reaching the end does not enter, and says why.
- [x] A pause of 60 s makes the time 60 s longer.
- [x] A reload in mid-ride keeps the clock, the trace, and the ghost.
- [x] The finish time is right to 0.1 s for updates that straddle the end.
- [x] Ranking: order, ties, an 11th entry, and deletion of the best.
- [x] Ghost position and gap for ahead, behind, before the start, and after its finish.
- [x] Against the mock: ride a route twice with more power the second time; the second ride sees the ghost, finishes ahead, and tops the table.
- [ ] On the trainer: the ghost and the gap are readable from the bike in the ride view and the climb view, on a laptop and a phone.

## Changes to other documents

When the feature lands: the [route library PRD](FR-15%20Route%20library%20PRD.md) (the expanded row has the table), README, user guide, coach skill, `RELEASE_HISTORY.md`, `package.json` (MINOR), and the status line here.

## Open questions and future work

Open questions:

- [x] Should the clock start at Start instead of at the first movement? **At Start.** So that preparing costs no time, Start is now a step of its own after **Load ride** (before, choosing a ride started it).
- [ ] Is a rolling start fair? Every ride starts from rest, so the current rule is the same for all.

Future work: export and import of times, several riders, a choice of which entry to race, and split times on climbs.
