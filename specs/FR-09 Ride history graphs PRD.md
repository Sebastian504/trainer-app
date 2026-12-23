# Ride history graphs – PRD

Dec 19, 2026 · @You

Extends the [MVP PRD](FR-01%20MVP%20PRD.md). Requirement IDs continue its numbering (FR-9) so they can be referenced from code, tests and commits in the same way.

## Overview

The ride view shows only the current value of each metric. The rider cannot see whether power is drifting, how steady cadence has been, or how heart rate responded to the last effort. This feature adds a short rolling history of recent performance, drawn as a faint graph behind the live value in the power, 3 s power, cadence, heart-rate and speed tiles. The newest data is at the right edge. The default window is 5 minutes and the rider can change it.

The graphs are an aid to reading the numbers, not a replacement for them. The values stay the largest items on screen and must remain readable from 2 m.

Goals:

- See the last few minutes of power, 3 s power, cadence, heart rate and speed at a glance, without opening anything.
- Keep the large numbers just as readable as today.
- Work before the ride is started, so the warm-up is visible.
- Stay light: no network, no new dependencies, negligible CPU on a phone.

## Scope and non-goals

In scope:

- A rolling history buffer, fed once per second, independent of recording
- Sparkline graphs behind five tiles
- A window setting: 1, 3, 5 or 10 minutes, default 5
- Rebuilding the history after a reload from the recovered ride
- A graph component that can later show a target ahead of "now" (see Relationship to workouts)

Out of scope:

- Axes, labels, tooltips or any interaction beyond changing the window
- Graphs for distance and time, which only ever rise and say nothing in a graph
- Markers for gear changes or gradient changes
- A whole-ride overview, zooming, or scrolling back through the ride
- Saving the graph history anywhere or including it in the .fit file (the recorded samples already hold the data)
- Workout targets (a separate feature)

## Functional requirements

1. **FR-9 History graphs**
   1. **FR-9.1 History buffer.** Keep a rolling buffer of one point per second. Each point has a wall-clock timestamp and five values: power, 3 s power, cadence, heart rate and virtual speed. A value with no reading is stored as missing, never as 0 and never copied from the previous second. The buffer holds 10 minutes, the longest window, so changing the window needs no refill.
   2. **FR-9.2 Source and timing.** Points come from the same live snapshot the tiles use, so a graph can never disagree with its number. Sampling does not depend on recording. It runs while at least one device is connected, so the warm-up before Start is visible. Time keeps moving during a pause and while a device is disconnected: those seconds appear as gaps, so the horizontal axis always means real time.
   3. **FR-9.3 Window.** Default 5 minutes, newest data at the right edge. The rider can choose 1, 3, 5 or 10 minutes. The choice is a setting (FR-8.2 applies: saved in localStorage). All graphs use the same window.
   4. **FR-9.4 Tiles with a graph.** Power, 3 s power, cadence, heart rate and speed. Distance and time have none. Since [FR-21](FR-21%20Ride%20fields%20PRD.md), these are the Power now, Power 3 s, Cadence now, Heart rate now, and Speed now fields.
      - Power: a faint line of the raw per-second values with the 3 s average drawn over it.
      - 3 s power: the 3 s average only.
      - Cadence, heart rate, speed: the per-second values.
      - Speed is the virtual speed, as shown in the tile.
   5. **FR-9.5 Gaps.** Missing values break the line. They are never interpolated and never drawn as zero. With no heart-rate strap, the heart-rate tile shows no graph, in line with FR-5.2 ("—").
   6. **FR-9.6 Vertical scale.** Each graph has fixed floors that grow when the data goes outside them, so small noise does not look dramatic:

      | Metric | Floor |
      | --- | --- |
      | Power and 3 s power | 0–300 W |
      | Cadence | 40–120 rpm |
      | Heart rate | 60–180 bpm |
      | Speed | from 0 km/h; upper floor 40 km/h |

      Power and 3 s power share one scale so their lines are comparable. A scale grows to the next round step above the data maximum, or below the minimum, and changes at most once per second. The floors are starting values to be tuned on the real trainer.
   7. **FR-9.7 Look.** Each graph is a low-contrast filled line drawn behind the tile's value and label. No axes, gridlines or labels. The value text must keep a contrast ratio of at least 7:1 against the brightest pixel of its graph, in both a phone and a laptop layout. Graphs are decorative for assistive technology (`aria-hidden`), because the number carries the meaning.
   8. **FR-9.8 Redraw rate.** A graph redraws when a new point arrives, once per second, not on every screen refresh of the tiles.
   9. **FR-9.9 Recovery.** After a page reload with a resumed ride, the buffer is seeded from the recovered ride's samples that fall within the longest window. 3 s power is recomputed from them. The time between the last saved sample and the reload shows as a gap. Without a resumed ride the buffer starts empty.
   10. **FR-9.10 Reusable graph component.** The graph takes the position of "now" as a parameter, from 0 to 1 across the width. The default is 1, the right edge. Nothing in this feature uses another value.

