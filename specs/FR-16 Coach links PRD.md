# Coach links – PRD

Dec 20, 2026 · @You

Extends the [coach folder PRD](FR-14%20Coach%20folder%20PRD.md). Requirement IDs continue the numbering (FR-16, after FR-15 in the [route library PRD](FR-15%20Route%20library%20PRD.md)).

**Status: built.** Decisions taken while building:

- The banner is enough: the parameter dialog does not open by itself after a link with `p.` values. The values are in the banner's Details when they were changed, and the rider can open the workout in the picker to check them.
- The published address for a coach without `profile.json` is `https://sebastian504.github.io/trainer-app/`, as in the skill.
- The wait for another tab stays 400 ms. The ride history shows no mark for link rides: `origin` is in the files.
- A `p.` value between two steps of the parameter is moved to the nearest step, and listed in the details, because the parameter dialog would refuse it.
- The hash is read and removed from the address bar when the link is received, not when it is applied, so a link that waits behind a dialog is not lost to a second hashchange or applied twice after a reload.
- A link waits for the question about an interrupted ride too, and Start with a link's banner showing rides what it selected, without the "Start a ride" dialog.

## Overview

The coach folder lets a coach put workouts and routes into the rider's library, but it cannot say "ride this now". The rider has to open the app, find the item, and select it. And a coach that has no access to the folder, such as a coach in a chat window, cannot reach the app at all.

This feature adds **coach links**: a link the coach gives to the rider in the chat. Clicking it opens the app with one thing already selected:

- a workout from the library, with parameter values the coach chose,
- a route from the library, or
- a **custom workout** that is carried inside the link and is not in the library.

The link only **selects**. It never starts a ride, never changes the library, and never changes what the rider has stored. The rider presses Start, as always. Starting a ride needs a click anyway (Web Bluetooth and the trainer connection need one), so there is nothing to gain from trying to start by itself.

Goals:

- Let a coach say "ride this now" in one click, with no folder and no account.
- Let a coach prescribe a one-off workout without adding it to the library. A coach that wants the workout kept uses the folder.
- Never change the rider's library, stored parameter values, or profile through a link.
- Never disturb a ride that is on.
- When a link does not work, tell the rider in plain words, and give them the technical facts to paste to the coach.

## Scope and non-goals

In scope:

- The link format: workouts and routes by id, parameter values, and the custom workout
- What the app does with a link: when it is applied, what is selected, what is shown
- Errors and what the rider sees for each
- Handing a link to an app tab that is already open
- The coach `SKILL.md`: the link format, the ids and signatures of the built-in items, and when to use a link and when to use the folder
- `appUrl` in `profile.json` and `id` on routes in `library.json`

Out of scope:

- Starting a ride from a link, and connecting to the trainer from a link
- Saving a custom workout, or a route, to the library from a link (use the folder)
- Links that carry a route file, or a workout and a route together
- A "copy link" button or any other link generator in the app (see Link building)
- Short links, link signing, and expiry
- Changing the rider's profile, FTP, settings, or history from a link

## Behaviour

### The link

A link is the app's address followed by a hash made of `key=value` pairs joined by `&`:

```
<appUrl>#workout=builtin:sweet-spot-blocks&p.ftp=250&p.blocks=4
<appUrl>#route=builtin:mt-ventoux
<appUrl>#custom=%7B%22name%22%3A%22Over-unders%22%2C...%7D
<appUrl>#customz=<base64url of the raw-deflated JSON>
```

| Key | Value |
| --- | --- |
| `workout` | A workout id from the library, for example `builtin:vo2max-intervals` or `user:3`. |
| `route` | A route id from the library, for example `builtin:mt-ventoux`. |
| `custom` | A workout file ([workout format](../docs/workout-format.md)), as JSON, percent-encoded. No tools are needed to write it. |
| `customz` | The same JSON, compressed with raw deflate (RFC 1951) and encoded as base64url without padding. Shorter, but a coach needs to run code to make it. |
| `p.<id>` | The value of the workout's parameter `<id>`, a number. Only used with `workout`, `custom`, and `customz`. |

Rules:

- **First mentioned wins.** The first of `workout`, `route`, `custom`, and `customz` in the hash decides what the link is. Later ones are ignored. The details for the coach say so. A `p.` value belongs to the winner and may come before or after it; with a route, it is ignored.
- A key that appears twice: the first one counts. Unknown keys are ignored.
- The hash is used, not the query string, so the content never goes to a server, a log, or a referrer. This matches the MVP privacy line.
- The link carries no ride settings, no profile values, and no version. The app reads what it understands.

