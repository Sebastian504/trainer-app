# Ride fields – PRD

Dec 22, 2026 · @You

Extends the [MVP PRD](FR-01%20MVP%20PRD.md), which fixes the values shown during a ride (FR-5). Requirement IDs continue the numbering (FR-21, after FR-20 in the [route map PRD](FR-20%20Route%20map%20PRD.md)).

**Status: implemented in 0.13 (FR-21.1 to FR-21.17). Tuning the field sizes and the tests on a phone and a real ride are still to do.**

**Since FR-28** (0.21), threshold power takes the place of FTP and critical power: wherever this document says FTP or CP, the app uses and shows threshold power. See the [rider ability PRD](FR-28%20Rider%20ability%20PRD.md).

## Overview

The ride view shows a fixed set of values: power, 3 s power, cadence, heart rate, speed, distance, and time. A rider cannot see averages over a chosen span, the work done, how fast they are climbing, or how much is left above critical power, and a large screen shows the same few values in bigger type. This feature adds more fields, lets the rider choose which to see and in which order, and fits as many of them as the screen allows.

Goals:

- Give the rider the figures they ride by, over the spans that matter.
- Let the rider decide what is on screen, and in which order.
- Use a large screen for more values, not only for bigger numbers.
- Say early whether the rider's W′ will last to the end of the ride.

## Scope and non-goals

In scope:

- New fields, each a metric over one span
- One ordered list of fields, for free rides, workouts, and routes
- A field size setting, and a layout that fits the fields to the screen
- An option to hide fields that have no data
- W′ balance, and whether it lasts to the finish
- Average cadence without the seconds spent not pedaling

Out of scope:

- Power and heart rate zones, and time in zone. They follow in their own [zones PRD](FR-22%20Zones%20PRD.md), which marks these fields.
- Separate lists per kind of ride, or several screens to switch between
- Arranging tiles freely by dragging them on the ride view, or sizing single tiles
- Changes to the gear box, the gradient panel, milestones, and the workout graph
- History graphs for the new fields
- Heart rate from anything but the strap, and energy estimated from heart rate

## Fields

| Metric | Spans | Unit | Needs |
| --- | --- | --- | --- |
| Power | now, 3 s, 15 s, 60 s, ride | W | Power |
| Power per weight | now, 3 s, 15 s, 60 s, ride | W/kg | Power |
| Normalized power | ride | W | Power |
| Percent of FTP | 3 s | % | Power and an FTP |
| Step power | current workout step | W | Power and a workout |
| Cadence | now, 15 s, 60 s, ride | rpm | Cadence |
| Heart rate | now, 60 s, ride | bpm | A heart rate strap |
| Speed | now, ride | km/h | Speed |
| Distance | ride | km | Speed |
| Time | ride | time | Nothing |
| VAM | 60 s, ride | m/h | A route |
| Climbed | ride | m | A route |
| Work | ride | kJ | Power |
| Energy | ride | kcal | Power |
| W′ left | now | kJ | Power, CP, and W′ |
| Work above CP | ride | kJ | Power and CP |

Each pair of metric and span is one field, such as "Power 15 s" or "Heart rate ride average".

## Functional requirements

