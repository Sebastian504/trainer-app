# Trainer profiles – PRD

Dec 23, 2026 · @You

Extends the [MVP PRD](FR-01%20MVP%20PRD.md). It builds on the gradient-only trainer commands of the [wind and route speed PRD](FR-24%20Wind%20and%20route%20speed%20PRD.md) (FR-24). Requirement IDs continue the numbering (FR-26, after FR-25 in the [route races PRD](FR-25%20Route%20races%20PRD.md)).

**Status: implemented in 0.18 (FR-26.1 to FR-26.7), tested with unit tests and the mock trainer only. The acceptance check on each real trainer is still to do.** Choices made while building:

- A test stopped by the rider in the gradient test says only that the trainer delivers "at least x %". Such a result never lowers the reported maximum: it replaces it only when it is higher.
- Nothing is stored until the rider presses **Save**. Stopping the mass test discards it; **Stop** in the gradient test ends it and shows its result, which can still be discarded.
- The mass test starts with a 20 s lead-in at 1 %. The speed check compares the 5th and 95th percentile with the median, so that one odd second does not spoil a test.
- The gradient test starts at 0 %, holds each step for 20 s (the first 10 s dropped), and counts a step as raising the force if it adds at least half of what the trainer mass predicts. A refused command ends it like a step that adds nothing.

## Overview

Several trainers will be in use. With gradient-only commands, the app no longer depends on how a trainer handles wind or drag. Two things still differ between trainers:

- **The weight it assumes.** The trainer turns a gradient into a force with its own idea of the rider's weight. The app corrects for it with the **trainer mass**, which today is one setting for every trainer.
- **The steepest gradient it really delivers.** The range a trainer reports is not reliable: the Decathlon RCR reports 0 % as its lowest gradient, yet descents are sent to it.

Neither can be asked for over FTMS, so the app measures them in a short test ride and keeps them per trainer. They affect how a ride feels, and not the time on a route, which comes from power (FR-24).

## Scope and non-goals

In scope: a profile per trainer, a test ride that measures the two values, and applying the profile when the trainer connects.

Out of scope:

- Testing wind, drag, or rolling resistance fields (not used, or fixed, since FR-24)
- Correcting a trainer's power readings
- Proprietary protocols, including ANT+ FE-C over Bluetooth
- Sharing or exporting profiles

## The profile

A profile is kept on the device under the trainer's Bluetooth name. Two trainers with the same name share a profile, which is accepted. Where the trainer offers the Device Information service, its manufacturer, model, and firmware are read and shown. The serial number is not available in the browser.

| Value | Without a test |
| ----- | -------------- |
| Trainer mass, kg | 75, or the value of today's setting when the app is updated |
| Highest gradient delivered, % | The reported range |
| Date of the test | None |

The trainer mass can also be typed in. The **trainer mass** setting moves into the profile of the connected trainer. A profile can be deleted.

## The test rides

**☰ → Settings → Trainer test** opens a choice of two tests, each run and saved on its own, with a trainer connected and no ride running. A test sends gradients directly, without the gear model, and is not recorded as a ride. While it runs, the app must not send its own gradient, which since FR-24 it works out and sends once a second in simulation and would overwrite the test's. The rider can stop at any time, which changes nothing.

### Trainer mass test

The rider picks an easy gear on the bike and keeps a wheel speed of about 18 km/h. The app steps the gradient 1, 2, 3, 4, 3, 2, and 1 %, 30 s each, and drops the first 10 s of each step while the trainer settles. The steps go up and down so that drift cancels.

For each second, the force is the power divided by the wheel speed. A straight line is fitted to force against the gradient sent, and its slope divided by 9.80665 m/s² is the trainer mass. Rolling resistance and losses that do not depend on the gradient fall into the line's offset. The result also absorbs the scale error of the trainer's power reading, which is wanted: it is the mass that makes this trainer deliver the force asked for.

The result is refused, with the reason, if the speed varied by more than 15 %, the points do not fit a line well (R² below 0.9), the up and down steps disagree by more than 15 %, or the mass is outside 30 to 150 kg.

### Highest gradient test

It judges how much each step should add by the trainer mass in the profile, measured or not.

The rider shifts to the easiest gear and pedals slowly. The app raises the gradient in steps of 2 % until the force stops rising, the reported maximum plus 4 % is reached, or the rider stops. The result is the last gradient that raised the force, or "at least x %" if the rider stopped first. The screen warns that the steps get hard, and **Stop** is large.

## Using the profile

When a trainer connects, its profile is applied: the trainer mass goes into the gradient sent, and the highest gradient, if measured, replaces the reported maximum for limiting and for "Resistance limited". A trainer without a profile gets the defaults, and a snack bar offers the test once.

The calibration ride (FR-8.4) stays as a check of the result. The resistance check (FR-24) stays: it uses the rider's mass, not the trainer's, and so catches a wrong trainer mass.

## Functional requirements

1. **FR-26 Trainer profiles**
   1. **FR-26.1 Identity.** Name, and manufacturer, model, and firmware where offered. A trainer without the Device Information service works as before.
   2. **FR-26.2 Store.** Profiles on the device, with migration of the current trainer mass setting.
   3. **FR-26.3 Apply.** On connect and reconnect, before the first command.
   4. **FR-26.4 Mass test.** As in the trainer mass test. The fit and its checks are pure.
   5. **FR-26.5 Gradient test.** As in the highest gradient test.
   6. **FR-26.6 Settings.** The connected trainer's profile is shown, edited, tested, and deleted in Settings.
   7. **FR-26.7 Documentation.** README and user guide.

## Non-functional requirements

| Area | Requirement |
| ---- | ----------- |
| Size | The code adds under 5 KB gzipped. |
| Privacy | Nothing leaves the device. |
| Code | TypeScript in strict mode. Fit, checks, and the end of the gradient test are pure and unit-tested. |

## Acceptance criteria and test plan

- [ ] Against a mock trainer with a known mass of 60, 75, and 95 kg, the test finds it within 3 %, also with 5 % noise on power and speed.
- [ ] Each refusal (unsteady speed, poor fit, up and down disagreement, mass out of range) is reached and changes nothing.
- [ ] Against a mock that reports 20 % and delivers 12 %, the gradient test finds 12 %, within one step.
- [ ] Connecting another trainer applies its own profile, and reconnecting applies it before the first command.
- [ ] The old setting becomes the default of the first profile.
- [ ] A test ride leaves no entry in the history.
- [ ] On each real trainer: two mass tests agree within 5 %, and the calibration ride afterwards reads nearer 1.00 than before.

## Changes to other documents

When the feature lands: the [MVP PRD](FR-01%20MVP%20PRD.md) (trainer mass, FR-8.4), README, user guide, `RELEASE_HISTORY.md`, `package.json` (MINOR), and the status line here.

## Open questions

- [ ] Are 30 s steps long enough for every trainer to settle?
- [ ] Do the descents differ enough between trainers to need a measured lowest gradient too?