## Behaviour details

- **Window change** takes effect immediately and keeps the existing data, because the buffer always holds 10 minutes. A window longer than the data collected so far leaves the left part empty, not stretched.
- **Time base.** The x position of a point is its wall-clock age. A reading that arrives late does not move earlier points.
- **Disconnect.** A trainer drop makes power, cadence and speed gaps. The graphs fill in again after the reconnect (FR-1.4).
- **Smoothing.** The 3 s average is the same value as the 3 s power tile (FR-5.1), not a second implementation.

## Relationship to workouts

A later feature will add preset rides with power targets over time. It will need the power graph to show the plan ahead of the current moment. That is why FR-9.10 asks for a configurable "now" position and why the graph component is kept separate from the tiles and from the history buffer. This PRD does not specify the workout view. As built, the workout's target graph is a separate component in the free area below the gear tile ([FR-10.9](FR-10%20Structured%20workouts%20PRD.md)), and nothing yet draws a target ahead of "now" on the power graph, so FR-9.10 is still unused.

## Non-functional requirements

| Area | Requirement |
| --- | --- |
| Performance | A graph update is a single SVG path update per tile, once per second. No dropped frames on a mid-range Android phone during a 2-hour ride. |
| Memory | At most 600 points, five values each. Trivial. |
| Bundle | Adds under 5 KB gzipped. No new dependencies; plain SVG, no charting library. |
| Privacy | No change: nothing leaves the device, nothing new is stored beyond the window setting. |
| Offline | No change; the feature is part of the page. |
| Code | TypeScript in strict mode. The path and scale logic are pure functions with unit tests. |

## Acceptance criteria and test plan

The feature is done when every item below passes in Chrome on Linux and on Android.

- [ ] With the trainer connected and no ride started, the graphs fill in from the right as you pedal.
- [ ] With the default window, data from 5 minutes ago is at the left edge; with the window set to 1, 3 and 10 minutes the same data moves accordingly and nothing is lost when switching back.
- [ ] Switching the trainer off and on for 20 s leaves a visible gap in power, 3 s power, cadence and speed, and no line is drawn across it. The heart-rate graph is unaffected if the strap stays connected.
- [ ] With no heart-rate strap, the heart-rate tile shows "—" and no graph, and nothing else changes.
- [ ] A pause shows as a gap that keeps moving left; it does not freeze the graph.
- [ ] Reloading the page mid-ride and resuming shows the last minutes of the ride in the graphs, with the time away as a gap.
- [ ] The values in each tile remain readable from 2 m (laptop) and on a phone in landscape. The graphs never obscure the value.
- [ ] A 2-hour ride on Android with the screen on shows no slowdown.
- [ ] Unit tests pass.

Test plan:

1. Unit tests: the history buffer (one point per second, missing values kept missing, capacity, gaps while disconnected), seeding from recovered samples, the path builder (breaks at gaps, correct x for each age, correct window), the scale (floors, growth, shrink back, shared power scale).
2. Mock-device tests: a full ride against the mock trainer, including a dropped connection, checking the buffer contents.
3. Screenshot check against the mock at desktop and phone sizes, for readability and contrast.
4. A real ride on the trainer to tune the scale floors and the colours.

## Open questions and future work

Open questions:

- [ ] Tap or click on a graph to cycle the window (1, 3, 5, 10 minutes) as a shortcut, in addition to the setting? It would save opening Settings mid-ride.
- [ ] Colours per metric: one accent colour per tile, or a single neutral colour for all graphs? To be decided when building, with the readability check in FR-9.7.
- [ ] Are the scale floors in FR-9.6 right for this rider? Heart rate and power floors might better come from the rider's own maximum heart rate and FTP. The FTP now exists as part of the power profile in the [workout library PRD](FR-13%20Workout%20library%20PRD.md) (FR-13.8), so the power floor could use it. There is still no maximum heart rate.
- [ ] Should the raw power line be dropped if it looks too busy next to the 3 s average?

Future work, after this feature:

- Gear and gradient change markers on the power graph
- A whole-ride overview after the ride, from the recorded samples
- The workout target shown ahead of "now" on the power graph
