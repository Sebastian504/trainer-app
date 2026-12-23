# Physical gears – PRD

Dec 21, 2026 · @You

Extends the [MVP PRD](FR-01%20MVP%20PRD.md). Requirement IDs continue the numbering (FR-17, after FR-16 in the [Coach links PRD](FR-16%20Coach%20links%20PRD.md)).

**Status: implemented, tested with unit tests and the mock trainer only, not yet ridden on a real trainer.**

## Overview

Today the app assumes the bike stays in one real gear and shifts 24 virtual gears by scaling the simulation sent to the trainer (see "Virtual gearing model" in the MVP PRD). That suits a bike whose shifting is worn or missing, or a fixed cog.

Many riders have a working drivetrain on the trainer and want to shift it themselves, as on the road. This PRD adds a second gearing mode, **physical gears**, in which the rider's real gears are the gears. The app only simulates the road: it sends gradient, rolling resistance, and wind resistance, and the trainer's flywheel does the rest.

Goals:

- Let the rider choose between virtual and physical gears, in onboarding and in Settings.
- In physical mode, send the road to the trainer without any virtual-gear scaling.
- Remove every control and display that only makes sense for virtual gears.
- Leave virtual mode, and every existing ride, setting, and profile, unchanged.

## Scope and non-goals

In scope:

- A `gearing` setting (`virtual` or `physical`), with a choice in onboarding and in Settings
- Simulation parameters for physical mode
- UI changes: no gear tile, no shift buttons, no shift keys, no calibration ride, an ERG badge in the title bar
- Recording, ride summary, and profile export changes
- Documentation, mock, and tests

Out of scope:

- Detecting the rider's real gear, or reading it from the bike (no Di2 or cadence-and-speed inference)
- Computing speed from power and the road model. The trainer's reported speed is used.
- Changing how coach links work (the setting is personal, see FR-17.12)
- Any change to the [Handlebar shifter](FR-12%20Handlebar%20shifter%20PRD.md) prototype
- Switching mode in the middle of a ride

## Design

### Gearing mode

A new setting `gearing: 'virtual' | 'physical'`. Saved settings without it read as `virtual`, so nothing changes for existing riders. New riders must choose in onboarding (FR-17.1).

### Simulation in physical mode

The virtual gear factor is `k = 1`. With the existing formulas, where `m` is rider mass plus bike mass, `M` the trainer's assumed mass, `s` the road gradient, and `cw` from `cda`:

- Mode A: slope = `(m/M)·(s + crr) − crr`, `cw' = cw`, `crr' = crr`
- Mode B: slope = `(m/M)·(s + crr) − crr + cw·v²/(M·g)`, `cw' = 0`, with `v` the real speed

So the mass correction and the choice between modes A and B stay as they are (they describe the trainer, not the gearing), and `trainerMass`, `riderMass`, `bikeMass`, `cda`, and `crr` stay in Settings. Clamping to the trainer's inclination range works as before, and the "limited" indicator still shows when it applies.

Virtual speed equals the trainer's reported speed, and distance is its integral, as with `k = 1` today. The app does not model speed from power.

ERG is unaffected: a trainer holding a target power ignores gearing in both modes.

### UI

In physical mode:

- The gear tile is removed, and the Easier and Harder buttons and the arrow keys no longer shift (FR-3.2 does not apply). During an ERG step they stay, because there they change the target power by 5 W, and the buttons then read **−5 W** and **+5 W**, with the target between them.
- The Shifter button is not shown
- Settings and the menu hide, not disable, the gear table, chainring teeth, cog teeth, and calibration ride entries
- While a workout step is in ERG, a small **ERG** badge in the title bar replaces the "ERG" text the gear tile shows today

### Recording

- The FIT file never held gear data, so it is unchanged. The ride CSV has no `gear` column in physical mode. The ride keeps a `gearing` marker, so an old ride exports correctly after the setting changes.
- The simulation values the app sent are still logged as in virtual mode.

## Functional requirements

