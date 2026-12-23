# Coach folder and ride files – PRD

Dec 20, 2026 · @You

Extends the [MVP PRD](FR-01%20MVP%20PRD.md). Requirement IDs continue the numbering (FR-14, after FR-13 in the [workout library PRD](FR-13%20Workout%20library%20PRD.md)).

**Status: built, written after the fact.** This PRD describes what the app does today (commits 51a9eec to 79a244d), so that the other PRDs can point at it. Where the code does not yet do what this document says is needed, the gap is listed under "Known gaps". It supersedes the MVP's line that the app has no network or file output beyond one downloaded .fit file: the app now also writes ride files to a folder the rider chooses.

## Overview

The rider shares one folder on their computer with the app. A coach, human or AI agent, works through the same folder, with no server, no account, and no API:

- The coach **writes** workouts and routes into `inbox/`. The app offers them to the rider, who adds them to the library or says "later".
- The app **writes** every finished ride (a summary, the per-second data, and the .fit file), the rider's profile (tested FTP, masses, gearing), the list of everything the rider can ride, and a log of connection events.

The folder is the whole interface. A file called `SKILL.md`, written by the app into the folder, tells an agent how it works (the skill is kept in `skills/trainer-coach-folder/SKILL.md`). The app uses the browser's File System Access API (`showDirectoryPicker`), so it is a Chrome, Edge, or Chromium feature on a computer.

Goals:

- Let an agent or a person plan training for the rider, using what the rider rode, with no network service between them.
- Never change the rider's library without their OK.
- Never lose or corrupt a file the coach is reading: a ride summary only exists when its other files are complete.
- Keep working if the folder is moved, the permission lapses, or the browser has no support: the app is never blocked by the folder.
- Give a coach everything it needs to diagnose a connection problem, without the rider copying text.

## Scope and non-goals

In scope:

- Choosing a folder, remembering it, and asking for permission again after a restart
- The folder layout, and what the app and the coach may write where
- The inbox: finding workouts and routes, asking the rider, filing and rejecting files
- Ride files: summary (JSON), samples (CSV), and the .fit file
- `profile.json`, `library.json`, and session logs
- The `SKILL.md` that explains all of it to an agent

Out of scope:

- Any network service, cloud sync, or Strava upload
- Phones and browsers without the File System Access API (the feature is hidden or explained, the app works as before)
- Watching the folder while the app runs. The app looks at defined moments (below)
- A coach editing or deleting what the app wrote
- Workouts or routes leaving the app other than through the existing export
- What the coach does with the data

## Folder layout

| Path | Written by | Content |
| --- | --- | --- |
| `SKILL.md` | App | Instructions for an agent |
| `profile.json` | App | The rider's facts: tested FTP, masses, gearing |
| `library.json` | App | Every workout and route the rider can ride, built-in or added |
| `inbox/` | Coach | Workouts (`.json`) and routes (`.gpx` or route files) waiting for the rider |
| `inbox/done/` | App | Files that were added, with a time stamp in front of the name |
| `inbox/rejected/` | App | Files that could not be used, each with `<file>.error.txt` |
| `logs/` | App | One text log per app session, named for its start (UTC), the newest 20 kept |
| `rides/` | App | Three files per finished ride: `.json`, `.csv`, `.fit` |

The coach writes only into `inbox/`. The app never edits or deletes what the coach put in `inbox/` except to move it into `done/` or `rejected/`.

## Behaviour

### Choosing and remembering the folder

The rider opens ☰ → Coach folder and picks a folder. The browser refuses the home folder itself, Downloads, and system folders, so the dialog tells the rider to pick an empty folder of their own. The app stores the folder handle in IndexedDB. After a browser restart the permission lapses: the app shows "the browser needs your OK again" and asks for it on the next click (the Start button, or the Coach folder dialog). The rider can forget the folder.

When a folder is chosen, the app creates `inbox/`, `done/`, `rejected/`, and `rides/`, writes `SKILL.md`, writes the rides it still has in its history (the last 30, see [FR-27](FR-27%20Ride%20history%20PRD.md); oldest first, skipping any already present), writes `profile.json` and `library.json`, and looks in `inbox/`.

If access is lost later (the folder was moved or the permission withdrawn), the app says so once, goes back to "needs permission", and carries on. Nothing about a ride depends on the folder.

### The inbox

The app looks in `inbox/` when the app launches and when the rider presses Start. It does not watch the folder. Files whose names start with a dot, and sub-folders, are ignored.

For each file the app decides what it is, by the same code the importers use:

