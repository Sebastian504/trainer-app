---
name: trainer-coach-links
description: Send a cyclist a link that opens the Trainer app with a workout or route already selected, so they can ride it now. Use when the user wants to be told "ride this" in a chat, wants a workout started with certain parameter values, or wants a one-off workout. Needs no account and no access to the rider's computer.
---

# Trainer app: coach links

The rider uses a web app (the Trainer app) with a smart trainer. You give them a link in the chat. When they click it, the app opens with one workout or route already selected, and they press Start. A link never starts a ride and never changes anything the rider has saved.

## The link

The base address is `https://sebastian504.github.io/trainer-app/`, unless the rider tells you they use another copy. After it come `#` and `key=value` pairs joined by `&`:

```
<base>#workout=builtin:sweet-spot-blocks&p.ftp=250&p.blocks=4
<base>#route=builtin:mt-ventoux
<base>#custom=<workout JSON, percent-encoded>
<base>#customz=<workout JSON, raw-deflated, base64url without padding>
```

| key       | value                                                                                                    |
| --------- | -------------------------------------------------------------------------------------------------------- |
| `workout` | The id of a built-in workout (table below).                                                              |
| `route`   | The id of a built-in route (table below).                                                                |
| `custom`  | A workout you write yourself (format below), as JSON, percent-encoded. No tools needed.                  |
| `customz` | The same JSON, compressed with raw deflate (RFC 1951) and encoded as base64url. Shorter, but needs code. |
| `p.<id>`  | A number for the workout's parameter `<id>`. Works with `workout`, `custom`, and `customz`, not `route`. |

- **One thing per link.** The first of `workout`, `route`, `custom`, and `customz` counts. For a workout and a route, send two links.
- **Parameters.** A `p.<id>` value replaces the starting value. Most built-in workouts have an `ftp` parameter that the app fills in from the rider's own threshold power, so leave `p.ftp` out unless you know a better number. A value outside the parameter's limits is moved to the nearest limit. An unknown id or a non-number is ignored.
- **Custom workouts are not saved.** They are gone when the rider reloads or picks something else, and the rider cannot keep them.
- **Length.** Keep the link under 2000 characters, because chat programs shorten or break long ones. Use `customz` or a shorter workout.
- **If it fails**, the app tells the rider in plain words and gives them a block of text to paste back to you. Read it, fix the link, and send a new one.
- A link is ignored while the rider is in the middle of a ride. Ask them to open it again afterwards.

## The built-in workouts and routes

This is a snapshot of the app when this skill was written, so a newer version may have more. Parameters are written `id (unit, min to max, default)`. A route's wind belongs to the route, so a link cannot set it. Workouts or routes the rider added themselves have other ids, and you cannot see them: use `custom`, or ask the rider.

<!-- prettier-ignore-start -->
<!-- built-ins:start (written by scripts/build-docs.mjs) -->

