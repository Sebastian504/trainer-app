# Rider ability – PRD

Dec 25, 2026 · @You

The first of the v2 PRDs for ability-based races. Extends the [workout library PRD](../FR-13%20Workout%20library%20PRD.md), which gave the app the power profile, and the [route races PRD](../FR-25%20Route%20races%20PRD.md), which gave it race times. Requirement IDs continue the numbering (FR-28, after FR-27).

**Status: implemented in 0.21 (the Race choice is marked beta). The pacing values and the check on the trainer are still open.**

## Overview

A global board on raw times belongs to the strongest riders. The v2 boards measure each rider against their own ability, like the handicap in golf. This PRD defines that ability, how it is measured, and how the rider sees it. It needs no server.

A rider's **threshold power** is their ability. It is critical power (CP) from the two-parameter model, in which the power a rider can hold for `T` seconds is `P(T) = CP + W′ / T`. The rider sees threshold power, in W and W/kg. W′ stays in the background and lets later features work out a fair power for a course of any length.

Threshold power is the one number for training and racing. It takes the place of both the FTP and the CP of the power profile (FR-13): the app stores it once, calls it **threshold power** everywhere, and no longer shows "FTP" or "CP". Workouts, zones, route time estimates, and fields that used either now use it, so training targets move with the ability.

The ability is measured by two **calibration races**, a short one of about 2.5 minutes and a long one of about 16 for a mid-level rider, which also introduce the rider to racing. After that, every ride can raise it.

Goals:

- One number the rider understands and can show off.
- Measured from maximal efforts, not from what the rider hopes to do.
- Hard to understate for long: a strong ride raises it at once.
- The two first races feel like a start, not a test.

## Scope and non-goals

In scope:

- The ability record: entered and measured values, raising, and decline
- The **Race** activity, at first with the two calibration races only
- Pacing coaching in those races
- A warm-up before every race
- The ability in the profile

Out of scope, for later PRDs:

- Par, scores, race form, ghosts of other riders, and boards
- More courses, including the short courses and long endurance events that give a badge
- Accounts (passkey and email), the server, and the API
- Checking a result against cheating. Everything here is stored on the device and can be edited by someone who wants to. The server PRD has to recompute the ability from the rides it is sent.
- Outside data, such as Strava or an outdoor power meter

## The ability

### States

| State | Shown as | How it is reached | Can rank (later) |
| ----- | -------- | ----------------- | ---------------- |
| None | "Not measured" | Start | No |
| Entered | "232 W · entered" | The rider types a threshold power | No |
| Measured | "232 W · measured" | Both calibration races | Yes |
| Provisional | "232 W · provisional" | Measured, then no recorded ride for 180 days | No |

W/kg uses the rider mass of the current settings.

### Entered value

The rider can give a threshold power as a starting point. An existing CP in the power profile is taken over, else the FTP, with W′ as stored or 15 kJ. Until the ability is measured, the value can be changed at any time, and the FTP, ramp, and CP tests (FR-13) set it, as they set FTP and CP today. A measured value cannot be edited, and a test can then only raise it, like any other ride.

### The first measurement

Each calibration race gives one effort: its race time `T` and the average power over it, zeros included. With the short effort (`Ts`, `Ps`) and the long one (`Tl`, `Pl`):

```
CP = (Pl · Tl − Ps · Ts) / (Tl − Ts)
W′ = (Ps − CP) · Ts
```

- A test effort ridden in the app (FR-13.13) counts as a race: one of 2 to 5 minutes as the short effort, one of 10 to 20 minutes as the long one, if ridden in the last 180 days. A rider with both is measured without a race, and one with the short effort only rides the long race. Efforts typed in do not count.
- `Ps` must be higher than `Pl`. If not, one effort was not maximal, and the app asks the rider to repeat one, saying which and why. It names the short one.
- W′ is limited to 2 to 50 kJ. At a limit, `CP = Pl − W′ / Tl`.
- A CP outside 40 to 600 W is rejected, with a message.
- Until both exist, a repeated race replaces the effort only if its power is higher.

### Raising

After every recorded ride, of any kind, the app takes the best average power over 3, 7, 12, and 20 minutes. The four are applied one after the other, shortest first. An effort raises the ability when its power `P` over `T` is above `CP + W′ / T`:

- **3 minutes:** `W′ = (P − CP) · T`. What exceeds 50 kJ goes to CP.
- **7, 12, and 20 minutes:** `CP = P − W′ / T`.

Beyond 20 minutes (a long race) the curve is `(CP + W′ / T) · (20 min / T)^0.11` (FR-29), so `P` is divided by that last factor before the formulas above, in the first fit too.

So neither number ever falls because of a good effort. The rider is told after the ride: "Your threshold power is now 238 W (was 232 W). You're stronger than we thought." A rise applies at once and is kept if the ride is deleted from the history.

