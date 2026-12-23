# Ride history – PRD

Dec 23, 2026 · @You

Extends the [MVP PRD](FR-01%20MVP%20PRD.md): it replaces the history list of FR-7.2. It reuses the figures and graph colours of the [ride image PRD](FR-18%20Ride%20image%20PRD.md) (FR-18). Requirement IDs continue the numbering (FR-27, after FR-26 in the [trainer profiles PRD](FR-26%20Trainer%20profiles%20PRD.md)).

**Status: implemented in 0.19 (FR-27.1 to FR-27.7), tested with unit tests and seeded rides in headless Chromium. Not yet tried on a phone or with the rider's own rides.** The graph shows the power only, not the heart rate.

## Overview

**☰ → History** is a plain list: a name, a line of figures, and a **Download…** button for each of the last 10 rides. It does not show how a ride went, and 10 rides are only a few weeks of riding.

The history becomes a full-width grid of cards, one per ride, each with a graph of the power ridden. It keeps 30 rides, and a ride can be deleted.

## Scope and non-goals

In scope: the history dialog, a graph for every kind of ride, keeping 30 rides, and deleting a ride.

Out of scope:

- Search, filters, sorting, and renaming
- Totals and trends across rides
- Export or backup of the whole history (the coach folder, FR-14, serves as the backup)
- Changes to the ride image (FR-18) or the `.fit` file
- Keeping `?mock` rides apart: the rider uses a separate browser profile for them

## The dialog

The dialog takes the full width of the window. Its title and **Close** stay in place while the cards scroll. The cards form a grid, newest first, with as many columns as fit and one column on a phone. Under the title, the dialog says how many rides are kept, for example "12 of 30 rides kept on this device".

A card shows:

| Part | Content |
| ---- | ------- |
| Title | Route or workout name, or "Free ride" |
| Date | Date and time of the start |
| Figures | Time, distance, average power, normalized power, and average heart rate. Also the ascent for a route, and TSS for a workout |
| Graph | See below |

A figure without a value is left out. TSS uses the FTP in force at the start of the ride, or today's FTP for a ride that did not record one.

The whole card is one button. It opens the ride dialog of today (download, Strava, picture, and zones).

## The graph

Every card shows the power as ridden, as a line or area. A missing reading is a gap, never 0. The graph is drawn in the page from the recorded samples, without the text of the ride image.

| Ride | Behind the power | Horizontal axis |
| ---- | ---------------- | --------------- |
| Workout | The planned steps, in the colours of the workout graph | The plan |
| Route | The elevation profile, filled by gradient band | Distance |
| Free ride | Nothing. The power itself is coloured by zone | Time |

- **Workout:** each second is drawn at its place in the plan, so that the power stays over the step it belongs to. The rest of a skipped step is a gap, steps not reached are dimmed, and riding after the workout ended is not drawn.
- **Free ride:** the zones are those in force at the start of the ride. A ride without an FTP has one colour.
- A ride with fewer than two power readings shows only what lies behind the power, or no graph for a free ride.

## Keeping and deleting

The newest 30 rides are kept. A 31st removes the oldest.

The ride dialog, opened from the history, has **Delete ride**. It asks for confirmation, names the ride, and says that this cannot be undone. Deleting removes the ride from the history only. These stay:

- Files already written to the coach folder, and downloaded files
- The route race times (FR-25)
- Critical power efforts and a saved FTP

The dialog that opens after **Stop** has no **Delete ride**.

A browser may discard stored data when space runs short. When a ride is saved, the app asks the browser to keep its data (`navigator.storage.persist()`). A refusal changes nothing and is not reported.

## Functional requirements

1. **FR-27 Ride history**
   1. **FR-27.1 Grid.** A full-width dialog with one card per ride, newest first.
   2. **FR-27.2 Card.** Title, date and time, and figures as above. Selecting it opens the ride dialog.
   3. **FR-27.3 Graph.** As in the graph section, for workout, route, and free rides.
   4. **FR-27.4 Limit.** The newest 30 rides are kept.
   5. **FR-27.5 Delete.** From the ride dialog, with confirmation, affecting the history only.
   6. **FR-27.6 Persistence.** Ask the browser to keep the data when a ride is saved.
   7. **FR-27.7 Documentation.** README and user guide.

## Non-functional requirements

| Area | Requirement |
| ---- | ----------- |
| Speed | With 30 rides of one hour, the cards appear within 1 s on a laptop. A graph draws at most 300 points. |
| Style | The [style guide](styleguide.md). A card shows keyboard focus. |
| Size | The code adds under 5 KB gzipped. |
| Privacy | Nothing leaves the device. |
| Code | TypeScript in strict mode. Thinning the samples and placing them on the plan are pure and unit-tested. |

## Acceptance criteria and test plan

- [ ] After a 31st ride, 30 remain, and the oldest is gone.
- [ ] Workout, route, and free rides each show their graph, and a dropout in the power is a gap.
- [ ] In a workout with a skipped step, the power after the skip lies over the right step.
- [ ] A ride stored before this version shows a card and a graph.
- [ ] Deleting a ride removes its card, survives a reload, and changes no race time, critical power effort, or coach folder file. Cancelling the confirmation changes nothing.
- [ ] On a phone the cards form one column, and nothing scrolls sideways.
- [ ] The speed requirement is met with 30 rides of one hour.

## Changes to other documents

When the feature lands: the [MVP PRD](FR-01%20MVP%20PRD.md) (FR-7.2), the [coach folder PRD](FR-14%20Coach%20folder%20PRD.md) and the [route races PRD](FR-25%20Route%20races%20PRD.md) (the number of rides kept), README, user guide, `RELEASE_HISTORY.md`, `package.json` (MINOR), and the status line here.