### Parameter values

- A `p.<id>` value replaces the starting value of that parameter, including one that the app would fill from the rider's power profile. A coach may know a better FTP than the profile has.
- A value outside the parameter's `min` and `max` is moved to the nearest limit. A value that is not a number, or an id that is not a parameter of the workout, is ignored. Each of these is listed in the details.
- The combined values are checked as the app checks them when the rider confirms the parameters: a combination that makes the workout invalid (for example, over 6 hours in total) is an error, and nothing is selected.
- The values are **not stored**. The rider's saved values for the workout (FR-13) are not read into the link's values and not overwritten by them. The values live with the selection: they are gone after a reload or when the rider selects something else.
- The rider still sees the values and can change them where they check parameters today. Whether the parameter dialog opens by itself is decided in Open questions.

### The custom workout

- The file goes through the same parser and the same checks as a workout from the folder or the import box: limits, the check with each parameter at its `min` and `max`, and the error messages with the place of the problem.
- It is **not saved**. It does not appear in the library, in favorites, or in recents. It exists as the current selection, in memory, until the rider selects something else or reloads the page.
- The ride is recorded as usual. The history entry and the ride summary say the workout came from a link (`"origin": "link"` under `workout`), so a coach reading the folder can tell it from a library workout.
- A coach that wants the workout kept writes it into `inbox/` instead. A coach that wants it kept **and** ridden now needs two steps: drop it in the folder, wait for the rider to add it, and then send a link with its id.

### When a link is applied

| Situation | What happens |
| --- | --- |
| The app is not open | It starts as usual. The link is applied when the library has loaded and the first-run onboarding, if any, is finished. |
| The app is open and idle | The link is applied. |
| A ride is on (started and not stopped, including paused) | Nothing changes. The rider sees "A coach link was ignored because a ride is on", with the details. |
| A dialog is open | The link waits until the dialog closes, and is then applied. |
| The trainer is not connected | The link is applied. Connecting is a separate step, as always. |
| The link names an item that is not in the library | An error: see Errors. |

After a link is handled, whatever the result, the app removes the hash from the address bar (`history.replaceState`). A reload, a bookmark, or the back button then does not apply it again.

### One app tab

A browser opens a clicked link in a new tab. The rider usually has the app open in another tab, with the trainer connected, and a trainer accepts one Bluetooth connection at a time. A second app tab that connects would take the trainer away from the first, or fail.

So the app tells its tabs apart. A tab that is opened with a link asks the other app tabs (through a `BroadcastChannel`, with a short wait) whether one exists:

- If one exists, the link goes to **that** tab and is applied there under the rules above. The new tab shows "Your coach's link was sent to the Trainer tab you already have open. You can close this tab", and does nothing else. It does not connect to anything.
- If none exists, or none answers in time, the new tab applies the link itself.

The rider has to switch to the old tab. A page cannot do that for them.

### What the rider sees

On success, a banner at the top of the start screen: "Opened from a link: Sweet spot blocks" (the workout, or route, or custom workout name), and a button to dismiss it. It stays until the rider presses Start, selects something else, or dismisses it. If anything was changed or ignored (a value moved to a limit, an unknown parameter, a second item in the link), the banner has "Details".

On failure, a dialog with two parts:

1. **A short message in plain words**: what did not work and what the rider can do. No ids, no error codes.
2. **Details for your coach**: a block of plain text and a Copy button. It holds the problem code, what the app found, the first 300 characters of the link as received, and the parser's messages for a custom workout. The rider pastes it into the chat with the coach.

Every case in the list below uses the same two parts.

### Errors

| Code | Plain message | Details hold |
| --- | --- | --- |
| `link.unknown-workout` | "This link points to a workout that is not in your library." If the id looks like a workout in `inbox/` that was not added yet: "Press Start to add what your coach put in the folder, then open the link again." | The id, and the ids in the library |
| `link.unknown-route` | The same, for a route | The id, and the ids in the library |
| `link.custom-invalid` | "Your coach's workout is not valid, so nothing was selected." | The parser's messages, with the places |
| `link.custom-unreadable` | "The link looks cut off or damaged. Ask your coach for a new one." | What failed (JSON, percent-encoding, inflate) and the length of the link |
| `link.custom-too-large` | "This workout is too big to open from a link." | The size after decoding, and the limit |
| `link.params-invalid` | "These values do not work together, so nothing was selected." | The values and the validation message |
| `link.empty` | "This link does not say what to open." | The hash as received |
| `link.busy` | "A coach link was ignored because a ride is on." (a banner, not a dialog) | What the link said |