### Decline

An effort of at least 97 % of `P(T)`, at one of the four durations, **confirms** the ability. After 90 days without a confirmation, CP and W′ fall by 1 % for each further 30 days. A confirmation stops the fall: the values of that day are kept, and the 90 days start again.

A provisional ability (180 days without a ride) is measured afresh by both calibration races, and the result replaces the old values, higher or lower. Otherwise the calibration races can only raise it.

## The calibration races

### The courses

Built-in routes made by the owner, two to ride and one in reserve:

| Course | Length | Gradients | Time at 1.5 / 2.8 / 4.5 W/kg |
| ------ | ------ | --------- | ---------------------------- |
| Short: Tokyo | 1.3 km | 0 to +4 % | about 3.5 / 2.5 / 2 min |
| Short, for very strong riders: Zurich-short | 2.1 km | −3 to +7 % | about 5.5 / 4 / 3.5 min |
| Long: Montreal | 8.0 km | −2 to +6 % | about 22 / 16 / 13 min |

The times are computed for a 75 kg rider with the app's default bike, CdA, and crr. Neither has a wind. The first measurement uses the real race times, so they need not be 3 and 12 minutes.

The CP model is unreliable for efforts under 2 minutes. A Tokyo ride finished in less than 2:00 therefore does not give the short effort: the app says why and asks for Zurich-short instead. A rider whose entered ability predicts less than 2:00 on Tokyo is offered Zurich-short from the start. Montreal is mostly uphill and ends about 65 m higher than it starts, so that a rider can hold power all the way.

### Starting

The start dialog gets a fourth choice, **Race**. In this version it shows the two calibration races, their state, and the ability they lead to. The short one is ridden first. Before the first one, a short introduction says what the two races are for, that they are all-out efforts, and that a rider who has been advised against hard exercise should not ride them. The long race is best ridden on another day; the app says so and allows it after 20 minutes.

Once the ability is measured, the calibration races leave the dialog, which lists the race courses of the [par and scores PRD](FR-29%20Par,%20scores,%20and%20ghosts%20PRD.md) (FR-29).

The rest of the app never requires them.

### Warm-up

No race starts cold. This holds for the calibration races and for every race added later. Choosing a race opens a 3-minute warm-up, not the course: a flat road on which the rider shifts. A graph like a workout’s suggests the effort: 40 s each at 45, 60, and 75 % of threshold power, a 30 s push at 100 %, and 30 s at 45 % to get ready. The road is not controlled and nothing is judged; without a threshold power the graph shows the shape only. The bar reads "Pre-race warm-up: Build up gently", then "Short push", then "Get ready". It is ridden in full screen, shows the time left, and the title bar’s **Skip** button ends it.

The end of the warm-up, or skipping it, leads to a ready screen and never straight into the race. The race starts when the rider presses **Start**, so there is time to drink and to switch on the fan.

The warm-up is not part of the ride. Nothing of it is recorded, shown in the result, or counted toward the ability. Recording begins at the race start.

### What counts

As for route races (FR-25): from start to finish, at 100 % difficulty, with no skip. In addition, the effort must be in one piece: no pause, auto-pause, reload, or gap of more than 5 s in the power readings. A race that does not count says why and can be ridden again at once.

### Pacing coaching

A prompt in large type, readable from the bike, changes with the position on the course. It works without any earlier number.

| Short race, share of distance | Prompt |
| ----------------------------- | ------ |
| 0 to 25 % | "Build up. Don't sprint." |
| 25 to 70 % | "Hold it there." |
| 70 to 100 % | "Now everything you have." |

| Long race, share of distance | Prompt |
| ---------------------------- | ------ |
| 0 to 15 % | "Hold back. It should feel too easy." |
| 15 to 50 % | "Settle in. Breathe." |
| 50 to 75 % | "Feeling good? Add a little." |
| 75 to 92 % | "Dig in." |
| 92 to 100 % | "Empty the tank." |

**Target power,** where there is something to base it on:

- Short race: `P(T)` of the entered ability for the time it predicts on the course, if there is one.
- Long race: 78 % of the average power of the short race, which is always there.

The target is shown in the first half only, so that it paces the start and does not cap the result. When the 10 s power is more than 8 % above it, the prompt says "Ease off: 230 W is enough for now." The values in this section are a first guess and need tuning on the trainer.

### After the races

After the short race: the average power, and what the long race will add. After the long race: the threshold power in W and W/kg, the main result of the introduction.

## The profile

The Power profile dialog shows the rider's numbers, the curve they make, and how they are measured, and little else.

