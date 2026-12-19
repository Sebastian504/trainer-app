# Built-in workouts

Every `*.json` file in this folder is a workout (see `docs/workout-format.md`) that ships with the page. They are listed in file-name order, so the number prefix sets the order. Ids are `builtin:<position>`, so add new workouts at the end: the saved parameter values of a workout are keyed by its id.

A file that is not a valid workout stops the app at start-up, and a test checks them all.