1. **FR-21 Ride fields**
   1. **FR-21.1 Fields.** The app offers the fields in the table above. Gear, gradient, and target power keep their own places and are not fields.
   2. **FR-21.2 Spans.** A 3 s, 15 s, or 60 s value is the average of the readings in that many seconds up to now. Seconds with no reading are left out, and with fewer than half of the seconds present the field shows "—". These fields work before the ride starts, like the history graphs (FR-9.2). A ride value covers the recorded seconds of the ride, so it is empty before Start and does not count pauses.
   3. **FR-21.3 Average cadence.** Every average of cadence leaves out the seconds with a cadence of 0. This applies to the fields, the line under the cadence value, the ride dialog, the history, the ride image, the `.fit` file, the Strava description, and the coach folder's summaries. Average power keeps its zeros.
   4. **FR-21.4 Power figures.** Power per weight is power divided by the rider mass in Settings, without the bike, with one decimal. Normalized power is computed as in the ride summaries and shows "—" until 30 s of power exist. Percent of FTP uses the 3 s power and the FTP of the power profile (FR-13.8). Step power is the average since the current step began, and starts again with each step.
   5. **FR-21.5 Work and energy.** Work is the sum of the recorded power over time, in kJ. Energy is work ÷ 4.184 ÷ 0.24, in kcal, which assumes that 24 % of the energy burned reaches the pedals. Its label says that it is approximate. The efficiency is not a setting, and resting energy is not counted.
   6. **FR-21.6 VAM and climbed.** Both come from the elevation of the route at the rider's position, never from a model of power or gradient, and are offered only on a route. A route without elevation cannot be imported (FR-11), so every route qualifies. Off a route the fields are not shown, whatever the auto-hide setting says.
       - **Climbed** is the sum of all rises ridden. Skipped stretches do not count.
       - **VAM 60 s** is the rises of the last 60 recorded seconds, scaled to an hour. Descents count as zero, not as negative. It shows "—" for the first 15 s.
       - **VAM ride** is the climbed metres divided by the time spent climbing (the seconds in which the elevation rose), scaled to an hour. Flats and descents do not lower it.
   7. **FR-21.7 Field list.** **☰ → Settings → Ride fields** opens a list of all fields. Each has a switch and buttons to move it up and down, which work by touch and keyboard. The list is one for all kinds of ride. A button restores the default list. **Power now** can be moved but not switched off or hidden, because it carries the target power. It is shown even when its place in the list does not fit, in the last tile. The list is stored on the device. A field added in a later version appears at the end, switched off, and the rider's order is kept.
   8. **FR-21.8 Default list.** Switched on, in this order: Power now, Power 3 s, Cadence now, Heart rate now, Speed now, Distance, Time, Power ride, W/kg 3 s, Heart rate ride, Cadence ride, VAM 60 s, W′ left, Work. The first seven are what the app shows today. All others are off. The rest appear only where the screen has room.
   9. **FR-21.9 Field size.** A setting **Small**, **Medium** (default), or **Large** fixes the type size and padding of the tiles:

       | | Small | Medium | Large |
       | --- | --- | --- | --- |
       | Value | 40 px | 56 px | 80 px |
       | Label | 14 px | 18 px | 20 px |
       | Padding | 6 px | 10 px | 14 px |
       | Value on a small screen (up to 500 px wide or 640 px high) | 28 px | 36 px | 48 px |

       These are starting values, to be tuned on real screens.
   10. **FR-21.10 Layout.** The first field on screen takes a full-width big tile with a value twice the size. The others fill a grid with as many columns and rows as fit the tile area at the chosen size, where a tile is wide enough for "1:00:00" and tall enough for its label, value, and second line. Fields are placed in list order until the grid is full, and the rest are left off. With fewer fields than the grid holds, the tiles grow to fill the area, but values grow to at most 1.5 times their size. The ride view never scrolls.
   11. **FR-21.11 Climb view.** The narrow column of the climb view (FR-11.14) is one column wide and follows the same rule: it shows as many fields from the top of the list as fit. As today, it has no graphs and no second lines.
   12. **FR-21.12 What fits.** The field list marks where the cut falls on this screen in the current view, for example "12 of 14 fields fit this screen". It updates with the field size.
   13. **FR-21.13 Auto-hide.** A switch **Hide fields without data**, on by default. A field is hidden while what it needs (the last column of the table) has not been available since the app was opened. Once shown, it stays, and shows "—" while the reading is missing, so a dropped connection never moves the tiles. Ride values are judged by their source, not by their value: "Heart rate ride average" appears when a strap first sends a reading, not at Start. A resumed ride counts its recorded readings. With the switch off, such fields are shown with "—", except as FR-21.6 says.
   14. **FR-21.14 Stable layout.** The layout changes only when the window or the view changes, the rider changes the list or the field size, or a hidden field gets data.
   15. **FR-21.15 Target, second lines, and graphs.** The target power stays on the **Power now** tile, at any size and place. The "now" fields keep their average and maximum line. History graphs (FR-9.4) stay behind Power now, Power 3 s, Cadence now, Heart rate now, and Speed now.
   16. **FR-21.16 W′ balance.** W′ is full at the start of the ride. Each second above CP takes (power − CP) from it. Each second at or below CP gives back (W′ − balance) × (CP − power) ÷ W′. A pause recovers as at 0 W. A second with no power reading changes nothing. The balance is not limited to zero: a negative value is shown as it is, and means that CP or W′ is set too low. It is recomputed from the samples when a ride is resumed, and is not stored in the ride or the `.fit` file. **Work above CP** is the sum of (power − CP) over the seconds above CP, and never goes down.
   17. **FR-21.17 Will it last.** The **W′ left** tile says whether the balance lasts to the end of the ride, by color and by a short line of text.

       | Ride | Estimate |
       | --- | --- |
       | Route | The 60 s power, held for the distance left at the 60 s speed |
       | Workout | The planned power of the rest of the current step and of all later steps, second by second as in FR-21.16, with the rider's current adjustments to the targets |
       | Free ride | No end, so no color. Above CP the line shows the time until W′ is empty. |

       | State | Condition | Line, for example |
       | --- | --- | --- |
       | No color | At least 20 % of W′ remains at the lowest point | None |
       | Amber (`--warn`) | The lowest point is between 0 and 20 % of W′ | "tight at the finish" |
       | Red (`--err`) | W′ runs out before the end | "empty 1.2 km early", or "empty in step 5" |

       On a route, a 60 s power at or below CP gives no color, however little W′ is left, since the rider can go on at that power. There is no color in the first 60 s of a ride, nor in a workout with a max or free step still ahead or under way, because it has no planned power. A new state must hold for 5 s before the tile changes, so that the color does not flicker.

