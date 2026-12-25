/**
 * The calibration races (FR-28.5 to FR-28.8, FR-28.13): the courses, the warm-up, whether an
 * effort counts, and the pacing coaching. Pure.
 */
import { SPEED_MODEL_VERSION } from './physics';
import type { CalibrationRecord, Recording } from './score';
import { powerAt } from './ability';
import type { RaceKind } from './powerProfile';
import { ruledOut } from './race';
import type { Route } from './route';
import { estimateFromRoute, type TimeParams } from './routeFacts';
import { STALE_MS } from './state';
import type { Ride } from './types';
import type { Step } from './workout';

export type { RaceKind };

/** Built-in routes; none of them has a wind */
export const COURSES = {
  tokyo: 'builtin:tokyo',
  zurich: 'builtin:zurich-short',
  montreal: 'builtin:montreal',
} as const;

export const WARMUP_S = 180;
export const GET_READY_S = 30;
/** The phases of the warm-up, with their suggested power as a share of the threshold power */
const WARMUP_PHASES = [
  { name: 'Easy', seconds: 40, share: 0.45 },
  { name: 'Steady', seconds: 40, share: 0.6 },
  { name: 'Brisk', seconds: 40, share: 0.75 },
  { name: 'Short push', seconds: 30, share: 1 },
  { name: 'Get ready', seconds: GET_READY_S, share: 0.45 },
] as const;

/**
 * The warm-up drawn as the steps of a workout. Its powers are suggestions: the road is flat and
 * nothing is controlled. Without a threshold power only the shape is meant, in percent.
 */
export function warmupSteps(threshold: number | undefined): Step[] {
  let start = 0;
  return WARMUP_PHASES.map((p, index) => {
    const step: Step = {
      index,
      start,
      seconds: p.seconds,
      kind: 'steady',
      control: 'sim',
      name: p.name,
      // to the nearest 5 W: it is a rough aim
      watts: threshold ? Math.round((threshold * p.share) / 5) * 5 : p.share * 100,
    };
    start += p.seconds;
    return step;
  });
}

/** The phase `elapsed` seconds into the warm-up; the last one stays at its end */
export function warmupPhase(steps: readonly Step[], elapsed: number): Step {
  return steps.find((s) => elapsed < s.start + s.seconds) ?? steps[steps.length - 1]!;
}

/** What the bar says during a phase */
export const warmupPrompt = (phase: Step): string =>
  phase.name === 'Short push' || phase.name === 'Get ready' ? phase.name : 'Build up gently';

/** The model is unreliable under this: a shorter Tokyo ride does not count */
export const MIN_SHORT_S = 120;
export const LONG_WAIT_MS = 20 * 60_000;
/** A gap in the power readings longer than this ends the effort */
export const MAX_GAP_S = 5;

export const RACE_NAME: Record<RaceKind | 'scored', string> = {
  short: 'Short race',
  long: 'Long race',
  scored: 'Race',
};

/** The time the model gives a rider of this ability on a course, pacing it evenly, seconds */
export function predictSeconds(
  route: Route,
  ability: { cp: number; wprime: number },
  body: Omit<TimeParams, 'power' | 'difficulty'>,
): number {
  // the time at P(t) falls as t falls: find where the two meet
  let lo = 1;
  let hi = 6 * 3600;
  while (hi - lo > 0.5) {
    const t = (lo + hi) / 2;
    const params = { ...body, power: powerAt(ability, t), difficulty: 100 };
    if (estimateFromRoute(route, params).seconds > t) lo = t;
    else hi = t;
  }
  return hi;
}

/** Target of the long race: a share of the short one's average */
export const LONG_TARGET_SHARE = 0.78;
export const EASE_OFF_SHARE = 1.08;

export function coachPrompt(kind: RaceKind, share: number): string {
  if (kind === 'short') {
    if (share < 0.25) return 'Build up. Don’t sprint.';
    return share < 0.7 ? 'Hold it there.' : 'Now everything you have.';
  }
  if (share < 0.15) return 'Hold back. It should feel too easy.';
  if (share < 0.5) return 'Settle in. Breathe.';
  if (share < 0.75) return 'Feeling good? Add a little.';
  return share < 0.92 ? 'Dig in.' : 'Empty the tank.';
}