1. **FR-17.1** Onboarding asks which gearing the rider uses: **Virtual gears** (the app shifts 24 gears, the bike stays in one gear) or **Physical gears** (you shift your bike, the app only simulates the road). There is no default selection, and the rider cannot finish onboarding without choosing. Each option has one plain sentence explaining it.
2. **FR-17.2** In virtual mode, onboarding continues as today (chainring, cog, masses). In physical mode, it skips the chainring and cog steps and the "pick one gear and leave it there" text, and asks only for what physical mode needs (rider and bike mass).
3. **FR-17.3** Settings has a **Gearing** selector (Virtual gears, Physical gears) at the top of the gearing section. Saved settings without the field read as virtual.
4. **FR-17.4** In physical mode, the simulation sent to the trainer uses `k = 1` as described in "Simulation in physical mode". The mass correction, modes A and B, and the clamping are unchanged.
5. **FR-17.5** In physical mode, no gear tile is present, and the Easier and Harder buttons and the arrow keys do not shift. They remain only during an ERG step, where they nudge the target power (FR-10). The Handlebar shifter's Shifter button is hidden if that feature is present.
6. **FR-17.6** In physical mode, Settings and the menu do not offer the gear table, chainring teeth, cog teeth, or the calibration ride. Their stored values are kept, so switching back restores them.
7. **FR-17.7** Speed and distance in physical mode come from the trainer's reported speed.
8. **FR-17.8** In ERG, the title bar shows an **ERG** badge in both modes. In physical mode the badge is the only ERG indicator, since there is no gear tile.
9. **FR-17.9** The fallback for trainers that refuse a target power ("ERG steps run as gear-and-gradient steps") still applies. In physical mode its message says to shift on the bike to reach the target power shown, not to use the app's buttons.
10. **FR-17.10** The **Gearing** setting is locked during a ride: it is shown as disabled with a short reason, and can be changed once the ride has ended or before it has started.
11. **FR-17.11** In physical mode, the ride CSV has no `gear` column (the FIT file has no gear data in either mode). The ride summary's `setup` has `gearing` and leaves out the chainring, cog, and gear table.
12. **FR-17.12** The profile export includes `gearing`, so a restored profile gets the same mode. Coach links neither read nor set it.
13. **FR-17.13** The README, the in-app help, and the generated `docs/` page describe both modes and when to pick each.
14. **FR-17.14** The mock trainer and tests cover physical mode (see the test plan).

## Non-functional requirements

- No new dependency and no new permission.
- Virtual mode behaves exactly as before: no visible change for existing riders, and existing tests keep passing.
- The simulation stays pure functions in `gearing.ts`, unit tested.

## Test plan

Automated:

1. `simulationParams` with `gearing: 'physical'` gives `k = 1` outputs: for a given gradient, `crr`, and `cw`, the slope and `cw` match the formulas above, in modes A and B.
2. With `gearing: 'virtual'` the outputs are unchanged (existing tests).
3. Settings without `gearing` load as virtual. An invalid value falls back to virtual.
4. Onboarding cannot be completed without a choice, and skips the chainring and cog steps in physical mode.
5. In physical mode the controller ignores `shift()` and the arrow keys. The calibration ride cannot be started.
6. The recorder writes no gear or ratio fields in physical mode, in FIT and in CSV.
7. The profile export and restore keep `gearing`.
8. Changing `gearing` is refused during a ride.

On a trainer (manual):

1. Choose physical gears, ride on 0 % and shift the bike's gears: resistance follows the real gear and cadence, and the app shows no gear.
2. Ride a route climb in physical mode: the gradient reaches the trainer, and "limited" shows only when the trainer's range is reached.
3. Run an ERG workout step: the title bar shows the ERG badge, and power holds the target.
4. Check that the speed shown matches the trainer's own display.
5. Open the FIT file in another tool: no gear data, and no errors.
6. Switch back to virtual mode: the previous chainring, cog, and gear table are still set.

## Open questions and future work

- Does the trainer's reported speed give believable climbing speeds with rider mass `m` against its assumed mass `M`? If not, a power-based speed model would be the next step.
- Should coach links later be able to set the gearing mode (for example a coach who wants a group to ride with physical gears)? For now no.
- A way to tell the app the rider's real gear, to show it or record it, is out of scope.
