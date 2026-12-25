# Workout file format

A workout is a small JSON file. You can write your own and add it in the app: **Workout → Add your own workout**, then paste the text or choose the file. If something is wrong, the app tells you what and where, and changes nothing.

A workout is a list of timed **segments**. Each segment either asks the trainer to hold a fixed power (ERG), or leaves you in charge of gear and gradient, with or without a target to aim at. The app steps through them, shows what is coming, and records one lap per segment in the `.fit` file.

## A first example

```json
{
  "name": "Threshold test",
  "description": "Warm-up, then 20 min as hard as you can hold",
  "parameters": [
    { "id": "warmup", "label": "Warm-up power", "unit": "W", "default": 120, "min": 50, "max": 300 }
  ],
  "segments": [
    {
      "type": "steady",
      "name": "Warm-up",
      "seconds": 180,
      "watts": { "param": "warmup" },
      "control": "erg"
    },
    { "type": "max", "name": "20 min test", "seconds": 1200, "ftpEstimate": true },
    { "type": "free", "name": "Cool-down", "seconds": 300 }
  ]
}
```

## Top level

| Field         | Required | Meaning                                                                                              |
| ------------- | -------- | ---------------------------------------------------------------------------------------------------- |
| `name`        | yes      | Shown in the app. Text, not empty.                                                                   |
| `description` | no       | One line shown in the workout list.                                                                  |
| `category`    | no       | The type of workout, used to organize the library. See below. Always set it for a workout you write. |
| `parameters`  | no       | Up to 8 values you confirm before the ride. See below.                                               |
| `segments`    | yes      | The list of segments, at least one.                                                                  |

Fields the app does not know are ignored. JSON has no comments and no trailing commas.

All times are whole **seconds** and all powers whole **watts**.

## Category

`category` is one of these, in the order the app lists them:

| `category`  | Label                 | Purpose                                                    |
| ----------- | --------------------- | ---------------------------------------------------------- |
| `test`      | Test                  | Measure something: threshold power                         |
| `recovery`  | Recovery              | Easy riding to recover                                     |
| `endurance` | Endurance             | Long, steady, below tempo                                  |
| `tempo`     | Tempo and sweet spot  | Sustained, comfortably hard blocks                         |
| `threshold` | Threshold             | Blocks at or around threshold power                        |
| `vo2max`    | VO2max                | Hard intervals of 30 s to 5 min                            |
| `sprint`    | Sprint                | Very short, all-out efforts                                |
| `strength`  | Strength and climbing | Low cadence, big gears, and gradient, ridden in simulation |

The type describes the training purpose, not the length or the control mode (the app works those out from the file). A file with no `category`, or one the app does not know, is shown under **Other** and is not rejected.

## Segments

| `type`   | Fields                                                                                                                                                                 | What happens                                                                                                                                                                                                                                                                                                                                                                         |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `steady` | `seconds`, `watts`, `control` (`"erg"` default or `"sim"`), `gradient` (percent, optional, used with `sim`), `name`, `note`                                            | A power target. With `erg` the trainer holds it and the gear and gradient keys do nothing. With `sim` the target is only shown and you shift to hit it. A `gradient` sets the base gradient when the segment starts, as for `free`.                                                                                                                                                  |
| `ramp`   | `seconds`, `from` (watts), exactly one of `to` (watts) or `perMinute` (watts gained per minute), `control` (`"erg"` default or `"sim"`), `ftpEstimate`, `name`, `note` | A target that moves in a straight line. In ERG the trainer follows it second by second; with `sim` the current target is only shown. `from` and `to` must differ (a ramp that does not move is a `steady`). With `ftpEstimate`, the result card shows the best minute and 75 % of it as a threshold power estimate. It is one lap in the `.fit` file, and may sit inside a `repeat`. |
| `free`   | `seconds`, `gradient` (percent, optional), `name`, `note`                                                                                                              | No target. You shift as usual. If `gradient` is set, it becomes the base gradient when the segment starts; you can still change it.                                                                                                                                                                                                                                                  |
| `max`    | `seconds`, `gradient`, `ftpEstimate` (true or false), `cpEffort` (true or false), `name`, `note`                                                                       | A maximum effort, always in simulation. Shows the average power so far. With `ftpEstimate`, a result card at the end gives 95 % of the average as a threshold power estimate (only if the segment ran its full length). With `cpEffort`, the effort joins the threshold test series (see below); at most one per workout, 2 to 20 minutes long, not inside a repeat.                 |
| `repeat` | `count`, `segments`                                                                                                                                                    | Runs the inner list `count` times. The inner list can hold `steady`, `ramp`, `free` and `max` segments. Repeats do not nest.                                                                                                                                                                                                                                                         |

`name` is optional everywhere. Without it a segment is called "Steady", "Free ride" or "Max effort". Inside a repeat the app adds the round, for example "Hard 2/5".

`gradient` is a number from −5 to 15 (percent).

`note` is short text, up to 120 characters, on any segment. It is shown under the step name and in the next-step preview, for example "50 to 60 rpm in a hard gear". It has no effect on control.

## Parameters

Parameters let one file work for any rider and any day. The app asks for them in a dialog before the ride, pre-filled with the values you used last time (or the defaults), with a live preview of the workout and its total time.

```json
{ "id": "ftp", "label": "Your threshold power", "unit": "W", "default": 200, "min": 80, "max": 500 }
```

