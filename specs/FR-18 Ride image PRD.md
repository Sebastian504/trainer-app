# Ride image – PRD

Dec 21, 2026 · @You

Extends the [MVP PRD](FR-01%20MVP%20PRD.md). Requirement IDs continue the numbering (FR-18, after FR-17 in the [Physical gears PRD](FR-17%20Physical%20gears%20PRD.md)).

**Status: implemented (FR-18.1 to FR-18.15). The Strava crop test and the manual tests on a phone are still to do.**

## Overview

A ride on the trainer produces a `.fit` file for Strava, but Strava shows only a map and numbers. The rider would like a picture of what the ride was: the climb with its gradients, or the workout with its segments, with the key figures beside it. This feature draws that picture as one PNG, after the ride, for the rider to attach to the Strava activity by hand. It also adds a **post-ride dialog**, which replaces the automatic `.fit` download at Stop: the rider downloads the `.fit` and the PNG from one place.

Strava already draws the map from the route's coordinates in the `.fit` file, so the image has no map.

Goals:

- One image per ride: a route card for a route ride, a workout card for a workout ride.
- Readable at feed size on a phone.
- No network, no new dependency, no account: the image is drawn in the browser.
- Show only what the ride has. A card never shows an empty figure or a dash.

## Scope and non-goals

In scope:

- A route card: the gradient-coloured elevation profile of what was ridden, the route name, and the key figures
- A workout card: the workout's segments, the workout name, and the key figures
- A post-ride dialog after Stop, with Download .fit and, the card preview with Download PNG (and Share where the browser has it)
- The same dialog from the ride history
- The `.fit` file no longer downloads by itself at Stop

Out of scope:

- A map or any map tiles (Strava draws the map)
- More than one format, size, or colour theme
- Uploading to Strava, or any Strava account link
- Photos, rider name, FTP, or any personal detail
- Editing the card (choosing figures, text, colours), a footer or logo, or a light theme

## Format

One format: **landscape, 1080 × 698 px, PNG**.

This is the shape of the photo box in the feed on Strava's website, measured on Dec 25, 2026: 676 × 437 px. The first version was 4:5 portrait (1080 × 1350), of which the feed showed only the middle. The phone app is not yet measured.

Strava does not publish a crop rule for photos, so this rests on the measurement and may change with their site.

## Design

### Route card

Top to bottom, in a dark theme like the app:

- The route name, and the date
- The **elevation profile of what the rider rode**, large, filled with the gradient colours the app already uses (blue downhill, green, amber, orange, red from the steepest). It is drawn from the recorded samples (distance, altitude, gradient), not from the whole route, so a ride that stopped halfway shows the half that was ridden, and a skipped stretch shows as it was recorded. The axes carry only the start and end distance and the lowest and highest altitude.
- A row of figures (below)

### Workout card

- The workout name, and the date
- The **workout's segments** as the target graph the app already draws: violet for ERG, blue for simulation, grey for free steps, and a full-height red bar for a max effort. It shows the planned workout, not the ridden power. When the rider stopped early, the segments that were not reached are shown dimmed.
- A row of figures (below), and for a test (FTP effort, ramp, or critical power effort) the result on one milestone, for example "Threshold 232 W"

### Figures

Each figure is a large value over a small label. A figure with no value is left out and the others spread to fill the row. The order and the choice:

| Card | Figures |
| --- | --- |
| Route | On milestones: distance and ascent ridden. In the row: time, average power, normalized power, average speed, average heart rate |
| Workout | On milestones: duration and TSS (without a threshold power, average power). In the row: average power, normalized power, average heart rate, average cadence |
| Test workout | On one milestone: the result. In the row: duration, average power, normalized power, TSS, average heart rate, average cadence |
| Free ride | On milestones: time and distance. In the row: average power, normalized power, average heart rate |

Normalized power and TSS need what the ride summary needs (30 s of power; TSS also needs an FTP), and are left out without them. Heart rate and cadence are left out without a strap or sensor. With virtual gears, speed and distance are virtual, as in the ride; with physical gears they are the trainer's.

When the route's difficulty was below 100 %, the card says so in one short line under the profile ("Difficulty 80 %"), because the gradients were gentler than the road.

### Drawing

The card is built as SVG, then drawn to a canvas and saved as PNG, using only browser APIs. It reuses the app's gradient colours and the workout graph's colours, so the card and the app match. The text is set in the app’s font, Barlow Semi Condensed, which is put into the SVG when the PNG is drawn, since an image cannot see the fonts of the page. On a route card, distance and ascent are not in the row of figures: they stand on two milestones like the app’s, with orange heads, at the top right of the profile, which stays below them.

### Where it appears