- It is a **route** if it starts with `<`, ends in `.gpx`, or is JSON with `format: "trainer-app-route"`.
- Otherwise it is read as a **workout**.
- A file over 12 MB, or one that is not valid, is moved to `inbox/rejected/` with an `.error.txt` that says what is wrong, for example `Workout: segments[2].watts: must be a whole number from 1 to 2000` or `Route: trkpt 14: no elevation`. The rider sees "N files in the coach folder could not be read".
- A workout identical to one in the library (same content), or a route with the same name, length, and ascent, is filed into `done/` without asking.
- Everything else is listed in a dialog: "N new items in the coach folder", with title, kind, and a one-line detail for each, and two buttons, **Add to my library** and **Later**. Nothing is added without the rider's choice.
- On Add, the item goes into the workout or route library and the file moves to `done/` with a time stamp in front of its name. An item the library refuses is reported by name with the reason, and its file stays where it is.
- On Later, the file stays in `inbox/` and is not offered again until the app is reloaded.

A route file's name, without its extension, is the route's name unless the GPX has its own name.

### Rides

When the rider stops a ride, the app writes it to `rides/` as three files with one base name:

- `<base>.fit`: the file for Strava (MVP FIT section), not meant for a coach.
- `<base>.csv`: one row per second the timer ran, with the columns described in `SKILL.md`. Empty cells are missing readings.
- `<base>.json`: the summary, written **last**, so that if it exists the other two are complete.

The base name is `YYYY-MM-DD-HHMM-<name>` in the rider's local time: the route's name for a route ride, the workout's name for a workout, `ride` for a free ride. A second ride that starts in the same minute with the same name gets `-2` after the name, a third `-3`, and so on. A ride already present (same `id` inside the summary) is not written again.

The summary holds the totals (time, distance, speeds, power, cadence, heart rate), normalised power, intensity factor, and TSS (the last two need an FTP and 30 s of power), the kind of ride, the route or workout details (per-step planned and ridden time, target and average power, FTP test results, difficulty, skipped distance), the FTP used, and the rider's setup. `SKILL.md` documents every field and is the reference. Distance and speed are virtual, power and cadence are real. A ride with no samples, or one that is not finished, is not written.

### profile.json and library.json

`profile.json` is rewritten after every ride and when the folder is chosen. It holds the tested FTP (with date and source) once there is one, the rider and bike mass, the chainring and cog, and the gear preset.

`library.json` lists every workout (name, description, built-in or not, length in minutes with the default values, and the parameters a rider confirms) and every route (name, built-in or not, length, ascent, and average gradient). The app rewrites it at launch, when Start is pressed, and after the rider adds something from the inbox, and only when the content changed (ignoring its time stamp).

### Logs

For each app session the app writes `logs/<UTC start>.log`: the browser, the state and name of each device, the errors the rider sees at that moment, and every connection event, with a UTC time stamp, oldest first. It writes the log a second after a connection change or an error. The newest 20 logs are kept. Failing to write a log never shows an error to the rider.

## Functional requirements

1. **FR-14 Coach folder**
   1. **FR-14.1 Support.** The Coach folder entry is in the ☰ menu. Where `showDirectoryPicker` does not exist, the dialog says to use Chrome, Edge, or Chromium on a computer, and nothing else changes.
   2. **FR-14.2 Choosing.** The rider picks a folder from a click. The app remembers it across restarts (IndexedDB) and creates the layout above, `SKILL.md`, and the first files. Cancelling the picker changes nothing. A folder the browser refuses shows the browser's reason.
   3. **FR-14.3 Permission.** After a restart the state is "needs permission". The app asks again on the next click (Start or the dialog), never on its own. The rider can forget the folder. Losing access mid-session moves the state to "needs permission" with one message, and the app continues.
   4. **FR-14.4 Inbox timing.** The app scans `inbox/` at launch (when permission is already granted) and when Start is pressed. It does not watch the folder, and never blocks Start on the result.
   5. **FR-14.5 Classification and checks.** As in The inbox: route versus workout, the 12 MB limit, the same parsers as the importers, and rejection with an `.error.txt` that names the problem and the place.
   6. **FR-14.6 Duplicates.** Identical workouts and routes are filed into `done/` silently, once.
   7. **FR-14.7 Asking.** New items are offered in one dialog with Add and Later. Nothing enters the library without Add. A refused item is reported by name and stays in `inbox/`. "Later" lasts until the next launch.
   8. **FR-14.8 Ride files.** On Stop, the app writes the `.fit`, the `.csv`, and then the `.json`, with the names in Rides. The summary is last. A write failure moves the state to "needs permission" and never disturbs the ride, the download, or the saved history.
   9. **FR-14.9 Earlier rides.** When a folder is chosen, and from a "Save history to folder" button, the app writes the rides in its history that are not in the folder yet, oldest first, and says how many it wrote.
   10. **FR-14.10 Profile and library.** `profile.json` and `library.json` are kept as described in Behaviour.
   11. **FR-14.11 Logs.** Session logs are written as described, keep the newest 20, and fail silently.
   12. **FR-14.12 Skill.** `SKILL.md` in the folder is the app's copy of `skills/trainer-coach-folder/SKILL.md`. It is the reference for the file formats a coach reads and writes, so a field is documented there and not copied into the PRDs.
   13. **FR-14.13 Safety.** The app never writes outside the chosen folder and never deletes a file other than the oldest logs (beyond 20) and the inbox file it has just filed. No file name or content from the folder is ever executed or shown as HTML.

