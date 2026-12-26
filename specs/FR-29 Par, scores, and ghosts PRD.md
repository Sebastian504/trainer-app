# Par, scores, and ghosts – PRD

Dec 25, 2026 · @You

Extends the [rider ability PRD](FR-28%20Rider%20ability%20PRD.md) (FR-28), which gave the rider a measured ability and the Race activity, and the [route races PRD](../FR-25%20Route%20races%20PRD.md). The speed model is that of the [wind and route speed PRD](../FR-24%20Wind%20and%20route%20speed%20PRD.md). Requirement IDs continue the numbering (FR-29, after FR-28).

**Status: implemented in 0.22 (Race stays marked beta). Tested with unit tests and the mock trainer; the check on the trainer is still open.** Choices made while building:

- Only a ride started from **Race** is scored. The same road chosen under **Route** keeps the FR-25 table and ghost.
- There are eight race courses. Marburg is not one: it is so short and steep that 5 kg change a score by about 2 %.
- A scored race is also a route ride, so its time still enters the FR-25 table.
- Once the ability is measured, the calibration races leave the list: Tokyo and Montreal are courses like the others. This replaces the folded section of FR-28.
- The board keeps the 10 best unofficial scores of a course too, and the last 10 ranked races of all courses, which race form needs.
- A race shorter than 2:00 or not ridden in one piece is no effort of its own length.

## Overview

**Par** is the time a rider should need for a course, given their ability. A race is scored against it, so that a rider of 180 W and one of 300 W can meet on one board.

This PRD works on one device, with the rider's own races. It lets the scoring be tried on real rides before a server exists, and it defines the conversion that later puts other riders' performances on your par.

Goals:

- A score that means the same for a strong and a weak rider.
- Par known before the start, and visible during the race.
- The same functions usable by the server, which has to check every score.

## Scope and non-goals

In scope:

- Par, the score, and race form
- Scored race courses
- The par ghost, and the conversion of a performance onto your par
- A board of your own races on each course

Out of scope:

- Other riders, the global board, accounts, the server, and the API
- Badges for long endurance events
- Raw-time boards shared between riders. The personal table of FR-25 stays on routes outside Race.
- Scaling time, gradient, or resistance during the ride. The rider rides the real course.

## Par

Par is the time the speed model gives for the course at **one steady power**, the power the rider's ability predicts for that time:

```
P(T) = (CP + W′ / T) · f(T)
f(T) = 1                    for T ≤ 20 min
f(T) = (20 min / T)^0.11    for longer
```

`T` is par itself, so it is found by repeating: assume a time, ride the course at `P(T)` in the model, and take the result as the new `T`, until it changes by less than 0.1 s.

- The model starts from rest and includes the course's wind, at 100 % difficulty.
- Rider mass, bike mass, CdA, and crr are those of the ride. Par and the actual time use the same values, so they largely cancel.
- `f` allows for CP overestimating what can be held for long: a power law of the time. Set against the median records of 144 male professionals, with CP and W′ fitted to the same riders, it is within 1 % at 1 and 2 hours, 2 % at 3, and 3 % at 4. Amateurs probably fade more, so the values may still change. The same curve is used to raise and confirm the ability (FR-28.3).
- Version 1 of the formula faded from 40 min by `^0.07`. Its scores still rank where par was 20 minutes or less, since it is unchanged there.
- Par uses the ability at **Start** (FR-28.10). A rise during the ride does not change the score.
- Par is also known at every position on the course: the time at which the par ride reaches it.

## Race courses

The owner marks built-in routes as race courses. Imported routes are never scored. A race course can be ridden at full power nearly all the way: it has no significant downhill, as a guide nothing steeper than −2 % for more than a few hundred metres. Its par for a rider of 2.8 W/kg is 2 to 120 minutes. It can be ridden seated: no wall that would have to be taken standing.

On desktop and tablet the list has a **Map** view, when map background is on. It opens fitted to all courses, and can be moved and zoomed. Each course is named there with its par, and pressing it chooses the race. Courses too close to tell apart share one label.

At launch there are about eight: the two calibration courses (Tokyo and Montreal), three of 3 to 8 minutes (Zurich-short, which also stands in for Tokyo, among them), two of 20 to 30 (Albispass and Porto), and two long climbs (Col de la Madone and Kotor). More are added as riders arrive. A course that changes, in its road or wind, is a new course with a new board (FR-25.1).

The **Race** choice of the start dialog lists them, each with its length, ascent, your par, and your best score. The two calibration courses come first until the ability is measured. Every race opens with the warm-up (FR-28.13), and the ready screen shows par.

## The score

```
score = (time − par) / par
```

It is shown as time and percent, "−0:48 · −2.1 %". Negative is under par, which is better. The race time and whether a ride counts are as in FR-25: the clock runs through pauses.