| id | name | what it is | parameters: `id (unit, min to max, default)` |
| --- | --- | --- | --- |
| `builtin:ftp-test` | Threshold test 20 min | 10 min warm-up, 3 short openers, 5 min easy, then a 20 min maximum effort. | `ftp (W, 40 to 600, 150)` |
| `builtin:ramp-test` | Ramp test | The lowest-effort threshold test, about 15 to 20 minutes. | `start (W, 30 to 400, 100)`, `rate (W per min, 5 to 60, 20)`, `minutes (min, 5 to 40, 25)` |
| `builtin:critical-power-test` | Threshold test series | One all-out effort between a warm-up and a cool-down. | `ftp (W, 40 to 600, 150)`, `effort (min, 2 to 20, 3)` |
| `builtin:easy-spin` | Easy spin | Light spinning at 45 % of threshold power to loosen the legs and recover. | `ftp (W, 40 to 600, 150)`, `minutes (min, 5 to 120, 30)` |
| `builtin:endurance-ride` | Endurance ride | A ramped warm-up, then one steady block at 65 % of threshold power, then a cool-down. | `ftp (W, 40 to 600, 150)`, `minutes (min, 10 to 240, 60)` |
| `builtin:endurance-by-feel` | Endurance by feel | Free riding at a conversational effort, with no power numbers: no numbers needed. | `minutes (min, 10 to 240, 60)` |
| `builtin:tempo-ride` | Tempo ride | Warm-up, one block at 80 % of threshold power, cool-down. | `ftp (W, 40 to 600, 150)`, `minutes (min, 10 to 120, 30)` |
| `builtin:sweet-spot-blocks` | Sweet spot blocks | Warm-up, blocks at 90 % of threshold power with 5 min at 50 % after each, cool-down. | `ftp (W, 40 to 600, 150)`, `blocks (1 to 6, 3)`, `minutes (min, 5 to 30, 12)` |
| `builtin:threshold-blocks` | Threshold blocks | Warm-up, blocks at 98 % of threshold power with 5 min of recovery after each, cool-down. | `ftp (W, 40 to 600, 150)`, `blocks (1 to 5, 2)`, `minutes (min, 5 to 40, 20)` |
| `builtin:over-unders` | Over-unders | Warm-up, then 2 min just under threshold power (92 %) and 1 min just over (105 %), repeated, then cool-down. | `ftp (W, 40 to 600, 150)`, `repeats (2 to 20, 8)` |
| `builtin:vo2max-intervals` | VO2max intervals | Warm-up, hard intervals at 120 % of threshold power with easy rest at 50 %, cool-down. | `ftp (W, 40 to 600, 150)`, `repeats (1 to 12, 5)`, `minutes (min, 1 to 8, 3)`, `rest (min, 1 to 10, 3)` |
| `builtin:30-30-intervals` | 30/30 intervals | Warm-up, then 30 s at 130 % of threshold power and 30 s at 50 %, repeated, then cool-down. | `ftp (W, 40 to 600, 150)`, `repeats (4 to 40, 15)` |
| `builtin:cp-intervals` | Intervals above threshold | Intervals at 108 % of your threshold power, with easy rest at 50 %. | `cp (W, 40 to 600, 150)`, `repeats (1 to 10, 5)`, `minutes (min, 1 to 8, 4)` |
| `builtin:intervals-by-feel` | Intervals by feel | Hard and easy repeats with no power numbers, by effort: no numbers needed. | `repeats (1 to 12, 5)`, `minutes (min, 1 to 8, 3)` |
| `builtin:sprints` | Sprints | Warm-up, then 10 s all-out sprints with 4 min easy between, cool-down. | `ftp (W, 40 to 600, 150)`, `repeats (2 to 15, 8)` |
| `builtin:big-gear-strength` | Big-gear strength | Warm-up, then 5 min blocks in simulation at a 4 % gradient, in a hard gear at 50 to 60 rpm, with the target of 85 % of threshold power shown. | `ftp (W, 40 to 600, 150)`, `repeats (2 to 8, 5)` |
| `builtin:climb-repeats` | Climb repeats | Warm-up, then climbs at a 6 % gradient with the target of 88 % of threshold power shown, easy descent at 0 % between, cool-down. | `ftp (W, 40 to 600, 150)`, `repeats (2 to 8, 4)`, `minutes (min, 3 to 20, 8)` |

