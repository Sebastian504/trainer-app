# Trainer App style guide

The app is an **instrument**: calm, large numbers, readable from 2 m. Its character comes from mountain roads: contour lines, gradient colors, and milestones. Decoration never competes with a value, and nothing moves for show.

The tokens and components live in `src/ui/styles.css`.

## Color

| Token      | Hex       | Use                                                           |
| ---------- | --------- | ------------------------------------------------------------- |
| `--bg`     | `#0c1512` | Page and value tiles (pine)                                   |
| `--panel`  | `#14211c` | Dialogs, menus, and cards                                     |
| `--line`   | `#2a3c33` | Grid lines and dividers                                       |
| `--frame`  | `#5a7568` | Borders of dialogs, cards, and inputs                         |
| `--button` | `#263b32` | Fill of secondary buttons                                     |
| `--button-frame` | `#7d9c8d` | Borders of secondary buttons                          |
| `--fg`     | `#eef5f0` | Text and milestones (chalk)                               |
| `--dim`    | `#93aa9e` | Labels and secondary text                                     |
| `--accent` | `#4ade80` | **The rider**: main action, gear, choices, connected, contour |
| `--erg`    | `#b58cff` | **The trainer in control**: everything about ERG              |
| `--free`   | `#60a5fa` | Free and simulation steps                                     |
| `--warn`   | `#fbbf24` | Warnings, and the last seconds of a step                      |
| `--err`    | `#f87171` | Errors, maximum efforts                                       |

- Green never means ERG.
- The **zone colors** (`ZONE_COLORS` in `src/zones.ts`: grey, blue, green, yellow, orange, red, purple) are a set of their own, an exception to the meanings above. They are used only on zone boxes and bars, next to a Z label or a zone name, never as a tile background or on a value.
- The **gradient scale** (`bandColor` in `src/route.ts`) is used for gradients only: blue downhill, green below 4 %, amber below 8 %, orange below 12 %, red from 12 %.
- The three tiles of the Start dialog have their own tints (purple, green, orange), so that they read as three equal choices.
- Text on a tile keeps a contrast of at least 7:1, also over the history graph.
- Tile type sizes and padding follow the rider’s field size (FR-21.9), not the window.
- On the **W′ left** tile, `--warn` means tight and a light red (`#fca5a5`, for the contrast) means it will run out, always with a line of text.

## Type

**Barlow Semi Condensed** (500, 600, and 700), shipped with the app, so no font is loaded from elsewhere. Its shapes come from road signs, and its narrow digits can be large.

- Numbers use tabular figures.
- Values are 600 or 700, everything else is 500.
- Labels are sentence case. Do not set text in all caps.
- The ride image (`src/rideImage.ts`) uses the system font, because it is drawn outside the page.

## Shape

- **One slant.** Every slanted edge leans like `/`, never like `\`. Slanted: title bar buttons, the ERG badge, the gradient and difficulty − and + buttons, the shift buttons, and the gear box. Outer edges of the screen stay straight.
- Dialogs, cards, inputs, and the device buttons keep rounded corners.
- Value tiles are not cards: they form a grid divided by 1 px lines.
- A slanted element is clipped, so it has no border or outline. Show keyboard focus with an inset bar at the bottom. A button that waits for a second key press (Skip) gets a light frame that follows the slant.

## Components

No bright rims around boxes: a light outline reads as focus or selection. Cards have a 1 px `--line` border.

| Component         | Rule                                                                                                                                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Gradient**      | Large, in its gradient color, with a wedge that rises or falls with the road. Gray while ERG holds the power. It sits in a plain card in the left column, or on the elevation profile on a route, flush with the profile’s edge. Its size and color set it apart, not its frame.                                                                                    |
| **Milestone**     | After the stones on French mountain roads (`.stone`), for **what is left**: a rounded colored head with the heading, a straight edge below it, and a chalk body with the value and its unit. Taller than wide. The head takes the color of what is being ridden: the gradient on a route, ERG or free in a workout, green in a free ride. Two at a time. On a route they stand on top of each other to the right of the map. |
| **Contour lines** | Behind the left column only. A new landscape at every launch (`src/contours.ts`). The steeper the road, the closer the lines. Never behind values.                                              |
| **Logo**          | Contour rings around a summit triangle (`src/ui/Logo.tsx`, and the same drawing in `public/icon.svg`). No stripes or bars.                                                                      |

## Small screens

Values stay, decoration goes first. Up to 640 px of height or 500 px of width, milestones are plain figures without the stone. Up to 500 px, the gradient panel turns flat and compact too, and the logo is hidden.

## Words

Sentence case, plain verbs, serial (Oxford) commas. A button says what happens (“Load ride”), and keeps that name everywhere.