| Ability at Start | Result |
| ---------------- | ------ |
| Measured | A score that ranks |
| Entered or provisional | A score marked "unofficial", with the place it would have had |
| None | The time only, with a button to the calibration races |

The attempts that make the first measurement (FR-28) have no score. Riding the same course again does.

### Far under par

The **equivalent power** of a ride is the steady power with which the model gives its time. When it is more than 5 % above `P(time)`, the ride does not rank: the ability was too low. The rider is told "You're stronger than we thought", and the ride raises the ability. The limit is in power, not in time, because 5 % more power saves far less time on a flat course than on a climb.

### A race is an effort

A race ridden in one piece (no pause, auto-pause, reload, or gap in the power of more than 5 s) is an effort of its own length for FR-28.3: under 5 minutes it raises W′, otherwise CP. So every hard race makes the next par harder.

## Race form

A rider's form is their recent racing as one number: the equivalent power as a share of `P(time)`, for example "101 %". It is the average of the best 5 of the last 10 ranked races, over all courses, and needs 3. It is in power for the same reason as the limit above, so that flat courses and climbs weigh alike. The **Race** dialog shows it under the threshold power.

## Your board

Each race course has a board of your own ranked races, best score first, 10 in all: rank, score, time, par, date, and threshold power at the time. Unofficial scores are listed below it. It takes the place of the FR-25 table on race courses. An entry can be deleted after a confirmation; an ability it raised stays.

Each entry also keeps the par at every position, the versions of the speed model and of the par formula, and the setup, so that it can be converted and checked later. A change of either version keeps old entries and marks them, and they no longer rank.

## Ghosts

**The par ghost** rides the par ride. The gap reads "8 s under par" or "12 s over par". It is on by default in a race, and replaces the FR-25 ghost there.

**Your best ghost** rides your best score on the course, converted to today's par. It can be switched on beside the par ghost.

**Conversion.** A performance by someone with another ability, including yourself last month, is placed on your par position by position:

```
ghost time(x) = their time(x) · your par(x) / their par(x)
```

A rider who was 2 % under their par at a point has a ghost 2 % under yours there, and it finishes with exactly their score.

## Functional requirements

1. **FR-29 Par, scores, and ghosts**
   1. **FR-29.1 Par.** A pure function from course, ability, and setup to the time at every position.
   2. **FR-29.2 Race courses.** The mark on built-in routes, and the list in the Race dialog.
   3. **FR-29.3 Score.** Score, eligibility, unofficial scores, and equivalent power.
   4. **FR-29.4 Effort.** A race in one piece updates the ability, and a result far under par does not rank.
   5. **FR-29.5 Board.** Store, ranking, and display, before and after the race.
   6. **FR-29.6 Ghosts.** Conversion, the two ghosts, and the gap.
   7. **FR-29.7 Race form.**
   8. **FR-29.8 Coach folder.** The ride summary gets par, score, and rank, or why there is none.
   9. **FR-29.9 Documentation.** README, user guide, and the coach folder skill.

## Non-functional requirements

| Area | Requirement |
| ---- | ----------- |
| Speed | Par for a 30 km course takes under 200 ms on a mid-range phone. |
| Shared code | Par, score, and conversion have no browser dependencies, so that the server can run them. |
| Privacy | Nothing leaves the device. |
| Accessibility | The board is a real table. Under and over par are told by sign and words, not colour alone. |
| Code | TypeScript in strict mode, pure and unit-tested. |

## Acceptance criteria and test plan

- [x] A ride at exactly `P(par)` watts, held steadily, scores 0.0 % within 0.2 %.
- [x] More threshold power gives a shorter par, and more mass a longer par on a climb.
- [x] A change of 5 kg changes the score of a ride at the same power by less than 1 % on each race course.
- [x] A converted ghost finishes with the score of its original.
- [x] A ride more than 5 % above its expected power does not rank and raises the ability.
- [x] Entered and provisional abilities give unofficial scores.
- [x] Against the mock: two races on one course give a ranked board, both ghosts, and a form after three.
- [ ] On the trainer: after ten real races, the scores on short, long, flat, and climbing courses are of a similar size.

## Changes to other documents

When the feature lands: the route races PRD (race courses use this board), README, user guide, coach skill, `RELEASE_HISTORY.md`, `package.json` (MINOR), and the status line here.

## Open questions and future work

Open questions:

- [ ] Are 5 %, the best 5 of 10, and the long-ride factor right? They need real rides.
- [ ] A board ranks by time against par, and form is in power. Is that understandable, or should both be in power?
- [ ] A steady-power par can be beaten a little by pushing harder uphill and into the wind. Is that welcome as skill?

Future work: the global board with other riders' ghosts, endurance badges, and featured courses of the week.