Link problems are also written to the session log (FR-14.11), so a coach that reads the folder can see them without the rider copying anything.

## Link building

A coach cannot press a button in the app, so the app has no link generator. The `SKILL.md` has what a coach needs to build the link without the app:

- The format above, with the base address (`appUrl` from `profile.json`, or the published address if the coach has no folder).
- The built-in items, as a table: id, name, one line on what it is, and the signature of its parameters, as `id (unit, min to max, default)`. The table is a snapshot of the built-ins when the skill was written, and the skill says so. Items the rider added are in `library.json`, which has their ids too. Routes get an `id` there (FR-16.10).
- For a custom workout, how to make `custom` (percent-encode the JSON) and, for coaches that can run code, `customz` (a short Python and a short Node snippet).
- A rule of thumb on length: keep a link under 2000 characters, because chat programs shorten or break long ones. A workout that does not fit is better dropped into the folder.

## Functional requirements

1. **FR-16 Coach links**
   1. **FR-16.1 Parsing.** The hash is read once at launch and on `hashchange`. Pairs are split at `&` and `=`, keys and values are percent-decoded, the first of a repeated key counts, and unknown keys are ignored. The parser is a pure function of the hash text.
   2. **FR-16.2 First wins.** Of `workout`, `route`, `custom`, and `customz`, the first in the hash is the subject. The others are ignored and named in the details.
   3. **FR-16.3 Library items.** A `workout` or `route` id is looked up in the library as it is at that moment, built-in and added. A hit selects the item exactly as if the rider had chosen it in the picker, without starting. A miss is `link.unknown-workout` or `link.unknown-route`.
   4. **FR-16.4 Parameters.** `p.<id>` values are applied as in Parameter values: clamped, unknown ids and non-numbers ignored, the combination checked, nothing stored, and the rider's saved values for the workout untouched.
   5. **FR-16.5 Custom workout.** `custom` and `customz` are decoded and parsed with the workout parser and its limits. The decoded size is limited to 64 KB, enforced while inflating, so that a small `customz` cannot expand without bound. The result is selected as the current workout and is not saved anywhere.
   6. **FR-16.6 Origin.** A ride of a custom workout is recorded with `"origin": "link"` in the ride summary and in the history entry. A workout with an id from the library is unchanged.
   7. **FR-16.7 Timing.** The link is applied under When a link is applied. A ride that is on is never changed. The hash is removed from the address bar after every outcome.
   8. **FR-16.8 One tab.** A tab opened with a link asks other app tabs through a `BroadcastChannel`, waits at most 400 ms, and hands the link over if one answers. The receiving tab applies it under FR-16.7. The new tab then shows the hand-over message and never connects to Bluetooth.
   9. **FR-16.9 Messages.** Every outcome has the banner or the dialog from What the rider sees. A dialog has a plain message and Details for the coach with a Copy button. The text of both lives with the error codes in one place, and a code is written to the session log.
   10. **FR-16.10 Ids for coaches.** `library.json` carries an `id` on every route (the workouts have one already), and `profile.json` carries `appUrl`, the address the app is served from, so that a coach builds links for the copy the rider uses. The new fields are additive and do not change the `version` of either file.
   11. **FR-16.11 Skill.** A separate skill, `skills/trainer-coach-links/SKILL.md` (written by the app to `coach-links/SKILL.md` in the folder), describes links as in Link building, including the table of built-ins, and tells the coach when to use a link and when to use the folder. The table is generated from the built-in workout and route files by `scripts/build-docs.mjs`, so it cannot differ from them in the repository.
   12. **FR-16.12 Safety.** Nothing in a link is executed or inserted as HTML. Names and notes are shown as text and are subject to the same length limits as in files. A link never writes to the library, to the folder, to the stored settings, or to the profile.

## Non-functional requirements

