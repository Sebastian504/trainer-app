# Route overview map – PRD

Dec 23, 2026 · @You

Extends the [route library PRD](FR-15%20Route%20library%20PRD.md), which made the route picker a searchable list, and uses the map source of the [route map PRD](FR-20%20Route%20map%20PRD.md). Requirement IDs continue the numbering (FR-23, after FR-22 in the [zones PRD](FR-22%20Zones%20PRD.md)).

**Status: implemented (FR-23.1 to FR-23.16). Trying it on a tablet, with the filter values, is still to do.**

## Overview

The route picker is a list. It answers "which of my routes is 20 km long?", but not "where is it?". This feature adds a second view of the same routes: a map of the world with a marker at the start of each route. The rider zooms and pans to a region, opens a marker to a small card with the facts of the route, and starts the ride from there. The list stays as it is.

Goals:

- Choose a route by where it is.
- Look like the map of the ride view.
- Show the same facts and estimates as the list, under the same filters.
- Stay a static page: no account, no API key, no new dependency.

## Scope and non-goals

In scope:

- A **List / Map** switch in the route picker
- A world map with five zoom steps, panning, and an overview inset
- Markers at the route starts, merged where they overlap
- A card for a route, with its line on the map
- Screens of at least 700 px width and 500 px height (desktop and tablet)

Out of scope:

- Small screens, including phones in landscape
- Free (continuous) zoom, and zoom steps closer than the local one
- Route lines on the map for routes whose card is not open
- Export, delete, and the large preview from the map: they stay in the list
- Searching for places, and showing the rider's own location
- Downloading maps for offline use

## The map

### Zoom steps

| Step      | Tile zoom | Ground across 1200 px, at 46° north | Shows                                 |
| --------- | --------- | ----------------------------------- | ------------------------------------- |
| World     | 2         | the whole world                     | Which continents have routes          |
| Continent | 4         | about 8,000 km                      | Which countries have routes           |
| Country   | 6         | about 2,000 km                      | Groups of routes, such as in the Alps |
| Region    | 9         | about 250 km                        | Single passes                         |
| Local     | 12        | about 32 km                         | The line of a selected route           |

The steps are fixed. There is nothing between them, so only tiles of five zoom levels are ever requested, and the markers have five layouts.

The map wraps from east to west, and the markers repeat with it. It does not pan beyond its northern and southern edges.

### Where it opens

The map opens where the rider left it (step and centre), stored on the device. The first time, it opens at the country step, centred on the start of the most recently ridden route. If no route has been ridden, it opens at the continent step, centred on the largest group of routes.

### Markers and groups

A marker sits at the start of its route. A favorite has a star on its marker.

Markers closer than 44 px are merged into one marker with the number of routes. The merging depends on the zoom step only, not on the position of the map, so groups do not change while panning.

- Above the local step, clicking a group moves to the next step, centred on the group.
- At the local step, clicking a group opens a short list of its routes. Choosing one opens its card.

### The card

Clicking a marker opens a card next to it, roughly square, with:

- The name, with "yours" for an imported route
- The elevation profile thumbnail
- Length, ascent, and average gradient
- The estimated time, when an FTP is set (FR-15)
- "ridden 3 days ago", when the route has been ridden
- The favorite star
- **Start ride** (the main action) and **Details**

**Details** switches to the list with the route's row expanded, where Export, Delete, the preview, and the numbers behind the estimate are.

One card is open at a time. A click on the empty map or Escape closes it. A card stays inside the map area: near an edge, it opens to the other side of its marker.

While a card is open, the route's line is drawn on the map. A built-in route is loaded at that moment (FR-11.12). If it cannot be loaded, the card stays, without the line, and shows the message the list shows today.

### A selected route

A route with an open card is selected. Selecting it moves the map to the local step, with the route centred beside its card. A route too long for the step (such as 85 km) is cut off at the edges, and its start stays on the map.

Closing the card puts the map back to the step and position it had before the first route was selected. Choosing another route while one is selected keeps that position. Zooming by hand while a route is selected gives it up: the map then stays where the rider takes it. The stored position (see Where it opens) is the one before the selection.

### Overview inset

In the bottom left, a small picture of the whole world has a rectangle where the map is. It is an indicator only and takes no clicks.

### Appearance

The tiles come from the same source as the ride view (OpenTopoMap, FR-20), dimmed and tinted towards pine. The filter of the ride view is too dark here: at low zoom, sea and mountains both turn nearly black and coastlines are lost. The overview therefore has its own, brighter filter. Markers, groups, and the card follow the [style guide](styleguide.md).

## Functional requirements