## Behaviour details

- **Missing values** are never invented, as everywhere in the app. A field with nothing to show has "—".
- **Changing the list during a ride** takes effect at once. Ride values are computed from the whole ride, also for a field switched on late.
- **No CP or W′.** The two fields count as having no data. The field list says so and links to the Power profile.
- **Rider mass.** A rider who skipped the first-run questions has the default of 75 kg. The W/kg fields are only as right as this value.
- **W′ is a rough guide.** It is only as good as the rider's CP and W′, and the route estimate assumes that the recent power and speed hold to the finish. The documentation says so.

## Non-functional requirements

| Area | Requirement |
| --- | --- |
| Performance | Fields update at most once per second for averages, and no slower than today for "now" values. Sums are kept as the ride goes, not recomputed from all samples each second. No dropped frames on a mid-range Android phone in a 2-hour ride. |
| Readability | Text keeps a contrast of at least 7:1, also in amber and red and over a graph. Color is never the only sign. |
| Privacy | Nothing leaves the device. The list, size, and switch are stored in localStorage. |
| Compatibility | A rider who updates keeps their settings. Old rides open as before, with average cadence computed anew. Coach folder summaries already written are not rewritten. |
| Code | TypeScript in strict mode. The field values, the W′ balance, the estimate, and the layout are pure functions with unit tests. |

## Changes to other documents

- [MVP PRD](FR-01%20MVP%20PRD.md): FR-5 and FR-8.1 point here.
- [Ride history graphs PRD](FR-09%20Ride%20history%20graphs%20PRD.md): FR-9.4 names the fields that have a graph.
- [Workout library PRD](FR-13%20Workout%20library%20PRD.md): the W′ balance is no longer out of scope.
- [User guide](../docs/user-guide.md): the fields, the field list, the field size, and what W′ colors mean.
- [Coach folder skill](../skills/trainer-coach-folder/SKILL.md): average cadence leaves out zeros.
- [Style guide](styleguide.md): the field sizes, and amber and red on the W′ tile.
- `RELEASE_HISTORY.md` and `package.json` (0.13) when the feature lands.

## Acceptance criteria and test plan

The feature is done when every item below passes in Chrome on Linux and on Android.

- [ ] On a 16" laptop, the default list shows all its fields that have data, and switching more on shows more.
- [ ] On a phone, portrait and landscape, each field size shows whole tiles with no scrolling and no clipped value.
- [ ] A field moved to the top takes the big tile. The order survives a reload.
- [ ] A free ride shows no VAM or climbed field. A route shows both, VAM never below zero, and a skip adds nothing to climbed.
- [ ] Without a strap, no heart rate field is shown. When the strap connects, they appear, and switching it off does not move any tile.
- [ ] With no CP, the two W′ fields are hidden, and the field list says why.
- [ ] In a mock route ride above CP, W′ left turns amber and then red, and returns to no color after easing off.
- [ ] A workout that cannot be completed on the stored CP and W′ shows red with the step in which W′ runs out.
- [ ] Average cadence with a minute of coasting equals the average of the pedaled time, on screen and in the `.fit` file.
- [ ] Unit tests pass.

Test plan:

1. Unit tests: each span with gaps, ride values with pauses, VAM and climbed with descents and skips, W′ balance and recovery, the estimate for routes and workouts, the layout for a range of areas and sizes, auto-hide, and loading a stored list with unknown or missing fields.
2. Mock-device tests: a route ride and a workout against the mock trainer and strap, with a dropped connection.
3. Screenshot check at phone, tablet, and laptop sizes, in the ride view and the climb view.
4. A real ride to tune the field sizes and to judge the W′ estimate.

## Open questions

- [ ] Are the sizes in FR-21.9 right on the screens used most?
- [x] Should a red W′ estimate also warn when the **W′ left** field is off or does not fit? Not in the first version.
- [ ] Is 20 % the right margin for amber?
