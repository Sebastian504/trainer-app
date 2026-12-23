# Route map – PRD

Dec 22, 2026 · @You

Extends the [climbs PRD](FR-11%20Climbs%20PRD.md), which draws the route as a line on an empty background and lists map tiles as future work. Requirement IDs continue the numbering (FR-20, after FR-19 in the [Strava hand-off PRD](FR-19%20Strava%20hand-off%20PRD.md)).

**Status: implemented (FR-20.1 to FR-20.9). Tuning the filter on the device and the manual tests on a phone and a real ride are still to do.**

## Overview

On a route ride, the map shows the shape of the route but nothing around it. This feature puts a dark topographic map behind the line, so the rider sees the valleys, ridges, contours, and places they are riding through. In the climb view, the map follows the rider, about 5 km across.

Goals:

- Give a sense of where the rider is: relief, contours, roads, water, and place names.
- Keep the dark look of the app.
- Stay fully usable offline: without tiles, the map is the line as today.
- Stay a static page: no account, no API key, no new dependency.

## Scope and non-goals

In scope:

- Map tiles behind the route in the climb view, the ride view, and the route preview
- A follow view in the climb view, and a switch to the whole route
- A setting to turn the map background off
- Attribution, documentation, and the privacy wording

Out of scope:

- Downloading maps for offline use, or loading tiles ahead along the route
- Turning the map in the direction of travel. North is always up.
- Panning and zooming by hand, and other zoom levels for the follow view (the [route overview](FR-23%20Route%20overview%20map%20PRD.md) has its own, the ride maps do not)
- Satellite images, a 3D view, and vector maps
- A choice of map sources in the app
- Maps in the route list thumbnails, the [ride image](FR-18%20Ride%20image%20PRD.md), and the `.fit` file

## Map source

