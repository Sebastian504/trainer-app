# Workout library – PRD

**Since FR-28** (0.21), threshold power takes the place of FTP and critical power: wherever this document says FTP or CP, the app uses and shows threshold power. See the [rider ability PRD](FR-28%20Rider%20ability%20PRD.md).

Dec 20, 2026 · @You

Extends the [structured workouts PRD](FR-10%20Structured%20workouts%20PRD.md), which gave the app a workout format, an engine, and a small library of five workouts in a flat list. Requirement IDs continue the numbering (FR-13, after FR-12 in the [handlebar shifter PRD](FR-12%20Handlebar%20shifter%20PRD.md)). The coach folder that carries `library.json`, `profile.json`, and the coach skill is described in the [coach folder PRD](FR-14%20Coach%20folder%20PRD.md) (FR-14).

## Overview

The library is too small to be useful and too plain to grow. It holds an FTP test, one generic interval workout, and three critical power tests that differ only in one number. The picker is a flat list with a Preview, Select, and Delete button per row. Every workout asks for FTP again in its own dialog, and nothing helps a rider who does not know their FTP. Most future workouts will arrive from outside: riders import files, and a coach (human or AI) drops them into the coach folder. A list that works for five workouts written by one person will not work for forty written by many.

This feature does five things:

1. **A better set of built-in workouts**, covering eight types of training, using parameters so that one file replaces several variants, plus workouts that need no power numbers at all.
2. **A type for every workout**, so the library can be organized, and so files written by others are classified the same way.
3. **A picker that scales**: filter by type and duration, search, thumbnails, favorites, and recents.
4. **A power profile**: the rider's FTP, critical power (CP), and W′, stored once, always visible in a settings-style dialog, editable by hand (for tests done elsewhere), and used to pre-fill every workout that needs them. Riders who do not know their FTP get ways to find a reasonable value without a test.
5. **Tests that take several rides.** The CP test needs three separate maximal efforts. The app tracks which are done, tells the rider which one is next, and computes CP and W′ when the right combination exists.

Three small additions to the workout format make this possible: ramp segments, per-segment notes, and parameter sources.

The app's difference from other trainer apps is virtual gearing. The built-in set therefore includes workouts that are ridden in simulation mode, with gears and gradient, as first-class members of the library, not only ERG workouts.

Goals:

- Find a suitable workout in a few taps, from a library of 50 or more, on a phone.
- Cover the common training types with a well-chosen built-in set that works for any rider, because every power comes from the rider's own numbers.
- Never require a test ride before the rider can ride: every workout starts without an FTP, and many workouts need none.
- See the current FTP and CP at a glance, and change them in two taps.
- Guide a multi-ride test to a valid result, without trusting the rider to remember the protocol.
- Classify workouts from any source (built-in, imported, coach folder) the same way.
- Keep the format backward compatible: every workout that works today keeps working.
- Stay a static page: no network, no accounts, no new dependencies.

## Scope and non-goals

In scope:

- Eight workout types, and an optional `category` field in the workout format
- Ramp segments, a per-segment `note`, a `gradient` on simulation `steady` segments, and parameter sources
- A power profile (FTP, CP, W′) with its dialog, hand entry, and "Set as my …" steps after a test
- Estimating FTP without a test: by fitness level, and from recorded rides
- A ramp test estimate, and a CP test series with progress, guidance, and an estimate
- A revised built-in set of about 17 workouts, including two by-feel workouts
- Stable ids for built-in workouts
- A picker with type chips, duration buckets, search, thumbnails, favorites, and recents
- Updates to `library.json`, `profile.json`, the coach skill, and the format documentation

Out of scope:

