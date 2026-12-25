/**
 * The Race activity (FR-28.6): the two calibration races, the warm-up before a race, the
 * coaching during one, and what it gave.
 */
import { useEffect, useState } from 'preact/hooks';
import { powerAt, stateOf, valuesAt } from '../ability';
import {
  coaching,
  COURSES,
  GET_READY_S,
  LONG_TARGET_SHARE,
  LONG_WAIT_MS,
  MIN_SHORT_S,
  predictSeconds,
  RACE_NAME,
  type RaceKind,
} from '../abilityRace';
import type { Controller } from '../controller';
import { bodyOf } from '../physics';
import { formatRaceTime } from '../race';
import {
  abilityLabel,
  currentCalibration,
  FROM_TEST,
  type CalibrationEffort,
} from '../powerProfile';
import type { Route } from '../route';
import type { RouteLibrary } from '../routeLibrary';
import type { Ride } from '../types';
import { backdrop } from './backdrop';
import { clock, km } from './format';

type Courses = Partial<Record<keyof typeof COURSES, Route>>;

/** The built-in courses, or why they cannot be had */
function useCourses(library: RouteLibrary): { courses?: Courses; error?: string } {
  const [state, setState] = useState<{ courses?: Courses; error?: string }>({});
  useEffect(() => {
    let live = true;
    void (async () => {
      const index = await library.builtIns();
      const courses: Courses = {};
      for (const [key, id] of Object.entries(COURSES)) {
        const entry = index.find((b) => b.id === id);
        const loaded = entry && (await library.loadBuiltIn(entry));
        if (!loaded || !loaded.ok) {
          if (live) setState({ error: 'The courses could not be loaded.' });
          return;
        }
        courses[key as keyof typeof COURSES] = loaded.value;
      }
      if (live) setState({ courses });
    })();
    return () => {
      live = false;
    };
  }, [library]);
  return state;
}

const day = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

function Done({ effort }: { effort: CalibrationEffort }) {
  return (
    <p>
      Done on {day(effort.at)}: <strong>{effort.watts} W</strong> for{' '}
      {formatRaceTime(effort.seconds)}
      {effort.course === FROM_TEST && ' (your threshold test, no race needed)'}
    </p>
  );
}