1. **FR-23 Route overview map**
   1. **FR-23.1 View switch.** The route picker has a **List / Map** switch. **List** is the default, and the last choice is stored on the device. In map view, the dialog takes nearly the whole screen.
   2. **FR-23.2 Screen size.** The switch is shown only when the window is at least 700 px wide and 500 px high. Below that, the picker shows the list, and the stored choice is kept for when the window is large enough again.
   3. **FR-23.3 Map.** The map shows the world in Web Mercator, north up, with tiles from the source of FR-20 and the overview filter. It has the five zoom steps above.
   4. **FR-23.4 Pan and zoom.** The map pans by dragging with mouse or finger. It zooms one step with the **+** and **−** buttons, the scroll wheel, a pinch, or a double-click. The wheel, pinch, and double-click keep the point under the pointer in place. One wheel or pinch gesture moves one step. A drag that ends on a marker does not open it, and no gesture on the map closes the dialog.
   5. **FR-23.5 Opening position.** As in Where it opens. The position is kept while switching between list and map.
   6. **FR-23.6 Markers and groups.** As in Markers and groups. Every route of the picker has a marker. The built-in index, written at build time, contains the start of each built-in route, so that no route file is loaded for the markers.
   7. **FR-23.7 Card.** As in The card. The facts, the estimate, and the favorite are those of the list row, and change with them (FTP, effort, and settings).
   8. **FR-23.8 Route line.** The line of the route with the open card is drawn on the map, with the dark outline of FR-20.5.
   9. **FR-23.9 Search and filters.** The search field, the pills, the FTP line, and the count apply to both views. A filtered-out route has no marker and is not counted in a group. Sort and Recent belong to the list only. Filtering does not move the map. When routes match but none is in view, the map says so and offers **Show them**, which moves to the closest step that holds all of them, or else to the world step.
   10. **FR-23.10 Room for the map.** In map view, the FTP line is in the title line, the dialog closes with a **×** button at the top right in place of **Back**, and **Add a route** is left out: routes are added in the list.
   11. **FR-23.11 Overview inset.** As in Overview inset.
   12. **FR-23.12 Attribution.** The map shows the attribution of FR-20.7, in the bottom right corner.
   13. **FR-23.13 Setting and offline.** With **Map background** (FR-20.6) off, the Map choice is disabled, with a hint that it needs the setting, the picker shows the list, and no tile is requested. Offline, the map works with the tiles the browser has cached, and missing tiles leave their place empty (FR-20.8). Markers, cards, and Start ride work as always.
   14. **FR-23.14 Considerate loading.** Tiles are requested only while the map view is open, for the area in view and at most one ring of neighbours, and are cached as in FR-20.9. The inset needs one tile of the whole world.
   15. **FR-23.15 Keyboard and screen reader.** With the map focused, the arrow keys pan, and **+** and **−** zoom. Markers and groups are buttons that are reached with Tab and named with the route or the number of routes. A marker that gets focus is brought into view. Escape closes the card or the group list first, and the dialog second. The list remains the complete alternative.
   16. **FR-23.16 Selected route.** As in A selected route.

## Non-functional requirements

| Area       | Requirement                                                                                                  |
| ---------- | ------------------------------------------------------------------------------------------------------------ |
| Smoothness | Panning stays smooth with 200 routes on a mid-range tablet.                                                  |
| Size       | The code adds under 6 KB gzipped. The built-in index grows by under 50 bytes per route.                      |
| Code       | TypeScript in strict mode. No map library. Projection, zoom around a point, and grouping are pure and tested. |
| Targets    | Markers, groups, and buttons are at least 44 px.                                                             |
| Privacy    | As in FR-20: the tile server sees the IP address and the area looked at. No route or ride data is sent.      |

## Changes to other documents

When the feature lands:

- `CLAUDE.md`: the named exception for map tiles covers the route overview too.
- [Route map PRD](FR-20%20Route%20map%20PRD.md): panning and zooming by hand exist in the overview, not on the ride maps.
- [Route library PRD](FR-15%20Route%20library%20PRD.md): the picker points to this PRD for its map view.
- The **Map background** setting's note, `README.md`, and the user guide: the overview, and that it loads map pictures of the areas looked at.
- `RELEASE_HISTORY.md` (0.15), `package.json` (MINOR), and the status line here.

## Acceptance criteria and test plan

- [ ] All routes appear at their start, at each of the five steps, and Nufenen and Gotthard are one group at the country step and two markers at the region step.
- [ ] Selecting a route shows its line at the local step beside the card, and closing the card restores the step and position from before.
- [ ] Two routes with the same start open the group list at the local step.
- [ ] Drag, buttons, wheel, pinch, and double-click work on a laptop and a tablet, and none closes the dialog.
- [ ] A card shows the same facts and estimate as the list row, and **Start ride** and **Details** work.
- [ ] A card near each edge of the map stays fully visible.
- [ ] Filters and search change the markers and the group counts, and **Show them** brings hidden matches into view.
- [ ] The position and the List / Map choice survive a reload.
- [ ] Below 700 px width or 500 px height, there is no switch.
- [ ] With Map background off, no request goes to the tile server. Offline, markers and cards work.
- [ ] Coastlines and borders can be made out at every step.
- [ ] Unit tests pass for the grouping, the zoom around a point, the east–west wrap, the opening position, and the start coordinates in the built-in index.

## Open questions and future work

Open questions:

- [ ] Final filter values for the overview, tuned on a laptop and a tablet, per zoom step if one value does not suit all four.
- [ ] Does OpenTopoMap load fast enough while panning at the low steps?

Future work:

- A click on the overview inset to jump there
- A filter "only routes in this view" for the list