- Training plans, calendars, and "suggest today's workout"
- An in-app workout editor, `.zwo` import, nested repeats, and audio cues
- Cadence targets as a controlled quantity (a note can suggest a cadence, the app does not check it)
- A gradient that comes from a parameter
- Adjusting the intensity during a ride (see open questions)
- Showing zones (since come with [FR-22](FR-22%20Zones%20PRD.md)), intensity factor, training-load scores, or the W′ balance in the app (the balance has since come with [FR-21](FR-21%20Ride%20fields%20PRD.md)) (the coach folder's ride summaries already carry normalised power, intensity factor, and TSS, from the stored FTP)
- Test series other than CP
- Sharing workouts between devices other than through files and the coach folder

## Workout types

Every workout has at most one type. The type describes its training purpose, not its length or its control mode.

| Type (`category`) | Label | Purpose |
| --- | --- | --- |
| `test` | Test | Measure something: FTP, critical power |
| `recovery` | Recovery | Easy riding to recover |
| `endurance` | Endurance | Long, steady, below tempo |
| `tempo` | Tempo and sweet spot | Sustained, comfortably hard blocks |
| `threshold` | Threshold | Blocks at or around FTP |
| `vo2max` | VO2max | Hard intervals of 30 s to 5 min |
| `sprint` | Sprint | Very short, all-out efforts |
| `strength` | Strength and climbing | Low cadence, big gears, and gradient, ridden in simulation mode |

The order above is the display order. A workout with no `category`, or one the app does not know, is shown under **Other**, so a coach using a newer list never gets a file rejected. Duration, control mode (ERG, free, or mixed), and whether the workout needs the rider's numbers are derived from the file and are not fields.

## Built-in workouts

Powers come from parameters that take their value from the rider's power profile (FR-13.10), so the same file fits any rider. Percentages and lengths below are the starting defaults, checked on the trainer before release (see open questions). Control is ERG unless stated. In every built-in, the file's `default` for an FTP or CP parameter is 150 W: with no profile yet, the workout errs on the easy side.

| Workout | Type | Parameters (default) | Shape |
| --- | --- | --- | --- |
| FTP test 20 min | Test | FTP | Existing: warm-up, three openers, 20 min `max` with `ftpEstimate`, cool-down. FTP sets only the warm-up. |
| Ramp test | Test | Start power (40% of FTP), ramp rate in W per minute (8% of FTP per minute), longest ramp in minutes (25) | 5 min warm-up, then a ramp that the rider leaves with Skip when they cannot hold the target, then a cool-down. With no FTP the defaults are 100 W and 20 W per minute. Estimate: 75% of the best minute (FR-13.12). |
| Critical power test | Test | FTP, effort length (suggested by the app, 2 to 20 min) | Warm-up, one all-out `max` effort with `cpEffort`, cool-down. One file for the three efforts of the series (FR-13.13). |
| Easy spin | Recovery | FTP, minutes (30) | One block at 45%. |
| Endurance ride | Endurance | FTP, minutes (60) | Ramped warm-up, then one block at 65%, then a cool-down. |
| Endurance by feel | Endurance | Minutes (60) | Free riding with notes: "You can talk in full sentences." No powers, no FTP needed. |
| Tempo ride | Tempo and sweet spot | FTP, block minutes (30) | Warm-up, one block at 80%, cool-down. |
| Sweet spot blocks | Tempo and sweet spot | FTP, blocks (3), block minutes (12) | Warm-up, blocks at 90% with 5 min at 50% between, cool-down. |
| Threshold blocks | Threshold | FTP, blocks (2), block minutes (20) | Warm-up, blocks at 98%, 5 min recovery, cool-down. |
| Over-unders | Threshold | FTP, repeats (8) | Warm-up, then 2 min at 92% and 1 min at 105% repeated, cool-down. |
| VO2max intervals | VO2max | FTP, repeats (5), minutes (3), rest minutes (3) | Warm-up, hard at 120%, rest at 50%, cool-down. Setting 4 × 4 gives the usual 4 × 4. Replaces "Intervals". |
| 30/30 intervals | VO2max | FTP, repeats (15) | Warm-up, 30 s at 130% and 30 s at 50%, cool-down. |
| CP intervals | VO2max | CP, repeats (5), minutes (4) | Warm-up at 55% of CP, hard at 108% of CP, rest at 50%, cool-down. |
| Intervals by feel | VO2max | Repeats (5), minutes (3) | Free riding with notes: "Hard, about 8 out of 10: you can say a few words" and "Easy, 3 out of 10". No FTP needed. |
| Sprints | Sprint | FTP, repeats (8) | Warm-up, then 10 s `max` in simulation and 4 min easy at 45% in ERG, cool-down. The rider shifts into the sprint. |
| Big-gear strength | Strength and climbing | FTP, repeats (5) | Simulation `steady` blocks of 5 min with target 85% shown, and a note asking for 50 to 60 rpm in a hard gear. Easy ERG between. |
| Climb repeats | Strength and climbing | FTP, repeats (4), minutes (8) | Simulation `steady` blocks at a 6% gradient with target 88% shown, easy descent between at 0%. |

Existing imported workouts are not touched. The three critical power files and "Intervals" are removed from the built-in set because the entries above replace them.

## Format changes

All changes are optional additions. A file that is valid today stays valid and behaves the same.

| Addition | Meaning |
| --- | --- |
| `category` | Top level, one of the type ids above. Anything else is read as no category and shown under Other. |
| `note` | On any segment. Short text shown in the step display, up to 120 characters. |
| `gradient` on `steady` | Percent, used when the segment's control is `sim`. Same behaviour as on `free` (FR-10.7). |
| `ramp` segment | `seconds`, `from` (watts), and exactly one of `to` (watts) or `perMinute` (watts gained per minute, a whole number of 1 or more). Each of these may be a number or a parameter reference with a factor. Optional `control` (`erg` by default or `sim`), `name`, `note`, and `ftpEstimate`. The target moves in a straight line. May be placed inside a `repeat`. |
| `cpEffort` on `max` | Boolean. The effort feeds the critical power series (FR-13.13). At most one per workout. |
| `source` on a parameter | Where the pre-filled value comes from: `"ftp"`, `"cp"`, or `"wprime"` (the rider's power profile, FR-13.10), or `"cpNextEffort"` (the length in minutes of the next CP effort to ride, FR-13.13). `default` stays required: it is used when the profile has no value. |
| `scale` on a parameter | With `source` `ftp`, `cp`, or `wprime`: the pre-filled value is the profile value multiplied by `scale` (greater than 0, default 1), rounded to the parameter's `step`. The ramp test uses it to start at 40% of FTP. |

Validation extends the existing rules:

- `from`, `to`, and the end of a `perMinute` ramp must be whole watts from 1 to 2000 after resolution. `from` and `to` must differ, because a ramp that does not move is a `steady`.
- A ramp's `seconds` follow the existing limits.
- `note` is text of at most 120 characters.
- `source` must be one of the four values, and `scale` is only allowed with the first three.
- A `cpEffort` step must last from 2 to 20 minutes after resolution. The parameter dialog shows this as an error next to the effort length, like any other out-of-range value.

Unknown fields are still ignored.

## Power profile

The app keeps three numbers for the rider, each optional, each with a date and a source:

| Number | Unit | Used for | Sources |
| --- | --- | --- | --- |
| FTP | W | Most workouts | `tested` (an FTP or ramp test ridden in the app), `entered` (typed by the rider), `estimated` (FR-13.11) |
| CP | W | CP workouts | `tested` (computed from efforts, FR-13.13), `entered` |
| W′ | kJ | Shown, and written to `profile.json` for the coach | same as CP |

**The Power profile dialog** is a settings-style dialog, opened from the ☰ menu, from the workout picker, and from the parameter dialog. The menu entry carries the value, for example "Power profile · FTP 245 W", or "Power profile · set your FTP" when there is none, so the FTP is visible without opening anything. The dialog shows:

- **FTP**: the value, its source and date ("tested 12 Oct"), and buttons to change it and to clear it. Changing it by hand is how a rider records an FTP found by a test elsewhere, and the source becomes `entered`.
- **Critical power**: CP and W′ with the same information and the same buttons, a progress list of the CP test series (FR-13.13) with a button to ride the next test, and a way to add an effort ridden elsewhere.
- **"I don't know my FTP"**, shown while there is no FTP, and always available as a link: the two ways to find a value without a test (FR-13.11).
- A line of help: what the numbers are used for, and that they can be changed any time.

Today the app saves a tested FTP silently when an FTP test finishes. That changes here: a test that quietly rewrites every workout's targets is a risk when the test was paced badly. The result cards now ask (FR-13.12). The existing stored FTP is read as a tested FTP, so nobody loses theirs.

## Riders who do not know their FTP

Most riders do not know their FTP, even roughly, and many will never ride a test. Nothing in the app depends on a test:

- **No gate.** The library never asks for an FTP before showing or starting anything, and the app does not ask on first launch.
- **Easy defaults.** With no FTP, workouts that need one are pre-filled with 150 W, which is easy for nearly everyone, and the parameter dialog says so and links to the Power profile.
- **By-feel workouts.** Two built-ins use no powers at all (Endurance by feel, Intervals by feel). A chip in the picker, "No FTP needed", lists every workout without power parameters.
- **Estimate by level.** The rider picks the description that fits (table below), and the app multiplies by the rider mass from the settings. The result is rounded to 5 W and stored with the source `estimated`. It is shown as "rough estimate" until replaced.
- **Estimate from rides.** After any ride with at least 20 minutes of power data, the app offers an FTP of 95% of the best 20 minute average power if that is higher than the current FTP (or there is none). It never offers a lower number, because an easy ride says nothing about FTP. The rider confirms, and the source is `estimated`.
- **Tests, when wanted.** The ramp test is the lowest-effort test (about 15 to 20 minutes) and its description says so.

| Level | W/kg |
| --- | --- |
| New to cycling | 1.5 |
| Casual rider | 2.0 |
| Regular rider | 2.5 |
| Fit rider | 3.0 |
| Very fit, club racer | 3.5 |
| Competitive racer | 4.0 |

## Tests that take several rides

A critical power estimate needs maximal efforts of different lengths, ridden when rested, normally on different days. The app owns the protocol so the rider does not have to.

**Efforts.** A CP effort has a length, an average power, and a date. It is one of three **bands**: short (2 to 4 min), medium (5 to 9 min), or long (10 to 20 min). The classic protocol is 3, 7, and 12 minutes.

**The series.** The app keeps the efforts on the device (not in the ride history, which rolls over). For each band it uses the newest effort, as long as that effort is no more than 42 days older than the newest effort in the set. An older one is shown as expired and counts as missing.

**The estimate.** With a short and a long effort, the app can estimate. With all three, the estimate is complete, and a two-effort estimate is labelled provisional. It uses the work-time model: work (average power × seconds) against time is a straight line, whose slope is CP and whose intercept is W′. Two efforts give the line exactly. Three give the least-squares line.

**Guidance.** The CP test's effort length is pre-filled with the next missing band, in this order: short (3 min), long (12 min), medium (7 min). After 3 and 12 there is an estimate, and the 7 minute effort improves it. The parameter dialog shows the progress ("1 of 3 done: 3 min on 20 Dec ✓, 12 min, 7 min") and says why the order matters. If the rider changes the length to a band that is already done, the dialog says that the earlier effort will be replaced. If another effort of the series was ridden in the last 24 hours, the dialog says to ride on a different day, or after at least 30 minutes of easy riding if the rider cannot. It does not block.

**Checks.** An effort counts only if it ran its full length and at least 90% of its seconds have a power reading. A set is refused with an explanation if the powers do not fall with duration (an effort in a shorter band was probably not maximal; the card names the shorter effort of the pair that breaks the order and asks to redo it), or if CP is outside 40 to 600 W, or W′ outside 2 to 50 kJ.

## Browsing the library

The picker opens on a list sorted by type (in the order above), then by duration. Above the list, a line shows the rider's FTP ("FTP 245 W, tested 12 Oct · Change") or, with none, a short invitation to set it up or try the by-feel workouts. Then:

- A **search** box matching name and description.
- **Type chips**, one row that scrolls sideways on a narrow screen, with a count on each. One type at a time, plus "All" and a star chip for favorites.
- **Duration chips**: up to 30 min, 30 to 60 min, 60 to 90 min, over 90 min. A workout's duration is the one it has with its default parameter values.
- A **"No FTP needed"** chip.
- A "Clear filters" button and a result count, for example "6 of 23 workouts".

Each row shows a small target graph, the name, the duration, a type label, a badge for ERG, free, or mixed, and a star. Tapping a row opens it: description, a larger graph, and the buttons Select and, for the rider's own workouts, Delete. A **Recent** section of up to three workouts the rider rode most recently (not counting favorites) shows above the list while no filter is active. Favorites sit at the top.

## Functional requirements

1. **FR-13 Workout library**
   1. **FR-13.1 Type.** The parser reads the optional `category` field (see Format changes). The library entry carries the type, or "other". The coach folder, the import box, and the built-in files all go through the same parser, so a type means the same everywhere.
   2. **FR-13.2 Derived facts.** For each entry the library computes, once per change of the library and not once per render: duration with default parameter values, control mode (`erg` if every step is ERG, `sim` if none is, otherwise `mixed`), and whether it has any parameter with a `source` (it "needs the rider's numbers"). An entry that fails to plan with its defaults is still listed, with no duration, and is marked as needing attention.
   3. **FR-13.3 Stable ids.** A built-in workout's id is `builtin:` followed by its file name without the extension and without a leading `NN-` ordering prefix, for example `builtin:sweet-spot-blocks`. The previous ids (`builtin:1` and so on) depended on file order and would point at different workouts after this change. Parameter values saved under an old built-in id are dropped, not carried over. Ids of the rider's own workouts (`user:<n>`) are unchanged.
   4. **FR-13.4 Format.** The parser, the resolver, and the plan accept the additions in Format changes, with the validation described there. A workout without the new fields parses and plans exactly as before. The existing tests keep passing unchanged.
   5. **FR-13.5 Ramp in the engine.** A ramp is one step with a start target and an end target. In an ERG ramp, the target is recomputed every second, rounded to whole watts, and sent when the rounded value changed, so at most once per second (inside the 4 commands per second limit of FR-10.6), with the 5 s keep-alive and the trainer's power range limit applied as for a `steady` step. In a `sim` ramp the current target is shown only. The step display shows the current target and the end target. The target graph draws a slope. The next-step preview reads "from to W". A ramp is one lap in the .fit file and skip works as for any step.
   6. **FR-13.6 Notes.** A segment's `note` appears under the step name in the step display and is part of the next-step preview. It has no effect on control.
   7. **FR-13.7 Gradient on `steady`.** In a `steady` step with `control: "sim"`, a `gradient` sets the base gradient on entry exactly as it does for `free` (FR-10.7).
   8. **FR-13.8 Power profile data.** One stored record holds FTP, CP, and W′ (each optional, with source and date) and the list of CP efforts (FR-13.13). The existing `trainer-app.ftp` value is migrated on first read as a tested FTP. Values are limited to FTP 40 to 600 W, CP 40 to 600 W, W′ 2 to 50 kJ. The record is written to `profile.json` in the coach folder, with sources, dates, and the efforts.
   9. **FR-13.9 Power profile dialog.** As described in Power profile. It is reachable in at most two taps from the start screen and from the workout picker, and its menu entry shows the current FTP. Editing a number takes one field and one Save, and Clear asks for confirmation. A value outside the limits in FR-13.8 is refused next to the field. The dialog works before any device is connected. During a ride it is read-only.
   10. **FR-13.10 Parameter sources.** A parameter with a `source` is pre-filled, in this order: the profile value (times `scale`), else the value last used for this workout, else the file's `default`. The profile therefore wins over a stored last-used value, so a new FTP reaches every workout. The pre-filled value is rounded to the parameter's `step` and limited to its `min` and `max`. The rider can still change it in the dialog for this ride. Next to such a field the dialog shows where the value comes from ("your FTP, tested 12 Oct"; "your FTP, rough estimate"; or, with none, "no FTP set, easy example value · Set up FTP"). A tested or entered number older than 8 weeks adds "consider retesting". The `cpNextEffort` source follows FR-13.13.
   11. **FR-13.11 FTP without a test.** The "I don't know my FTP" flow offers the level table and the rider mass (shown, and editable, from the settings), and shows the resulting number before it is stored. The from-rides offer is made once, on the result of the ride that raised it, as a card with "Set as my FTP" and "Not now". Neither stores anything without the rider's choice. An estimated FTP is replaced by any test result or hand entry.
   12. **FR-13.12 Result cards.** The result cards of an FTP test (FR-10.13), a ramp test, and a CP effort ask the rider before storing anything: **Set as my FTP** (or CP) and **Keep my current value**, and the card is not dismissed until one is chosen. With no previous value, the options are "Set as my FTP" and "Close". A `ramp` step with `ftpEstimate` ends at its planned time or when the rider skips it. Its card shows the best average power over any 60 consecutive seconds of the step, and the estimate, 75% of that, rounded to whole watts. If the step ran less than 120 s in total, the card says there is no estimate. On a `max` step, `ftpEstimate` keeps its existing meaning: 95% of the average.
   13. **FR-13.13 CP test series.**
       - **Recording.** A completed `cpEffort` step that passes the checks stores an effort (length, average power, date, source `ride`). An incomplete one stores nothing, and its card says why. The result card of a `cpEffort` shows the effort, the state of the series, and, if an estimate is possible, CP and W′ with "Set as my critical power" and "Keep my current value" (FR-13.12).
       - **Guidance.** The `cpNextEffort` parameter is pre-filled with the next missing band (3, 12, then 7 min) and, once all three are present and valid, with the band of the oldest effort, so the rider refreshes the series in turn. The parameter dialog and the Power profile dialog show the series (Tests that take several rides), the notice about riding on a different day, and the replacement notice.
       - **Estimate and checks.** As in Tests that take several rides, including expiry after 42 days, provisional versus complete, and the refusal rules with a message that names the effort to redo.
       - **Efforts from elsewhere.** The Power profile dialog adds an effort from another app: length in whole minutes (2 to 20), average power, and date. Its source is `entered`, it takes part in the series like any other, and it can be deleted.
       - **Managing.** The Power profile dialog lists the efforts with date, length, power, and a delete button, and "Start the series again", which asks for confirmation. A stored CP and W′ stay until changed, even when the efforts expire or are deleted.
   14. **FR-13.14 Built-in set.** The built-in files in `workouts/` are those in Built-in workouts, each with `category`, a description, and, where it needs the rider's numbers, parameters with a `source`, each passing the existing validation including the min and max checks. A test fails the build if any built-in does not parse, has no category, or has no description.
   15. **FR-13.15 Picker.** The picker offers the FTP line, search, type chips with counts, duration chips, the "No FTP needed" chip, "Clear filters", and a result count, with the behaviour described in Browsing the library. Filters combine with AND. Chips are real buttons with `aria-pressed`. The filter state stays while the picker is closed and reopened in the same session, and starts empty after a reload. An empty result says so and offers "Clear filters".
   16. **FR-13.16 Rows.** Each row has a thumbnail graph, name, duration, type label, control badge, and a favorite star. Tapping the row expands it (see Browsing the library). Only one row is expanded at a time. The row actions are reachable by touch with targets of at least 44 px.
   17. **FR-13.17 Favorites and recents.** The star toggles a favorite, stored on the device as a list of ids. The rider's last-ridden time per workout id is stored when a workout ride starts. Favorites and Recent are shown as in Browsing the library, and a row shows "ridden 3 days ago" when it has a last-ridden time. Deleting a workout removes its favorite, its last-ridden time, and its saved parameter values.
   18. **FR-13.18 Import and the coach folder.** Imported and coach-folder workouts are classified like any other. The Add dialog shows the type found, or "Other". `library.json` (written to the coach folder, see the [coach folder PRD](FR-14%20Coach%20folder%20PRD.md)) lists for each entry: id, name, type, duration with default values, control mode, whether it needs the rider's numbers, and whether it is built-in.
   19. **FR-13.19 Documentation and skill.** `docs/workout-format.md`, the structured workouts PRD's format section (by a link to this PRD, not a copy), and `skills/trainer-coach-folder/SKILL.md` describe `category`, `note`, `ramp`, `gradient` on `steady`, `cpEffort`, `source`, and `scale`. They tell the coach to give every workout a `category`, to use the profile parameters instead of fixed watts, to read `library.json` before adding a workout (to avoid near duplicates), and how to read FTP, CP, W′, and the efforts in `profile.json`. The skill's section on critical power, which describes three separate test files, is rewritten for the single CP test and the series (FR-13.13), and the app rewrites `SKILL.md` in an existing folder when its content changes (a known gap in the coach folder PRD). They also tell the coach that W′ is for sizing efforts above CP (a constant effort of t seconds can use CP + W′ ÷ t watts), which the coach computes and writes as fixed watts, since a file cannot add two parameters.

## Behaviour details

- **No profile yet.** Everything works. FTP-sourced fields show 150 W with the hint, the by-feel workouts need nothing, and the library does not nag.
- **The profile changes between rides.** A change applies to the next workout the rider picks. A ride in progress keeps the values it started with (FR-10.14).
- **Estimated numbers.** An estimated FTP is used like any other, labelled "rough estimate" wherever it is shown, and replaced by the first test result or hand entry.
- **Same-day efforts.** Efforts of the series ridden on the same day are accepted and stored. The result card notes that the estimate is less reliable when efforts were not rested.
- **Type is not intent.** The type describes the workout, so a long easy ride is under Endurance and a short one under Recovery. The duration chips are what separate them by time.
- **Order inside a type.** Duration ascending, then name, so the short options come first on a phone.
- **A ramp that reaches a limit.** A ramp's end target above the trainer's supported power is clamped, as for a `steady` step. The step continues.

## Non-functional requirements

| Area | Requirement |
| --- | --- |
| Scale | The picker stays smooth with 200 entries. Derived facts are cached (FR-13.2) and thumbnails are plain SVG, drawn once per entry and reused. |
| Phone use | Everything in the picker and the Power profile dialog works at 360 px wide and with one hand. No hover-only actions. |
| Accessibility | Chips and stars have text names and states. The list is a list. Focus returns to the row after expanding. Every number in the dialog has a visible label and unit. |
| Privacy | No change. The profile, efforts, favorites, and recents stay on the device and, if the rider shares one, in their own coach folder. |
| Offline | No change. Built-in workouts are part of the page. |
| Bundle | Adds under 20 KB gzipped, mostly built-in JSON. No new dependencies. |
| Code | TypeScript in strict mode. Parsing, ramp resolution, the profile rules, the CP fit and its checks, filtering, and sorting are pure and unit-tested. |

## Acceptance criteria and test plan

Done when every item below passes on the real trainer in Chrome on Linux and on Android.

- [ ] With the built-in set only, the type chips show eight types with counts, and each chip lists the expected workouts.
- [ ] With 60 imported test workouts, search, a type chip, and a duration chip each narrow the list correctly, together they combine, and "Clear filters" restores it.
- [ ] A file with an unknown `category` imports and appears under Other. A file without any new field works as before.
- [ ] The ☰ menu shows the FTP, or invites setting it, and the dialog opens in one more tap. A hand-entered FTP is shown with its source and date, and a value outside the limits is refused.
- [ ] With no FTP, a new rider can start any workout without opening the Power profile. FTP-sourced fields show 150 W and the hint, and the "No FTP needed" chip lists exactly the workouts without power parameters.
- [ ] The level estimate gives the table value times the rider mass, rounded to 5 W, stored as `estimated`. A test result or hand entry replaces it.
- [ ] After a 30 minute ride with a best 20 minute average of 200 W and no FTP, the app offers 190 W. After a ride with a lower 20 minute average than the current FTP, it offers nothing.
- [ ] After setting the FTP to 250 W, every FTP-sourced parameter in every workout pre-fills 250 W, even for workouts ridden before with another value. The ramp test pre-fills 100 W and 20 W per minute.
- [ ] A ramp in ERG moves the trainer's power smoothly, within ±5% of the line, in 1 W steps at most once per second.
- [ ] The ramp test can be left with Skip, shows the best minute and the 75% estimate, and "Set as my FTP" stores it. "Keep my current value" does not.
- [ ] The CP test pre-fills 3 min first, then 12 min, then 7 min. After the first two efforts there is a provisional estimate, after the third a complete one, and both match a hand calculation of the same data.
- [ ] An effort that is cut short, or has under 90% power readings, is not stored and says why. A set whose powers do not fall with duration is refused, and the message names the effort to redo.
- [ ] An effort entered from another app joins the series. An effort older than 42 days counts as missing. Deleting efforts does not change a stored CP.
- [ ] Starting a second effort within 24 hours of the first shows the notice and still allows it.
- [ ] A recorded ride from before this change still opens, recovers, and exports.
- [ ] Favorites and last-ridden times survive a reload, and deleting a workout removes them.
- [ ] A reload during a ramp step restores the right position and the ERG target.
- [ ] The .fit file has one lap per ramp, and decodes without errors.
- [ ] The big-gear strength and climb repeat workouts hold the gradient in `steady` simulation steps and show the target.
- [ ] `library.json` and `profile.json` carry the new fields, and the skill's examples validate.
- [ ] Unit tests pass, and a whole new workout (ramp test) runs against the mock trainer.

Test plan:

1. Unit tests: `category`, `note`, `source`, `scale`, and `cpEffort` parsing and validation, ramp validation (equal ends, out of range, `perMinute`, parameter references, inside a repeat), ramp target by second, the best 60 s average with gaps in the data, the 120 s minimum, parameter prefill precedence (profile, then last used, then default) with `scale`, rounding to step, and the min and max, profile migration from the old FTP key, limits, the level estimate, the 20 minute best-power search (with gaps, short rides, and ties), stable id derivation, migration of old built-in values, derived facts, filtering and sorting (including Other and empty results), favorites and recents bookkeeping, and the built-in set test in FR-13.14.
2. CP series tests with fixed numbers: bands at their edges (2, 4, 5, 9, 10, and 20 min), newest effort per band, expiry at 42 days, provisional and complete estimates against hand-computed values, least squares with three efforts, monotonic check and the named effort, CP and W′ limits, the 90% power-reading rule, the next-effort order in every state, and the 24 hour notice.
3. Mock-device tests: a ramp against the mock's target-power mode, including a reload and a dropped connection, the FTP flow from a test to the stored FTP, and a full CP series across three simulated days.
4. A hand check of a full ramp test, one VO2max workout, one sweet spot workout, one climbing workout, and one CP effort on the trainer, with a Strava upload for the laps.

## Relationship to other features

- **Structured workouts (FR-10).** This PRD extends its format and its result card, and replaces its note that FTP is not stored. The engine, the laps, and recovery are unchanged except for the ramp.
- **Climbs (FR-11).** The climbing workouts use a fixed gradient. A workout and a route do not combine (as the climbs PRD says), so a rider who wants a real climb picks a route instead.
- **Coach folder.** The coach is the main source of new workouts. This feature gives it a type to assign, a library list to check for duplicates, and the rider's FTP, CP, W′, and test efforts to build on.
- **Settings.** The rider mass setting feeds the level estimate. The FTP is not a setting: it lives in the Power profile, so that it carries a source and a date.
- **Handlebar shifter (FR-12).** None. The picker is used before the ride, not on the bike.

## Open questions and future work

Open questions:

- [ ] The percentages and lengths in the built-in table are textbook starting points. Each needs one ride on the trainer to check that it feels like its type, especially the sprint and strength workouts.
- [ ] The level table (W/kg values) is a rough guide. Is it acceptable to show it without a disclaimer beyond "rough estimate"?
- [ ] Riders with an estimated FTP will often find it too high or too low. Should this PRD include an intensity adjustment during an ERG workout (for example plus and minus 5% keys and buttons, applying to every target for the rest of the ride)? It is the natural safety net for rough numbers, and the structured workouts PRD lists it as future work. It touches the engine, the ride view, and the handlebar buttons, so it is left out here.
- [ ] Should a tested CP pre-fill FTP when there is no FTP (CP is usually a little above FTP), or stay separate? It stays separate here.
- [ ] Should the 8 week "consider retesting" hint and the 42 day series expiry be settings? They are fixed here.

Future work, after this feature:

- Intensity adjustment during a workout (see above), and showing "percent of FTP" next to every target
- Target graphs coloured by percent of FTP, so intensity can be seen at a glance in the picker
- Further test series (for example a 5 and 20 minute pair) using the same machinery
- A gradient taken from a parameter, so one climbing workout fits any climb
- Nested repeats (sets of intervals)
- Suggestions: "a workout for the time you have", and later a simple plan
- Tags beyond the single type, if the eight types turn out to be too coarse