| Field        | Required | Meaning                                                                                                                      |
| ------------ | -------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `id`         | yes      | Name used in references: lower-case letters, digits and `_`, starting with a letter. Unique.                                 |
| `label`      | yes      | The question shown to the rider.                                                                                             |
| `unit`       | no       | Text shown next to the value, such as `W` or `min`. Display only.                                                            |
| `default`    | yes      | The value pre-filled in the dialog.                                                                                          |
| `min`, `max` | yes      | The values the rider may enter. `min` ≤ `default` ≤ `max`.                                                                   |
| `step`       | no       | Default 1. Values must be `min` plus a multiple of `step`, so `step: 0.5` allows 2.5.                                        |
| `source`     | no       | Where the pre-filled value comes from: `"ftp"`, `"cp"`, `"wprime"`, or `"cpNextEffort"`. See below.                          |
| `scale`      | no       | With `source` `ftp`, `cp`, or `wprime`: the pre-filled value is the profile value times `scale` (greater than 0, default 1). |

At most 8 parameters. Every declared parameter must be used somewhere; an unused one is rejected, because it is probably a typo in an id.

### Using a parameter

Wherever a segment takes a whole number (`seconds`, `watts`, `count`) you can write a reference instead:

```json
{ "param": "ftp" }
{ "param": "ftp", "factor": 1.05 }
```

The value used is the parameter times the factor (default 1, must be greater than 0), **rounded to the nearest whole number**. Useful factors:

- `"factor": 60` turns a duration in minutes into seconds
- `"factor": 0.9` gives 90 % of a threshold power value, so powers can follow the rider's threshold power

### Parameters from the rider's power profile

The app keeps the rider's threshold power and W′ in the **Power profile**. A parameter with a `source` is pre-filled from it, so one file fits any rider and always uses the current numbers:

| `source`       | Pre-filled with                                                                     |
| -------------- | ----------------------------------------------------------------------------------- |
| `ftp`          | the rider's threshold power, in W                                                   |
| `cp`           | the same threshold power, in W                                                      |
| `wprime`       | the rider's W′, in kJ                                                               |
| `cpNextEffort` | the length in minutes of the next effort of the threshold test series (3, 12, or 7) |

The order is: the profile value (times `scale`), else the value last used for this workout, else the `default`. The result is rounded to `step` and limited to `min` and `max`. `default` stays required, because the rider may have no profile value yet: **use 150 for an `ftp` or `cp` parameter**, which is easy for nearly everyone. The rider can still change the value in the dialog for one ride.

With `scale`, a parameter can start at a share of the profile value: the built-in ramp test starts at `"source": "ftp", "scale": 0.4` (40 % of threshold power).

A workout with no parameter that has a `source` needs no numbers from the rider, and is listed under the **No numbers** filter. Free-riding workouts guided by `note` ("hard, about 8 out of 10") are a good fit for riders who do not know their threshold power.

### Threshold test series

An estimate from efforts needs maximal efforts of different lengths, ridden rested, normally on different days. One workout file does it all: a `max` segment with `cpEffort: true` whose length is a parameter with `"source": "cpNextEffort"` (minimum 2, maximum 20). The app records each completed effort (full length, with power readings for at least 90 % of the seconds), tells the rider which length is next, and works out threshold power and W′ from the efforts once there is a short (2 to 4 min) and a long (10 to 20 min) one. The built-in "Threshold test series" is the example to copy.

## A second example: everything from threshold power

```json
{
  "name": "Intervals",
  "category": "vo2max",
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
    { "id": "reps", "label": "Repetitions", "default": 5, "min": 1, "max": 12 },
    { "id": "hard", "label": "Hard interval", "unit": "min", "default": 3, "min": 1, "max": 10 }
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
          "name": "Hard",
          "seconds": { "param": "hard", "factor": 60 },
          "watts": { "param": "ftp", "factor": 1.05 }
        },
        {
          "type": "steady",
          "name": "Easy",
          "seconds": 120,
          "watts": { "param": "ftp", "factor": 0.5 }
        }
      ]
    },
    { "type": "free", "name": "Cool-down", "seconds": 300 }
  ]
}
```

With a threshold power of 250 W the warm-up is 138 W (137.5 rounded), the hard intervals 263 W and the easy ones 125 W. The same file with a threshold power of 300 W gives different targets and needs no change.

## Limits

| What                                                     | Allowed                |
| -------------------------------------------------------- | ---------------------- |
| Segment length (`seconds`)                               | 1 to 21 600 (6 hours)  |
| Whole workout                                            | At most 6 hours        |
| `watts`, `from`, `to`, and the end of a `perMinute` ramp | 1 to 2000, whole watts |
| `note`                                                   | At most 120 characters |
| `cpEffort` length                                        | 2 to 20 minutes        |
| Repeat `count`                                           | 1 to 99                |
| Segments                                                 | At least one           |
| Parameters                                               | At most 8              |

The file is checked with the default values, and again with each parameter alone at its `min` and at its `max`, so any value inside the range gives a valid workout. A combination of several parameters is checked when you confirm the dialog: if it makes the workout invalid (for example, a total over 6 hours), the button stays disabled and the message says why.

## Error messages

A problem is reported with the place in the file, for example:

- `segments[2].watts: must be a whole number from 1 to 2000 (got 0)`
- `parameters[1]: "reps" is never used`
- `segments[1].segments[0].type: repeats do not nest`
- `with "reps" at its maximum (99): workout: is 8.2 hours long, at most 6 hours`

Counting starts at 0: `segments[2]` is the third segment.

## What the app does with it

- **ERG steps** send the target power to the trainer, limited to the trainer's supported power range. If the trainer cannot hold a target power, ERG steps run as `sim` steps with the target shown, and a notice says so.
- **Ramps** in ERG recompute the target every second, round it to whole watts, and send it to the trainer when the rounded value changes.
- **Skip** (button or `N`) ends the current step at once; its lap is shorter.
- **Pausing** stops the workout clock. A reload resumes at the same place with the same parameter values.
- **The `.fit` file** gets one lap per step, each repeat round its own lap. The workout name and target powers are not written to it.
