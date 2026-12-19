/** What kind of ride to start: the first step of Start (free ride, workout or route) */
export function StartDialog(props: {
  onFree: () => void;
  onWorkout: () => void;
  onRoute: () => void;
  onCancel: () => void;
}) {
  return (
    <div class="overlay" role="dialog" aria-label="Start a ride">
      <div class="panel start-choices">
        <h2>Start a ride</h2>
        <div class="choices">
          <button class="choice free" onClick={props.onFree}>
            <strong>Free ride</strong>
            <span>Shift and set the gradient yourself</span>
          </button>
          <button class="choice workout" onClick={props.onWorkout}>
            <strong>Structured workout</strong>
            <span>Steps with target power or gradient</span>
          </button>
          <button class="choice route" onClick={props.onRoute}>
            <strong>Route</strong>
            <span>Ride a real road from a GPX file</span>
          </button>
        </div>
        <div class="row">
          <button onClick={props.onCancel}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