export function RacePanel(props: {
  controller: Controller;
  library: RouteLibrary;
  onClose: () => void;
  onSelected: () => void;
}) {
  const { controller: c } = props;
  const { courses, error } = useCourses(props.library);
  const profile = c.profile.profile;
  const now = Date.now();
  const state = stateOf(profile.ability, now);
  const done = currentCalibration(profile, now);
  const values = profile.ability && valuesAt(profile.ability, now);
  // before the very first race, say what this is (FR-28.6)
  const [intro, setIntro] = useState(state !== 'measured' && !done.short && !done.long);

  const body = bodyOf(c.settings);
  const tokyoSeconds =
    courses?.tokyo && values ? predictSeconds(courses.tokyo, values, body) : undefined;
  const zurich = !!done.useZurich || (tokyoSeconds !== undefined && tokyoSeconds < MIN_SHORT_S);
  const short = zurich ? courses?.zurich : courses?.tokyo;
  const shortId = zurich ? COURSES.zurich : COURSES.tokyo;
  const long = courses?.montreal;

  const select = (kind: RaceKind, route: Route, course: string) => {
    let targetW: number | undefined;
    if (kind === 'short') {
      // P(T) for the time the entered ability predicts on this course
      if (values) targetW = Math.round(powerAt(values, predictSeconds(route, values, body)));
    } else if (done.short) {
      targetW = Math.round(done.short.watts * LONG_TARGET_SHARE);
    } else if (values) {
      targetW = Math.round(powerAt(values, predictSeconds(route, values, body)));
    }
    c.selectRace({ kind, route, course, ...(targetW !== undefined ? { targetW } : {}) });
    props.onSelected();
  };

  const measured = state === 'measured';
  const longFrom = done.short ? Date.parse(done.short.at) + LONG_WAIT_MS : 0;
  const longWhy =
    !done.short && !measured
      ? 'Ride the short race first.'
      : now < longFrom
        ? `Best on another day. Possible from ${new Date(longFrom).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}.`
        : undefined;
  const pair =
    !measured && done.short && done.long && done.short.watts <= done.long.watts
      ? `Ride the short race again: its ${done.short.watts} W was not higher than the ${done.long.watts} W of the long race, so it was probably not all out.`
      : undefined;

  const races = (
    <>
      {courses &&
        (
          [
            ['short', short, shortId, done.short, undefined],
            ['long', long, COURSES.montreal, done.long, longWhy],
          ] as const
        ).map(
          ([kind, route, id, effort, why]) =>
            route && (
              <section key={kind}>
                <h3>{RACE_NAME[kind]}</h3>
                <p class="hint">
                  {route.name} · {km(route.length)} km
                  {values &&
                    ` · about ${formatRaceTime(predictSeconds(route, values, body)).replace(/\.\d$/, '')}`}
                </p>
                {effort ? <Done effort={effort} /> : <p class="hint">Not ridden.</p>}
                {why && <p class="hint">{why}</p>}
                <button
                  class={measured ? undefined : 'primary'}
                  disabled={!!why}
                  onClick={() => select(kind, route, id)}
                >
                  Ride the {kind} race
                </button>
              </section>
            ),
        )}
      <p class="hint">Each race starts with a 3 minute warm-up.</p>
    </>
  );

  return (
    <div class="overlay" role="dialog" aria-label="Race" {...backdrop(props.onClose)}>
      <div class="panel wide race-panel">
        <h2>
          Race <span class="badge beta">beta</span>
        </h2>
        {intro ? (
          <>
            <p>
              Two races measure your <strong>threshold power</strong>, the power your training and
              your ability are based on: a short one of about 2.5 minutes, and a long one of about
              16 minutes, best ridden on another day.
            </p>
            <p>
              Both are <strong>all-out efforts</strong>. If you have been advised against hard
              exercise, do not ride them.
            </p>
            <div class="row">
              <button onClick={props.onClose}>Back</button>
              <button class="primary" onClick={() => setIntro(false)}>
                Show the races
              </button>
            </div>
          </>
        ) : (
          <>
            <p>
              Your ability: <strong>{abilityLabel(profile, now)}</strong>
            </p>
            {state === 'provisional' && (
              <p class="warn">
                You had not ridden for a long time. Both races measure you again, and the result
                replaces the old one.
              </p>
            )}
            {measured ? (
              <p>There is nothing you need to race. Scored races are not here yet.</p>
            ) : (
              <p class="hint">Ride both races to get a measured threshold power.</p>
            )}
            {pair && <p class="warn">{pair}</p>}
            {error && <p class="error">{error}</p>}
            {!courses && !error && <p class="hint">Loading the courses…</p>}
            {measured ? (
              // done: the races are there for who wants them, and can only raise the value
              <details>
                <summary>Ride a calibration race anyway</summary>
                {races}
              </details>
            ) : (
              races
            )}
            <div class="row">
              <button onClick={props.onClose}>Back</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** The warm-up before a race, above the ride fields (FR-28.13). Nothing of it is recorded. */
export function Warmup({ c }: { c: Controller }) {
  const left = c.warmupLeft;
  return (
    <div class="coach" role="region" aria-label="Warm-up">
      <strong class="coach-prompt" aria-live="polite">
        {left <= GET_READY_S ? 'Get ready' : 'Build up gently'}
      </strong>
      <span class="coach-side">
        <span>
          Warm-up <strong>{clock(left)}</strong>
        </span>
        <button onClick={() => c.selectRoute(undefined)}>Cancel</button>
      </span>
    </div>
  );
}

/** The prompt of a calibration race, in large type (FR-28.8) */
export function Coaching({ c }: { c: Controller }) {
  const ride = c.recorder.ride;
  const cal = ride?.calibration;
  const r = c.route;
  if (!ride || !cal || !r || ride.route?.race?.seconds !== undefined) return null;
  const recent = ride.samples.slice(-10);
  const power10s = recent.length
    ? recent.reduce((a, s) => a + (s.power ?? 0), 0) / recent.length
    : undefined;
  const share = Math.min(1, c.routePosition / r.length);
  const { prompt, target } = coaching(cal.kind, share, cal.targetW, power10s);
  return (
    <div class="coach">
      <strong class="coach-prompt" aria-live="polite">
        {prompt}
      </strong>
      {target !== undefined && (
        <span class="coach-side">
          Target <strong>{target} W</strong>
        </span>
      )}
    </div>
  );
}

/** What a calibration race gave (FR-28 "After the races") */
export function CalibrationResult({ ride }: { ride: Ride }) {
  const cal = ride.calibration;
  const res = cal?.result;
  if (!cal || !res) return null;
  if (res.why) {
    return (
      <p class="race-outcome warn" role="status">
        This race does not count. {res.why} You can ride it again at once.
      </p>
    );
  }
  const mass = ride.route?.race?.setup?.riderMass;
  return (
    <div class="race-outcome" role="status">
      <p>
        {RACE_NAME[cal.kind]}: average <strong>{res.watts} W</strong>.
        {res.kept !== undefined && ` Your earlier ${res.kept} W is stronger and stands.`}
      </p>
      {res.problem ? (
        <p class="warn">{res.problem}</p>
      ) : res.now !== undefined ? (
        <p class="big">
          Threshold power <strong>{res.now} W</strong>
          {mass ? ` · ${(res.now / mass).toFixed(2)} W/kg` : ''}
          {!res.measured && res.was !== undefined && res.now > res.was && ` (was ${res.was} W)`}
        </p>
      ) : (
        <p>
          {cal.kind === 'short'
            ? 'The long race, best on another day, adds your threshold power.'
            : 'The short race is still needed for your threshold power.'}
        </p>
      )}
    </div>
  );
}