/**
 * The prompt and the target shown at this share of the course. The target paces the first half
 * only, so that it does not cap the result.
 */
export function coaching(
  kind: RaceKind,
  share: number,
  targetW: number | undefined,
  power10s: number | undefined,
): { prompt: string; target?: number } {
  const target = share < 0.5 ? targetW : undefined;
  if (target === undefined) return { prompt: coachPrompt(kind, share) };
  const hard = power10s !== undefined && power10s > target * EASE_OFF_SHARE;
  return {
    prompt: hard ? `Ease off: ${target} W is enough for now.` : coachPrompt(kind, share),
    target,
  };
}

/** Race time and average power from Start to the finish, zeros included; none without a finish */
export function raceEffort(ride: Ride): { seconds: number; watts: number } | undefined {
  const race = ride.route?.race;
  if (race?.seconds === undefined) return undefined;
  const samples = samplesOfRace(ride, race.startedAt + race.seconds * 1000);
  if (!samples.length) return undefined;
  const sum = samples.reduce((a, s) => a + (s.power ?? 0), 0);
  return { seconds: race.seconds, watts: Math.round(sum / samples.length) };
}

const samplesOfRace = (ride: Ride, end: number) => ride.samples.filter((s) => s.t <= end + 500);

/** Power and heart rate of every second from Start to the finish; none without a finish */
export function recordingOf(ride: Ride): Recording | undefined {
  const race = ride.route?.race;
  if (race?.seconds === undefined) return undefined;
  const samples = samplesOfRace(ride, race.startedAt + race.seconds * 1000);
  if (!samples.length) return undefined;
  return {
    power: samples.map((s) => s.power ?? null),
    heartRate: samples.map((s) => s.heartRate ?? null),
  };
}

/** What to keep of a calibration race; none unless it counted */
export function calibrationRecordOf(ride: Ride): CalibrationRecord | undefined {
  const { race } = ride.route ?? {};
  const cal = ride.calibration;
  const recording = recordingOf(ride);
  if (!cal?.result || cal.result.why || !race?.setup || !recording) return undefined;
  return {
    id: ride.id,
    course: race.course,
    route: cal.course,
    date: ride.startedAt,
    seconds: race.seconds!,
    model: SPEED_MODEL_VERSION,
    ...race.setup,
    recording,
  };
}

/** Why a calibration race does not count; undefined when it does (FR-28.7) */
export function whyNotCalibrated(ride: Ride): string | undefined {
  const rr = ride.route;
  if (!ride.calibration || !rr) return 'This was not a calibration race.';
  const out = ruledOut(rr);
  if (out) return out;
  const race = rr.race!;
  if (race.seconds === undefined) return 'The end of the course was not reached.';
  const broken = brokenEffort(ride);
  if (broken) return broken;
  if (ride.calibration.kind === 'short' && race.seconds < MIN_SHORT_S) {
    return ride.calibration.course === COURSES.tokyo
      ? 'Finished in under 2:00, which is too short to measure from. Ride the short race on Zurich instead.'
      : 'Finished in under 2:00, which is too short to measure from.';
  }
  return undefined;
}

/** Why a finished race was not ridden in one piece (FR-28.7, FR-29.4); undefined when it was */
export function brokenEffort(ride: Ride): string | undefined {
  const race = ride.route?.race;
  if (race?.seconds === undefined) return 'The end of the course was not reached.';
  const end = race.startedAt + race.seconds * 1000;
  if (ride.events.some((e) => e.type === 'stop' && e.t < end - 500)) {
    return 'The ride was paused or reloaded. The effort has to be in one piece.';
  }
  // a reading stays in force for a while, so a gap shows that much later
  const allowed = MAX_GAP_S - STALE_MS / 1000;
  let missing = 0;
  let last = race.startedAt;
  for (const s of samplesOfRace(ride, end)) {
    missing = s.power === undefined ? missing + 1 : 0;
    if (missing > allowed || s.t - last > (MAX_GAP_S + 1) * 1000) {
      return `The power readings stopped for more than ${MAX_GAP_S} s.`;
    }
    last = s.t;
  }
  return undefined;
}
