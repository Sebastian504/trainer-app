# Built-in workouts

Every `*.json` file in this folder is a workout (see `docs/workout-format.md`) that ships with the page.

- **Ids** are `builtin:` plus the file name without `.json` and without a leading `NN-`, for example `03-critical-power-test.json` is `builtin:critical-power-test`. The id keys the saved parameter values, favorites, and last-ridden times, so renaming a file resets those. The number prefix only sets the file order.
- Every built-in has a `category`, a `description`, and, where it uses the rider's numbers, parameters with a `source` (`ftp`, `cp`, `wprime`, or `cpNextEffort`). `ftp` and `cp` both give the threshold power (FR-28). The default of such a parameter is 150 W, so a rider with no power profile starts easy.
- Powers are shares of the rider's numbers, never fixed watts.

A file that is not a valid workout stops the app at start-up, and a test checks them all (it also checks the category and the description).
