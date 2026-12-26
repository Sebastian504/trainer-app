/**
 * The Race activity (FR-28.6): the two calibration races, the warm-up before a race, the
 * coaching during one, and what it gave.
 */
import { useEffect, useMemo, useState } from 'preact/hooks';
import { powerAt, stateOf, valuesAt } from '../ability';
import {
  coaching,
  COURSES,
  LONG_TARGET_SHARE,
  LONG_WAIT_MS,
  MIN_SHORT_S,
  predictSeconds,
  RACE_NAME,
  WARMUP_S,
  warmupPhase,
  warmupPrompt,
  warmupSteps,
  type RaceKind,
} from '../abilityRace';
import { RACE_COURSES } from '../courses';
import type { Controller } from '../controller';
import { bodyOf } from '../physics';
import { loadRaceView, saveRaceView, type PickerView } from '../overviewMap';
import { courseOf, formatRaceTime } from '../race';
import {
  abilityLabel,
  currentCalibration,
  FROM_TEST,
  nextCalibration,
  type CalibrationEffort,
} from '../powerProfile';
import type { Route } from '../route';
import { bestOf, formatScore } from '../score';
import type { RouteLibrary } from '../routeLibrary';
import type { Ride } from '../types';
import { backdrop } from './backdrop';
import { BoardTable, RaceForm, UNREADABLE_BOARD, useBoards } from './Board';
import { clock, km } from './format';
import { RaceMap, type MapCourse } from './RaceMap';
import { MAP_SCREEN, useMedia } from './useMedia';
import { WorkoutGraph } from './WorkoutGraph';

/** The race courses by library id, in the order of the list */
type Courses = Map<string, Route>;

/** The built-in race courses, and whether any of them cannot be had */
function useCourses(library: RouteLibrary): { courses?: Courses; error?: string } {
  const [state, setState] = useState<{ courses?: Courses; error?: string }>({});
  useEffect(() => {
    let live = true;
    void (async () => {
      const index = await library.builtIns();
      const loaded = await Promise.all(
        RACE_COURSES.map(async (id) => {
          const entry = index.find((b) => b.id === id);
          const route = entry && (await library.loadBuiltIn(entry));
          return route && route.ok ? ([id, route.value] as const) : undefined;
        }),
      );
      const courses: Courses = new Map(loaded.flatMap((c) => (c ? [c] : [])));
      if (!live) return;
      setState({
        courses,
        ...(courses.size < RACE_COURSES.length
          ? { error: 'Some courses could not be loaded.' }
          : {}),
      });
    })();
    return () => {
      live = false;
    };
  }, [library]);
  return state;
}