- **Stop** ends the ride and opens the **post-ride dialog**. The `.fit` file no longer downloads by itself. If the ride has a result to decide first (an FTP, ramp, or CP result card, or the FTP suggestion), that dialog comes first, and the post-ride dialog opens when it is closed.
- The dialog shows the ride's name ("Free ride" for a free ride) and time, the ride's figures when there is no card, a **Download .fit only** button, and the card, a **Download PNG** button, and, in a browser that can share files (`navigator.canShare` with a file), a **Share** button that hands the image to the system share sheet, so on a phone it can go straight to Strava. A ride without a card shows its figures and the `.fit` button.
- Closing the dialog does not lose anything: the ride is saved to the history as before, and each history entry opens the same dialog (today it has a **Download .fit** button).
- File names: the ride's file base for the `.fit`, and the file base plus `-route.png`, `-workout.png`, or `-free.png` for the card, for example `2026-12-21-1000-col-de-la-madone-route.png`.

## Functional requirements

1. **FR-18.1** A ride with a route gets a **route card**, and a ride with a workout gets a **workout card**. A ride with both cannot happen (a ride is one or the other). Any other ride gets a **free ride card**: its power over time, with the line of the actual power over bars in the colours of the zones of its day. The milestones take the colour of the kind of ride (route orange, workout purple, test green, free blue), and the graph stays below them.
2. **FR-18.2** The image is a PNG of 1080 × 698 px, drawn in the browser with no network request.
3. **FR-18.3** The route card shows the route name, the date, and the elevation profile of the ridden part, filled by gradient band with the app's gradient colours. The profile comes from the recorded samples.
4. **FR-18.4** The workout card shows the workout name, the date, and the workout's segments in the colours of the app's workout graph, including red full-height max-effort bars. Steps not reached when the ride stopped are dimmed.
5. **FR-18.5** Each card shows the figures in the table above, and leaves out every figure that has no value. The remaining figures share the row evenly.
6. **FR-18.6** A test workout's card shows the test result (FTP, ramp, or critical power estimate) on a milestone when the ride produced one.
7. **FR-18.7** A route ridden at a difficulty below 100 % says so in one line.
8. **FR-18.8** Stop opens a **post-ride dialog** instead of downloading the `.fit` file. It has **Download .fit only** for every ride, and for a ride with a card, the card preview. Nothing is downloaded without a click. A result card or FTP suggestion from the same ride comes first, and the post-ride dialog follows it.
9. **FR-18.9** Each ride in the history opens the same dialog, replacing the **Download .fit** button there. An interrupted ride that is exported from the recovery dialog keeps its **Export .fit** button.
10. **FR-18.10** For a ride with a card, the dialog has **Download PNG**, and **Share** where the browser can share files.
11. **FR-18.11** The card holds no personal detail: no rider name, no FTP value, no location other than what the route name gives.
12. **FR-18.12** All text and the profile or segment graph sit inside a safe area, with a margin of at least 6 % of the width on each side and 8 % of the height on top and bottom.
13. **FR-18.13** The text is large enough to read when the image is 360 px wide: the figures are at least 64 px high on the 1080 px canvas, and no text is under 30 px.
14. **FR-18.14** A ride too short to draw (under 60 s of timer, or a route ride with fewer than two samples with altitude) has no card. Its dialog still offers the `.fit`.
15. **FR-18.15** Works with virtual and physical gears, and with the mock trainer.

## Non-functional requirements

- No new dependency and no network use. The card is drawn from the recorded ride and the settings.
- Drawing the image takes under a second on a phone, and the dialog stays responsive.
- The drawing code is separate from the dialog, takes a ride and returns an SVG string, and is covered by unit tests.

## Test plan

Automated:

1. The route card's profile uses only samples with an altitude, and a ride that stopped halfway covers only the ridden distance.
2. Gradient bands pick the same colours as `bandColor` in the app.
3. A card leaves out every figure whose value is missing (no heart-rate strap, no FTP, under 30 s of power), and the row has no gap.
4. A ride under 60 s has no card, nor a free ride without power readings.
5. The workout card dims the steps that were not reached, and draws a max effort as a full-height red bar.
6. The SVG has the right size (1080 × 698) and no text outside the safe area.
7. The test result milestone appears for an FTP, a ramp, and a CP ride, and not for other workouts.
8. The file name has the ride's file base and `-route` or `-workout`.

Manual:

0. **Stop:** the `.fit` file does not download by itself, the dialog opens, and **Download .fit** gives the same file the automatic download gave. With an FTP result, the result card comes first.
1. **Crop test:** post a card as a private activity, and look at the feed in the app and on the web, and at the activity page. Nothing of the card may be cut off.
2. Ride a short route in mock mode, stop, open the image, and check it at 360 px wide on a phone.
3. Ride a workout with a max effort and check the red bar and the dimmed steps after stopping early.
4. Post a real card to Strava and see it in the feed.
5. Download and Share on Chrome on desktop and on Android.

## Open questions and future work

- Does the Strava phone app, or the activity page, crop the landscape card? Only the feed on the website is measured.
- Should the workout card draw the ridden power over the planned segments? The first version shows the plan only. The power line would show how well the rider held it, but it makes the card busier.
- Skipped stretches of a route show as the recorded jump in altitude. If that looks wrong, the card could mark them.
