import { backdrop } from './backdrop';

export function NoTrainer({ onConnect }: { onConnect: () => void }) {
  return (
    <div class="error-row" role="status">
      <span class="warn">Trainer not connected</span>
      <button onClick={onConnect}>Connect trainer</button>
    </div>
  );
}

/** What kind of ride to start: the first step of Start (free ride, workout or route) */
export function StartDialog(props: {
  /** The route chosen for the next ride and its estimate, as "≈ 1 h 12 min at 225 W" (FR-15.11) */
  route?: { name: string; estimate?: string };
  /** Set when no trainer is connected: offers to connect one */
  onConnect?: () => void;
  onFree: () => void;
  onWorkout: () => void;
  onRoute: () => void;
  onCancel: () => void;
}) {
  return (
    <div class="overlay" role="dialog" aria-label="Start a ride" {...backdrop(props.onCancel)}>
      <div class="panel start-choices">
        <h2>Start a ride</h2>
        {props.onConnect && <NoTrainer onConnect={props.onConnect} />}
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
            {props.route && (
              <span class="chosen-route">
                Chosen: {props.route.name}
                {props.route.estimate && ` · ${props.route.estimate}`}
              </span>
            )}
          </button>
        </div>
        <div class="row">
          <button onClick={props.onCancel}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