The tiles come from [OpenTopoMap](https://opentopomap.org/about): raster tiles with contours and hill shading, built from OpenStreetMap and SRTM data, under CC-BY-SA, free and without a key. Its address is `https://{a|b|c}.tile.opentopomap.org/{z}/{x}/{y}.png`, up to zoom 17.

It is run on donations and gives no guarantee of availability. Its terms allow use in other apps as long as the server is not overloaded, for example by mass downloads. The app therefore loads only what the rider looks at. The address, the attribution, and the highest zoom are kept in one place, so the source can be changed without touching the map.

## Functional requirements

1. **FR-20 Route map**
   1. **FR-20.1 Tile background.** Every route map (climb view, ride view, and route preview) shows map tiles behind the route line, when the setting (FR-20.6) is on. The line, the ridden part, and the position dot lie on the road of the map, so the map is drawn in Web Mercator. North is up.
   2. **FR-20.2 Whole route.** The ride view and the route preview show the whole route, fitted to the map area as today, with the tiles filling the whole area, not only the box around the route.
   3. **FR-20.3 Follow view.** In the climb view (FR-11.14), the map moves with the rider, and its longer side covers about 5 km of ground, at any screen size. The rider sits back from the centre, so that about two thirds of the map along the direction of travel show the road ahead. The direction is that of the average position of the next 1.5 km, so that bends do not swing the map; where that average is within 400 m of the rider, such as before a turn back or the end, the rider moves towards the centre. The position arrives once a second, and the map glides to it over that second. It jumps with a skip (FR-11.13). Before the start, it shows the start of the route; after the end, it is centred on the end. The whole route line is drawn, clipped to the view.
   4. **FR-20.4 Follow or whole route.** While the setting is on, a button on the climb view's map switches between the follow view (**Whole route**) and the whole route (**Follow**). The follow view is the default, and the last choice is stored on the device.
   5. **FR-20.5 Dark look.** The tiles are dimmed and tinted towards the app's pine color. They are not inverted, because inverted hill shading makes valleys look like ridges. A starting point for the filter: `grayscale(1) brightness(0.4) contrast(1.3) sepia(0.6) hue-rotate(100deg)`, to be tuned on the device. The filter applies to the tiles only. The route line gets a dark outline, and both the part ahead and the ridden part stand out clearly against the map, over valleys and over bare summits.
   6. **FR-20.6 Setting.** **☰ → Settings** has a switch **Map background**, on by default, also for riders who already use the app. Under it: "Loads map pictures from OpenTopoMap, for your routes and for the areas you look at in the route overview. Its server sees your IP address and which area you look at." The setting is stored on the device. When it is off, the app sends no tile request, and every map looks and behaves as before this feature (the line, fitted to the route, with no follow view).
   7. **FR-20.7 Attribution.** A map with tiles shows "© OpenStreetMap contributors, SRTM | © OpenTopoMap (CC-BY-SA)", with links to [openstreetmap.org/copyright](https://www.openstreetmap.org/copyright) and [opentopomap.org](https://opentopomap.org). It is in the bottom-right corner of the map, never covered by the figures or the buttons, and readable. A small map may use a second line. The links open in a new tab, so a ride is never left.
   8. **FR-20.8 Offline and failures.** A tile that does not load leaves its place empty, with no broken-image mark and no message. The line, the dot, and the figures work as always. A failed tile is tried again when it next comes into view, or when the device comes back online, never in a tight loop. In the follow view, offline, the line still follows the rider.
   9. **FR-20.9 Considerate loading.** The app requests only the tiles in view, with at most one ring of neighbours so that the follow view does not show gaps. A map that is hidden (the ride view's map on a small screen) requests nothing. The zoom level is the one that matches the size on screen, so place names stay readable. Tiles are cached by the browser as the server's headers say. The service worker does not store them, and the app sends no cache-busting headers and keeps the browser's default referrer, which the tile server uses to identify the app.

## Behaviour details

- **Load on a ride.** A follow view loads new tiles only when the rider reaches new ground. A 20 km route needs an estimated 50 to 100 tiles of about 50 KB each.
- **Movement.** The map moves once per second with the position, which is about one screen pixel at climbing speed.
- **Privacy.** The rides, the route file, and the rider's figures are not sent. The tile addresses show which area is looked at, which for a home loop can be where the rider lives.

## Non-functional requirements

| Area       | Requirement                                                                                            |
| ---------- | ------------------------------------------------------------------------------------------------------ |
| Timing     | A slow or unreachable tile server never delays the ride view, the gradient, or recording.              |
| Smoothness | No dropped frames from the map on a mid-range Android phone during a 2-hour ride.                      |
| Offline    | The app works offline as before. Only the background is missing where the browser has no cached tile.   |
| Size       | The code adds under 5 KB gzipped.                                                                      |
| Code       | TypeScript in strict mode. No map library. The projection and tile selection are pure and unit-tested. |

## Changes to other documents

When the feature lands:

- `CLAUDE.md`: the rule "Nothing is downloaded, stored, or sent without the rider's click" gets one named exception: map tiles for a route, which the rider can turn off.
- [Climbs PRD](FR-11%20Climbs%20PRD.md): FR-11.8, the scope lines on tiles, the privacy row, and the future work point to this PRD.
- `README.md` and the user guide: the statements that nothing is sent to a server, and a short description of the map and the setting.
- `RELEASE_HISTORY.md` (0.12), which also says that the map is on by default and where to turn it off, `package.json` (MINOR), and the status line here.

## Acceptance criteria and test plan

- [ ] On a route with hairpins, the line lies on the road of the map at the follow zoom.
- [ ] The climb view shows about 5 km across on a laptop and on a phone, follows the rider, and jumps with Skip.
- [ ] The button switches between follow view and whole route, and the choice survives a reload.
- [ ] The line, the dot, and the figures are readable over the darkest and the brightest part of the map, from 2 m on a laptop.
- [ ] With the setting off, no request goes to the tile server, and the maps look as before.
- [ ] Offline, the route map shows the line without errors, and the tiles come back with the connection.
- [ ] The attribution is visible in all three maps, on a laptop and on a phone, and its links open in a new tab.
- [ ] A hidden map requests no tiles.
- [ ] A whole route runs against the mock trainer with the map on.
- [ ] Unit tests pass for the projection, the tile selection (whole route, follow view, tile edges, highest zoom), and the setting's default.

## Open questions

- [ ] Final filter values, tuned on a laptop and a phone. Contour heights get faint when dimmed.
- [ ] Is OpenTopoMap fast and reliable enough during a ride? If not, another topographic source takes its place.
- [ ] OpenTopoMap likes to be told who uses its tiles. The owner may send a short note.