- **Numbers.** Threshold power in W and W/kg, and W′ in kJ, with one line giving the state and its date.
- **Power curve.** What the ability predicts from 2 minutes to 3 hours, on a logarithmic time axis, with the fade beyond 20 minutes (FR-29). Nothing is drawn under 2 minutes, where the model is not valid. Dots mark the best efforts actually ridden: the best average of the rides in the history at 2, 3, 5, 7, 12, 20, 30, 45, 60, 90, 120, and 180 minutes, and the races and tests at their own length. Below it stand the predictions for 5 min, 20 min, and 1 h. A pointer or a finger reads off any duration. Without a value only the dots are shown.
- **Measurement.** Until the ability is measured: the two efforts, short and long, each either ridden (power, time, race or test, and date) or not, why they do not fit if they do not, and a button to the race to ride next. Tests are ridden from **Workout** and fill the same two places.
- **Value.** **Enter a value** (or **Change**) while nothing is measured, with **Clear** and "I don't know my threshold power" inside it.
- **Measure again.** Empties both efforts, for one that came out wrong. A measured value stays as an entered one until it is measured again. It asks first.

Race form (FR-29.7) is shown in the Race dialog. A rise or a decline changes workout targets and zones too, and the app says so when it happens. Workout files keep the parameter sources `ftp` and `cp`; both give the threshold power.

## Functional requirements

1. **FR-28 Rider ability**
   1. **FR-28.1 Ability record.** States, entered value, and storage in the power profile, taking over an existing CP or FTP.
   2. **FR-28.2 First measurement.** A pure function from two efforts to CP and W′, or the reason it cannot.
   3. **FR-28.3 Raising.** A pure function from the ability and a ride's power to the new ability.
   4. **FR-28.4 Decline.** Confirmation, decline, and provisional, from the ability and the date.
   5. **FR-28.5 Calibration courses.** The built-in courses, and the change to Zurich-short for very strong riders.
   6. **FR-28.6 Race activity.** The fourth choice, the introduction, and the two races.
   7. **FR-28.7 Counting.** Whether an effort counts, and if not, why.
   8. **FR-28.8 Coaching.** Prompts and target power.
   9. **FR-28.9 Profile and use.** The Power profile dialog, the messages after a ride, and threshold power in place of FTP and CP in workouts, zones, route estimates, and fields.
   10. **FR-28.10 Ride record.** Each ride keeps the ability it was started with, which par needs later.
   11. **FR-28.11 Coach folder.** `profile.json` gets the ability and its state.
   12. **FR-28.12 Documentation.** README, user guide, and the coach folder skill.
   13. **FR-28.13 Warm-up.** The warm-up, skipping it, and the ready screen, usable by every later race.

## Non-functional requirements

| Area | Requirement |
| ---- | ----------- |
| Privacy | Nothing leaves the device. |
| Offline | The calibration courses and races work offline. |
| Accessibility | Prompts are announced politely to a screen reader. No meaning by colour alone. |
| Small screens | The prompt and the target fit a phone without hiding power. |
| Code | TypeScript in strict mode. Fit, raising, decline, counting, and prompts are pure and unit-tested. |

## Acceptance criteria and test plan

- [ ] Efforts of 3 min at 290 W and 12 min at 235 W give CP 217 W and W′ 13.2 kJ.
- [ ] A long effort as strong as the short one asks for a repeat.
- [ ] A 3 min best above the curve raises W′ and leaves CP; a 20 min best above it raises CP and leaves W′.
- [ ] No ride lowers either value by raising the other.
- [ ] Decline starts after 90 days, stops at a confirmation, and 180 days without a ride gives provisional.
- [ ] Every race opens with the warm-up. Its end and **Skip** lead to the ready screen, and only **Start** begins the race.
- [ ] Nothing of the warm-up appears in the ride, the `.fit` file, or the ability.
- [ ] A pause, a skip, or difficulty below 100 % makes a calibration race not count.
- [ ] A Tokyo ride under 2:00 does not count as the short effort, and Zurich-short is offered.
- [ ] Against the mock: ride both races and get a measured ability.
- [ ] On the trainer: the prompts are readable from the bike, and the threshold power from the two courses agrees with a CP test to within 5 %.

## Changes to other documents

When the feature lands: the workout library, zones, route library, and ride fields PRDs (threshold power in place of FTP and CP), README, user guide, coach skill, `RELEASE_HISTORY.md`, `package.json` (MINOR), and the status line here.

## Open questions

- [ ] CP is usually a few percent above FTP, so workouts written as shares of FTP get slightly harder. Should they be scaled down?
- [ ] Are 1 % per 30 days, 90 days, 180 days, and 97 % right? They need real rides.
- [ ] A trainer that reads far too high raises the ability for a long time. How is that corrected without opening a way to lower it at will?
- [ ] A rider who comes back from illness is rated too high until the decline catches up. Is that acceptable?
