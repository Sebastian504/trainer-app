import type { ComponentChildren } from 'preact';
import { bandColor } from '../route';
import { backdrop } from './backdrop';

export function NoTrainer({ onConnect }: { onConnect: () => void }) {
  return (
    <div class="error-row" role="status">
      <span class="warn">Trainer not connected</span>
      <button onClick={onConnect}>Connect trainer</button>
    </div>
  );
}

/** A rider at speed: you set the pace */
function FreeArt() {
  return (
    <svg class="art" viewBox="0 0 120 70" aria-hidden="true">
      <g stroke-width="4" class="speed">
        <path d="M4 22h24M10 35h22M2 48h20" />
      </g>
      <g stroke-width="3.5" class="bike">
        <circle cx="50" cy="50" r="15" />
        <circle cx="99" cy="50" r="15" />
        <path d="M50 50l15-21h23l11 21M65 29l9 21H50M74 50l14-21M61 27h10M88 29l-3-7h8" />
      </g>
      <g stroke-width="5.5" class="rider">
        <path d="M66 26l12-14 15 10M66 26l15 12-7 12" />
        <circle cx="88" cy="8" r="4" />
      </g>
    </svg>
  );
}

/** Interval blocks, in the colours of the workout graph */
function WorkoutArt() {
  const bars = [
    ['sim', 24],
    ['erg', 46],
    ['sim', 24],
    ['erg', 46],
    ['sim', 24],
    ['max', 64],
    ['sim', 18],
  ] as const;
  return (
    <svg class="art" viewBox="0 0 120 70" aria-hidden="true">
      {bars.map(([kind, h], i) => (
        <rect key={i} class={kind} x={5 + i * 16} y={68 - h} width="14" height={h} rx="1.5" />
      ))}
    </svg>
  );
}

/** A climb, coloured by gradient like the route profiles */
function RouteArt() {
  // height at each point, and the gradient of the stretch that follows it
  const heights = [8, 12, 22, 26, 42, 58, 62];
  const grades = [2, 7, 2, 9, 12, 2];
  return (
    <svg class="art" viewBox="0 0 120 70" aria-hidden="true">
      {grades.map((g, i) => (
        <path
          key={i}
          fill={bandColor(g)}
          d={`M${6 + i * 18} 68V${68 - (heights[i] ?? 0)}L${24 + i * 18} ${68 - (heights[i + 1] ?? 0)}V68Z`}
        />
      ))}
    </svg>
  );
}

/** A finishing flag */
function RaceArt() {
  return (
    <svg class="art" viewBox="0 0 120 70" aria-hidden="true">
      <g class="flag">
        {[0, 1, 2, 3, 4].flatMap((x) =>
          [0, 1, 2].map((y) => (
            <rect
              key={`${x}-${y}`}
              class={(x + y) % 2 ? 'off' : 'on'}
              x={34 + x * 13}
              y={6 + y * 12}
              width="13"
              height="12"
            />
          )),
        )}
      </g>
      <path class="pole" d="M32 4v64" stroke-width="4" />
    </svg>
  );
}

/** What kind of ride to start: the first step of Start (free ride, workout, route, or race) */
export function StartDialog(props: {
  /** The route chosen for the next ride and its estimate, as "≈ 1 h 12 min at 225 W" (FR-15.11) */
  route?: { name: string; wind?: string; estimate?: string; best?: ComponentChildren };
  /** Set when no trainer is connected: offers to connect one */
  onConnect?: () => void;
  onFree: () => void;
  onWorkout: () => void;
  onRoute: () => void;
  onRace: () => void;
  /** The ability is measured: races are scored */
  measured?: boolean;
  onCancel: () => void;
}) {
  return (
    <div class="overlay" role="dialog" aria-label="Start a ride" {...backdrop(props.onCancel)}>
      <div class="panel start-choices">
        <div class="start-head">
          <h2>Start a ride</h2>
          <button class="close-x" aria-label="Cancel" title="Cancel (Esc)" onClick={props.onCancel}>
            ×
          </button>
        </div>
        {props.onConnect && <NoTrainer onConnect={props.onConnect} />}
        <div class="choices">
          <button class="choice free" onClick={props.onFree}>
            <FreeArt />
            <strong>Free ride</strong>
            <span>Shift and set the gradient yourself</span>
          </button>
          <button class="choice workout" onClick={props.onWorkout}>
            <WorkoutArt />
            <strong>Structured workout</strong>
            <span>Steps with target power or gradient</span>
          </button>
          <button class="choice route" onClick={props.onRoute}>
            <RouteArt />
            <strong>Route</strong>
            <span>Ride a real road from a GPX file</span>
            {props.route && (
              <span class="chosen-route">
                Chosen: {props.route.name}
                {props.route.wind && ` · ${props.route.wind}`}
                {props.route.estimate && ` · ${props.route.estimate}`}
                {props.route.best}
              </span>
            )}
          </button>
          <button class="choice race" onClick={props.onRace}>
            <RaceArt />
            <strong>
              Race <span class="badge beta">beta</span>
            </strong>
            <span>
              {props.measured
                ? 'Against par, the time you should need'
                : 'Two all-out races measure your threshold power'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