| Area | Requirement |
| --- | --- |
| Privacy | The hash is not sent to any server. The app makes no request because of a link. |
| Safety | A link is untrusted input, since anyone can send one. The worst a link can do is select something the rider can see, and the rider still has to press Start. Out-of-range values are caught by the parser's limits and the trainer's power range, as for any workout. |
| Resilience | A malformed link never throws into the app. It ends in one of the errors above, and the app is usable as before. |
| Size | Decoded custom workout at most 64 KB. A link up to 16 000 characters is read. The skill advises under 2000. |
| Compatibility | A browser without `CompressionStream` can still read `custom`. `customz` is inflated with it and falls back to `link.custom-unreadable` with a message that names the browser. |
| Code | The parser and the decoding are pure and unit-tested. The tab hand-over talks to a small interface so tests can use a fake channel. |

## Acceptance criteria and test plan

- [ ] `#workout=builtin:vo2max-intervals` selects that workout, shows the banner, does not start, and removes the hash.
- [ ] `#workout=…&p.ftp=250` shows 250 in the parameter, even with an FTP of 200 in the rider's profile. After a reload, the stored value for the workout is what it was before.
- [ ] A value over `max` is moved to `max` and listed in the details. An unknown `p.` id and `p.ftp=abc` are ignored and listed.
- [ ] `#route=builtin:mt-ventoux&workout=builtin:sweet-spot-blocks` selects the route only, and the details say the workout was ignored. With the keys in the other order, the workout wins.
- [ ] A custom workout in `custom` and in `customz` selects the same workout, which is not in the library, favorites, or recents afterwards. A reload loses it.
- [ ] An invalid custom workout shows the plain message, and the details hold the parser's messages. Nothing is selected.
- [ ] A cut-off `customz` is `link.custom-unreadable`. A `customz` that inflates past 64 KB is `link.custom-too-large` and does not exhaust memory.
- [ ] A link with an unknown id lists the ids in the library in the details. A combination of values over 6 hours is `link.params-invalid`.
- [ ] With a ride on, a link changes nothing and the banner says so. After Stop, the same link, opened again, works.
- [ ] A link opened while a second app tab exists is applied in the first tab, and the second shows the hand-over message and has not asked for a Bluetooth device.
- [ ] A link opened before onboarding is finished is applied after it.
- [ ] A ride of a custom workout writes `"origin": "link"` in the summary and the history. A ride of a library workout does not.
- [ ] The session log in the coach folder holds the code of a failed link.
- [ ] `library.json` has an id on every route, and `profile.json` has `appUrl`.
- [ ] The table of built-ins in `SKILL.md` matches the built-in workout and route files.
- [ ] No link, valid or not, changes `localStorage`, the library, or the folder.

Test plan: unit tests in `tests/coachLink.test.ts` for parsing (order, repeats, encodings), decoding (`custom`, `customz`, truncation, the size limit), parameter handling, and the apply rules (ride on, unknown ids, library not loaded, nothing written to storage), against a fake tab channel. The skill table gets a case in `tests/docs.test.ts`. A real run in Chrome with a link from a chat client, once per release, covers the new-tab hand-over, which unit tests cannot.

## Relationship to other features

- **Coach folder (FR-14).** Links and the folder share one coach. The folder keeps things; a link says "ride this now". They meet in two places: the skill describes both, and a link to a workout the coach just wrote only works after the rider has added it. Link problems go into the same session log.
- **Workout library (FR-13).** A link by id selects what the picker would select. Parameter values follow the parameter rules of FR-13.10, with the difference that link values are never stored. A custom workout uses the same parser as a library workout.
- **Route library (FR-15).** A link by id selects a route as the picker does. Routes get an `id` in `library.json`.
- **Structured workouts (FR-10).** The custom workout is a workout file, with the same limits.
- **MVP.** The privacy line holds: a link makes no network request.

## Known gaps

- The rider has to switch to the old tab after a hand-over. A page cannot focus another tab.
- A custom workout is lost on reload. That follows from "not saved", and the coach can use the folder when that is not wanted.
- The ids in the skill's table are a snapshot. A built-in added in a later version is missing from a skill that an older app wrote (the app rewrites `SKILL.md` when its copy changes, FR-14.12).
- A coach in a chat window without the folder does not have `profile.json`, so the base address in the skill must be right for the published app. A self-hosted copy needs the rider to say where it is.

## Open questions and future work

- [ ] Is 400 ms the right wait for the other tab to answer? Too short makes two tabs, too long delays the link. (Kept at 400 ms until a real run says otherwise.)
- [ ] Should the ride history show a small mark for rides that came from a link? (Not yet.)

Future work, after this feature:

- A link that carries both a route and a workout
- A "keep this workout" button on the banner for a custom workout
- A way for a coach to ask the app which link it would build, for riders who want to share a workout with each other