/** One course of the list: its facts, your par, your best score, and your board (FR-29.2) */
function CourseRow(props: { c: Controller; route: Route; onRace: () => void }) {
  const { c, route } = props;
  const entries = useBoards(c);
  const par = useMemo(
    () => c.parNow(route)?.par.seconds,
    [route, c.settings, c.profile.profile.ability],
  );
  const same = entries?.filter((e) => e.course === courseOf(route)) ?? [];
  const best = bestOf(same);
  return (
    <section class="course">
      <div class="course-head">
        <div>
          <h3>{route.name}</h3>
          <p class="hint">
            {km(route.length)} km · +{Math.round(route.ascent)} m
            {par !== undefined && ` · par ${formatRaceTime(par).replace(/\.\d$/, '')}`}
          </p>
          <p class="hint">
            {best
              ? `Best ${formatScore(best.seconds, best.par)}${best.unofficial ? ', unofficial' : ''}`
              : 'Not raced yet'}
          </p>
        </div>
        <button onClick={props.onRace} aria-label={`Race ${route.name}`}>
          Race
        </button>
      </div>
      {same.length > 0 && (
        <details>
          <summary>Your board</summary>
          <BoardTable c={c} entries={same} />
        </details>
      )}
    </section>
  );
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
  const boards = useBoards(c);
  const profile = c.profile.profile;
  const now = Date.now();
  const state = stateOf(profile.ability, now);
  const done = currentCalibration(profile, now);
  const values = profile.ability && valuesAt(profile.ability, now);
  // before the very first race, say what this is (FR-28.6)
  const [intro, setIntro] = useState(state !== 'measured' && !done.short && !done.long);

  const body = bodyOf(c.settings);
  const tokyo = courses?.get(COURSES.tokyo);
  const tokyoSeconds = tokyo && values ? predictSeconds(tokyo, values, body) : undefined;
  const zurich = !!done.useZurich || (tokyoSeconds !== undefined && tokyoSeconds < MIN_SHORT_S);
  const shortId = zurich ? COURSES.zurich : COURSES.tokyo;
  const short = courses?.get(shortId);
  const long = courses?.get(COURSES.montreal);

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

  const race = (course: string, route: Route) => {
    c.selectRace({ kind: 'scored', route, course });
    props.onSelected();
  };

  const measured = state === 'measured';
  // until the ability is measured, the two calibration races lead the list
  const calibrating: string[] = measured ? [] : [shortId, COURSES.montreal];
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

  // desktop and tablet can show the courses on a map (FR-29.2)
  const large = useMedia(MAP_SCREEN);
  const [viewChoice, setViewChoice] = useState<PickerView>(() => loadRaceView());
  const map = large && c.settings.mapBackground && viewChoice === 'map';
  const setView = (v: PickerView) => {
    setViewChoice(v);
    saveRaceView(v);
  };
  const pars = useMemo(
    () => new Map([...(courses ?? [])].map(([id, r]) => [id, c.parNow(r)?.par.seconds])),
    [courses, c.settings, c.profile.profile.ability],
  );
  const mapCourses: MapCourse[] = [...(courses ?? [])].map(([id, route]) => {
    const kind: RaceKind | undefined = !calibrating.includes(id)
      ? undefined
      : id === shortId
        ? 'short'
        : 'long';
    const seconds = kind ? values && predictSeconds(route, values, body) : pars.get(id);
    return {
      id,
      name: route.name,
      start: [route.lat[0]!, route.lon[0]!],
      ...(seconds ? { time: formatRaceTime(seconds).replace(/\.\d$/, '') } : {}),
      ...(kind === 'long' && longWhy ? { why: longWhy } : {}),
      onRace: () => (kind ? select(kind, route, id) : race(id, route)),
    };
  });

  // only the race to ride next is the primary action
  const next = nextCalibration(done);

  const calibration = (
    <>
      {(
        [
          ['short', short, shortId, done.short, undefined],
          ['long', long, COURSES.montreal, done.long, longWhy],
        ] as const
      ).map(
        ([kind, route, id, effort, why]) =>
          route && (
            <section class="course" key={kind}>
              <div class="course-head">
                <div>
                  <h3>{RACE_NAME[kind]}</h3>
                  <p class="hint">
                    {route.name} · {km(route.length)} km
                    {values &&
                      ` · about ${formatRaceTime(predictSeconds(route, values, body)).replace(/\.\d$/, '')}`}
                  </p>
                  {effort ? <Done effort={effort} /> : <p class="hint">Not ridden.</p>}
                  {why && <p class="hint">{why}</p>}
                </div>
                <button
                  class={kind === next ? 'primary' : undefined}
                  disabled={!!why}
                  onClick={() => select(kind, route, id)}
                >
                  Ride the {kind} race
                </button>
              </div>
            </section>
          ),
      )}
    </>
  );

  return (
    <div class="overlay" role="dialog" aria-label="Race" {...backdrop(props.onClose)}>
      <div class={`panel wide race-panel${map && !intro ? ' mapview' : ''}`}>
        <div class="row between">
          <h2>
            Race <span class="badge beta">beta</span>
          </h2>
          {large && !intro && (
            <div class="view-switch" role="group" aria-label="View">
              {!c.settings.mapBackground && (
                <span class="hint">The map needs Map background, in the settings.</span>
              )}
              <button class="chip" aria-pressed={!map} onClick={() => setView('list')}>
                List
              </button>
              <button
                class="chip"
                aria-pressed={map}
                disabled={!c.settings.mapBackground}
                onClick={() => setView('map')}
              >
                Map
              </button>
            </div>
          )}
        </div>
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
            <RaceForm c={c} />
            {state === 'provisional' && (
              <p class="warn">
                You had not ridden for a long time. Both races measure you again, and the result
                replaces the old one.
              </p>
            )}
            {map ? (
              <>
                {error && <p class="error">{error}</p>}
                {!courses && <p class="hint">Loading the courses…</p>}
                {courses && <RaceMap courses={mapCourses} />}
              </>
            ) : (
              <>
                <p class="hint">
                  {measured
                    ? 'A race is scored against par, the time you should need. Under par is better.'
                    : 'Ride both calibration races to get a measured threshold power. Until then, scores on the other courses are unofficial.'}
                </p>
                {pair && <p class="warn">{pair}</p>}
                {error && <p class="error">{error}</p>}
                {boards === null && <p class="error">{UNREADABLE_BOARD}</p>}
                {!courses && <p class="hint">Loading the courses…</p>}
                {courses && !measured && (
                  <>
                    {calibration}
                    <h3 class="course-group">Other courses</h3>
                  </>
                )}
                {courses &&
                  [...courses]
                    .filter(([id]) => !calibrating.includes(id))
                    .map(([id, route]) => (
                      <CourseRow key={id} c={c} route={route} onRace={() => race(id, route)} />
                    ))}
                <p class="hint">Each race starts with a 3 minute warm-up.</p>
              </>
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
        Pre-race warm-up:{' '}
        {warmupPrompt(warmupPhase(warmupSteps(c.profile.threshold), WARMUP_S - left))}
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

/** The warm-up as a workout graph, where the workout card stands (FR-28.13) */
export function WarmupCard({ c }: { c: Controller }) {
  const threshold = c.profile.threshold;
  const steps = warmupSteps(threshold);
  const elapsed = WARMUP_S - c.warmupLeft;
  const phase = warmupPhase(steps, elapsed);
  const next = steps[phase.index + 1];
  const about = (watts: number | undefined) => (threshold ? ` · about ${watts} W` : '');
  return (
    <div class="wcard">
      <div class="wname">
        Pre-race warm-up
        <span class="hint"> · {clock(WARMUP_S)}</span>
      </div>
      <WorkoutGraph steps={steps} now={elapsed} />
      <div class="wnow free">
        <div class="wstep">
          <span class="wtitle">{phase.name}</span>
          <span class="hint">{threshold ? `about ${phase.watts} W` : 'by feel'}</span>
        </div>
        <div class="wcount" aria-label="Time left in phase">
          {clock(phase.start + phase.seconds - elapsed)}
        </div>
      </div>
      <div class="wnext">
        {next ? `Next: ${next.name}${about(next.watts)}` : 'Next: ready to race'}
      </div>
      <div class="wnext">A suggestion only: shift as you like.</div>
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

/** What the ready screen says before a race against par (FR-29 "Par known before the start") */
export function ScoredReady({ c }: { c: Controller }) {
  const route = c.route!;
  const entries = useBoards(c);
  const now = useMemo(
    () => c.parNow(route),
    [route, c.settings.riderMass, c.settings.bikeMass, c.profile.profile.ability],
  );
  const best = bestOf(entries?.filter((e) => e.course === courseOf(route)) ?? []);
  return (
    <>
      <span>
        Have a drink and switch on the fan. Start pedalling as soon as you press Start: the clock
        runs on through pauses.
      </span>
      {now ? (
        <span class="par-line">
          Par <strong>{formatRaceTime(now.par.seconds).replace(/\.\d$/, '')}</strong> at{' '}
          {Math.round(now.par.power)} W
          {now.state !== 'measured' && ' · your score will be unofficial'}
        </span>
      ) : (
        <span class="hint">Without a threshold power there is no par: only your time counts.</span>
      )}
      {best && <span class="best-time">Your best {formatScore(best.seconds, best.par)}</span>}
      {best && c.settings.ghost && (
        <label class="check">
          <input
            type="checkbox"
            role="switch"
            checked={c.settings.bestGhost}
            onChange={(e) =>
              c.updateSettings({ ...c.settings, bestGhost: e.currentTarget.checked })
            }
          />
          Ride your best score too
        </label>
      )}
    </>
  );
}