| id | name |
| --- | --- |
| `builtin:albispass-from-z-rich` | Albispass from Zürich |
| `builtin:auckland` | Auckland |
| `builtin:camino-de-st-jacques-from-st-jean` | Camino de St Jacques (from St Jean) |
| `builtin:col-de-la-madone` | Col de la Madone |
| `builtin:col-des-borderes` | Col des Borderes |
| `builtin:cottonwood-canyon` | Cottonwood Canyon |
| `builtin:cully-chatel-stdenis` | Cully-Chatel-StDenis |
| `builtin:dutch-headwind-championships-short` | Dutch Headwind Championships-short |
| `builtin:dutch-headwind-championships` | Dutch Headwind Championships |
| `builtin:etna` | Etna |
| `builtin:gotthard-tremola` | Gotthard (Tremola) |
| `builtin:kotor` | Kotor |
| `builtin:lanzarote` | Lanzarote |
| `builtin:lima` | Lima |
| `builtin:marburg` | Marburg |
| `builtin:montreal` | Montreal |
| `builtin:mt-blue-sky` | Mt Blue Sky |
| `builtin:mt-ventoux` | Mt Ventoux |
| `builtin:ny-central-park` | NY Central Park |
| `builtin:nufenen-pass-north` | Nufenen Pass (North) |
| `builtin:petersberg` | Petersberg |
| `builtin:porlock-toll-road-british-national-hillclimb-championships-2026` | Porlock Toll Road (British National Hillclimb Championships 2026) |
| `builtin:porto` | Porto |
| `builtin:puerto-de-la-ragua-from-la-calahorra` | Puerto de la Ragua (from La Calahorra) |
| `builtin:tokyo` | Tokyo |
| `builtin:worthy-toll-road` | Worthy Toll Road |
| `builtin:wuling-pass-taiwan` | Wuling Pass (Taiwan) |
| `builtin:zurich-short` | Zurich-short |

<!-- built-ins:end -->
<!-- prettier-ignore-end -->

## Writing a `custom` workout

A workout is JSON:

```json
{
  "name": "Sweet spot 3×12",
  "parameters": [
    {
      "id": "ftp",
      "label": "Your threshold power",
      "unit": "W",
      "default": 150,
      "min": 40,
      "max": 600,
      "step": 5,
      "source": "ftp"
    },
    { "id": "reps", "label": "Blocks", "default": 3, "min": 1, "max": 6 }
  ],
  "segments": [
    {
      "type": "steady",
      "name": "Warm-up",
      "seconds": 600,
      "watts": { "param": "ftp", "factor": 0.55 }
    },
    {
      "type": "repeat",
      "count": { "param": "reps" },
      "segments": [
        {
          "type": "steady",
          "name": "Sweet spot",
          "seconds": 720,
          "watts": { "param": "ftp", "factor": 0.9 }
        },
        {
          "type": "steady",
          "name": "Recover",
          "seconds": 300,
          "watts": { "param": "ftp", "factor": 0.5 }
        }
      ]
    },
    { "type": "free", "name": "Cool-down", "seconds": 300 }
  ]
}
```

- **Top level:** `name` (required), `description`, `parameters` (up to 8), `segments` (at least one).
- **Segments** (`type`): `steady` (`seconds`, `watts`, optional `gradient` in percent), `ramp` (`seconds`, `from`, and one of `to` or `perMinute`), `free` (`seconds`, no target, the rider shifts as usual), `max` (`seconds`, a maximum effort), and `repeat` (`count`, `segments`; repeats do not nest). Any segment can have a `name` and a `note` of up to 120 characters, shown to the rider.
- **Parameters** let you and the rider vary the workout: `id` (lower-case letters, digits, `_`), `label`, `unit`, `default`, `min`, `max`, `step`. A segment's `seconds`, `watts`, or `count` is a number or `{ "param": "<id>", "factor": <number> }`, the parameter times the factor, rounded. For a power as a share of threshold power, use `"source": "ftp"` with `"default": 150` and a factor like `0.9`. Every parameter must be used.
- **Limits:** whole numbers only. `seconds` 1 to 21 600, `watts` 1 to 2000, `count` 1 to 99, `gradient` −5 to 15, and at most 6 hours in total, also with every parameter at its `min` and at its `max`.

Percent-encode the whole JSON for `custom`:

```js
const link = `${base}#custom=${encodeURIComponent(JSON.stringify(workout))}`;
```

For `customz`, when you can run code (about half as long):

```python
import base64, json, zlib

body = json.dumps(workout, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
raw = zlib.compressobj(9, zlib.DEFLATED, -15)  # -15: raw deflate, no zlib header
z = base64.urlsafe_b64encode(raw.compress(body) + raw.flush()).rstrip(b"=").decode()
link = f"{base}#customz={z}"
```

```js
import { deflateRawSync } from 'node:zlib';

const z = deflateRawSync(Buffer.from(JSON.stringify(workout)), { level: 9 }).toString('base64url');
const link = `${base}#customz=${z}`;
```