## Non-functional requirements

| Area | Requirement |
| --- | --- |
| Privacy | The folder is the rider's own and is shared with whatever reads it. Nothing leaves the computer from the app. The dialog says so. Rides written to a folder an agent reads are the rider's decision, made by choosing the folder. |
| Resilience | A missing, moved, or read-only folder never stops a ride, a download, or the history. At most the folder files are missing. |
| Integrity | A summary file exists only when its `.fit` and `.csv` are complete. A rejected file is kept, with its reason, never deleted. |
| Size | Inbox files up to 12 MB. A ride's CSV is one row per second (a 3-hour ride is under 1 MB). |
| Code | The folder layer talks to a small interface (`DirH`, `FileH`), so tests use a fake folder. Classification, summaries, and the library listing are pure and unit-tested. |

## Acceptance criteria and test plan

- [ ] Choosing an empty folder creates `inbox/`, `inbox/done/`, `inbox/rejected/`, `rides/`, and `SKILL.md`, and writes `profile.json` and `library.json`.
- [ ] After a browser restart the dialog says the browser needs an OK, and one click restores access without choosing the folder again.
- [ ] A valid workout and a valid GPX dropped into `inbox/` are offered when Start is pressed. Add puts both in the library and moves the files to `done/` with a time stamp. Later keeps them and does not ask again until a reload.
- [ ] An invalid workout, a GPX with no elevation, and a file over 12 MB end in `rejected/` with an `.error.txt` naming the problem.
- [ ] A workout identical to a built-in is filed into `done/` with no dialog.
- [ ] Stopping a ride writes `.fit`, `.csv`, and `.json`, the `.json` last. A second ride in the same minute gets `-2`. A ride already in the folder is not written twice.
- [ ] Choosing the folder after rides exist writes those rides (up to 10), oldest first.
- [ ] `library.json` is rewritten only when something changed.
- [ ] A session log is written after a connection error, and the 21st log removes the oldest.
- [ ] With the folder moved away mid-ride, the ride, the .fit download, and the history work as before, and the dialog explains.
- [ ] In a browser without the API, the dialog says so and the rest of the app is unchanged.
- [ ] A coach agent reading only the folder can say what the rider rode, and which file to read to find out why the trainer would not connect.

Test plan: unit tests in `tests/coachFolder.test.ts` against a fake folder (layout, inbox, duplicates, rejection, ride files and numbering, missing-only history write, profile, logs, library) and the ride summary tests. A real run in Chrome with a real folder and an agent, once per release.

## Relationship to other features

- **MVP.** The .fit download on Stop is unchanged. The folder adds the summary and CSV beside the same file. The MVP privacy line is read as "the app makes no network request to anyone and sends nothing off the computer", which still holds.
- **Structured workouts (FR-10) and workout library (FR-13).** The workout files a coach writes use the same format and the same checks. The library PRD adds `category`, FTP, CP, and W′ to `library.json` and `profile.json` and to the skill.
- **Climbs (FR-11).** Route files and GPX arrive the same way.
- **Connection errors (FR-1.6).** The log in `logs/` is the same text the app builds from the errors it shows the rider.

## Known gaps

- `SKILL.md` is written only when a folder is chosen. After an app update that changes the skill (the workout library PRD does), the copy in an existing folder stays old. The app should rewrite it at launch when its content differs.
- The `SKILL.md` text for the critical power tests describes three separate built-in files. It must be replaced when the library PRD's single CP test and series arrive (FR-13.19).
- Nothing tells a coach which app version wrote a file. The files carry `format` and `version`, but not the app's own version.
- Folder access needs a click after every browser restart, so a coach's files wait until the rider presses Start or opens the dialog. That is a browser rule, not something the app can remove.

## Open questions and future work

- [ ] Should the summary carry the app version, so that a coach can tell which behaviour produced a ride?
- [ ] Should a coach be able to leave a short note for the rider (shown with the item in the inbox dialog), beyond the workout's own description?
- [ ] Should the app watch the folder while no ride is on, so that a new item appears without pressing Start?

Future work, after this feature:

- A "coach notes" file the app shows after a ride
- Zones, a training load, and a history view in the app, from the same ride files
- A second folder for several riders or devices
