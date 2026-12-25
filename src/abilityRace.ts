/**
 * The calibration races (FR-28.5 to FR-28.8, FR-28.13): the courses, the warm-up, whether an
 * effort counts, and the pacing coaching. Pure.
 */
import { powerAt } from './ability';
import type { RaceKind } from './powerProfile';
import { ruledOut } from './race';
import type { Route } from './route';
import { estimateFromRoute, type TimeParams } from './routeFacts';
import { STALE_MS } from './state';
import type { Ride } from './types';

export type { RaceKind };

/** Built-in routes; none of them has a wind */
export const COURSES = {
  tokyo: 'builtin:tokyo',
  zurich: 'builtin:zurich-short',
  montreal: 'builtin:montreal',
} as const;

export const WARMUP_S = 180;
export const GET_READY_S = 30;
/** The model is unreliable under this: a shorter Tokyo ride does not count */
export const MIN_SHORT_S = 120;
export const LONG_WAIT_MS = 20 * 60_000;
/** A gap in the power readings longer than this ends the effort */
export const MAX_GAP_S = 5;

export const RACE_NAME: Record<RaceKind, string> = { short: 'Short race', long: 'Long race' };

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

/** Why a calibration race does not count; undefined when it does (FR-28.7) */
export function whyNotCalibrated(ride: Ride): string | undefined {
  const rr = ride.route;
  if (!ride.calibration || !rr) return 'This was not a calibration race.';
  const out = ruledOut(rr);
  if (out) return out;
  const race = rr.race!;
  if (race.seconds === undefined) return 'The end of the course was not reached.';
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
  if (ride.calibration.kind === 'short' && race.seconds < MIN_SHORT_S) {
    return ride.calibration.course === COURSES.tokyo
      ? 'Finished in under 2:00, which is too short to measure from. Ride the short race on Zurich instead.'
      : 'Finished in under 2:00, which is too short to measure from.';
  }
  return undefined;
}
