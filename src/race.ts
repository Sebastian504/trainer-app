/**
 * Route races (FR-25): the course of a route, the race clock and trace, whether a ride counts,
 * the ranking, and the ghost. Pure: no I/O and no clock of its own.
 */
import { SPEED_MODEL_VERSION } from './physics.ts';
import type { Route } from './route.ts';
import type { RaceProgress, Ride, RideRoute } from './types.ts';

export const TABLE_SIZE = 10;

/** One time in the table of a course (FR-25.4) */
export interface RaceEntry {
  /** The id of the ride it was ridden in */
  id: string;
  course: string;
  /** Version of the speed model the time was ridden with */
  model: number;
  /** Unix ms of the Start */
  date: number;
  /** Race time, to 0.1 s */
  seconds: number;
  /** Average over the race time while moving, W */
  power?: number;
  heartRate?: number;
  /** Bluetooth names, in the order they were used */
  trainers: string[];
  riderMass: number;
  bikeMass: number;
  cda: number;
  crr: number;
  /** Route position in whole metres for every second of race time, from second 0 */
  trace: number[];
}

// ---- course (FR-25.1) ----

/** 53-bit string hash (cyrb53) */
function hash(text: string, seed: number): string {
  let a = 0xdeadbeef ^ seed;
  let b = 0x41c6ce57 ^ seed;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(16).padStart(14, '0');
}

const courses = new WeakMap<Route, string>();

/** The fingerprint of a route's road and wind. Its name and library id are not part of it. */
export function courseOf(r: Route): string {
  let c = courses.get(r);
  if (!c) {
    const text = JSON.stringify([
      r.step,
      r.elevation,
      r.lat,
      r.lon,
      r.wind ? [r.wind.from, r.wind.speed] : null,
    ]);
    c = hash(text, 1) + hash(text, 2);
    courses.set(r, c);
  }
  return c;
}

// ---- race time and trace (FR-25.2) ----

export const newRace = (course: string, startedAt: number): RaceProgress => ({
  course,
  startedAt,
  trace: [],
  trainers: [],
  joules: 0,
  powerS: 0,
  beats: 0,
  heartS: 0,
});

export interface Advance {
  /** Unix ms at the end of the interval */
  now: number;
  /** Route position at its start and end, m */
  from: number;
  to: number;
  /** Seconds of riding the two positions are apart */
  seconds: number;
  length: number;
  power?: number;
  heartRate?: number;
}

const tenth = (v: number) => Math.round(v * 10) / 10;

/** Seconds since Start. It runs on after the finish. */
export function sinceStart(p: RaceProgress, now: number): number {
  return Math.max(0, (now - p.startedAt) / 1000);
}

/**
 * Follow one interval of riding. The clock runs on the wall clock from Start, so pauses, dropped
 * connections, and reloads count. It stops where the position crosses the end. Returns true when this interval finished the route.
 */
export function advanceRace(p: RaceProgress, a: Advance): boolean {
  if (p.seconds !== undefined) return false;
  const moved = a.to > a.from;
  const finished = a.to >= a.length && moved;
  // the share of the interval up to the end of the route
  const share = finished ? Math.min(1, Math.max(0, (a.length - a.from) / (a.to - a.from))) : 1;
  const ridden = a.seconds * share;
  const to = finished ? a.length : a.to;
  const end = (a.now - p.startedAt) / 1000 - (a.seconds - ridden);
  const begin = end - ridden;
  // seconds before the interval (a pause, a reload) stay where the rider was
  for (let s = p.trace.length; s <= end; s++) {
    const f = s <= begin || ridden <= 0 ? 0 : (s - begin) / ridden;
    p.trace.push(Math.round(Math.min(a.length, a.from + (to - a.from) * f)));
  }
  if (moved && a.power !== undefined) {
    p.joules += a.power * ridden;
    p.powerS += ridden;
  }
  if (a.heartRate !== undefined) {
    p.beats += a.heartRate * ridden;
    p.heartS += ridden;
  }
  if (finished) p.seconds = tenth(end);
  return finished;
}

/** The entry of a finished race, with the setup it was ridden with */
export function entryOf(p: RaceProgress, ride: Ride): RaceEntry {
  return {
    id: ride.id,
    course: p.course,
    model: SPEED_MODEL_VERSION,
    date: ride.startedAt,
    seconds: p.seconds ?? 0,
    ...(p.powerS > 0 ? { power: Math.round(p.joules / p.powerS) } : {}),
    ...(p.heartS > 0 ? { heartRate: Math.round(p.beats / p.heartS) } : {}),
    trainers: [...p.trainers],
    ...p.setup!,
    trace: [...p.trace],
  };
}

// ---- eligibility (FR-25.3) ----

/** Why the ride can no longer enter the table, known while it is ridden */
export function ruledOut(rr: RideRoute): string | undefined {
  if (rr.eased || rr.difficulty < 100) return 'The difficulty was below 100 %.';
  if (rr.skipped || rr.gaps?.length || rr.race?.skipped) return 'Part of the route was skipped.';
  if (rr.race?.calibrated) return 'A calibration ride ran during it.';
  if (!rr.race) return 'The race clock did not run from the start.';
  return undefined;
}

/** Why a ride does not count; undefined when it does */
export function whyNotCounted(rr: RideRoute): string | undefined {
  return (
    ruledOut(rr) ??
    (rr.race?.seconds === undefined ? 'The end of the route was not reached.' : undefined)
  );
}

// ---- ranking ----

const byTime = (a: RaceEntry, b: RaceEntry) => a.seconds - b.seconds || a.date - b.date;

/** The times of the current speed model, fastest first, and the earlier ones below them */
export function rankEntries(
  entries: readonly RaceEntry[],
  model = SPEED_MODEL_VERSION,
): { ranked: RaceEntry[]; earlier: RaceEntry[] } {
  return {
    ranked: entries.filter((e) => e.model === model).sort(byTime),
    earlier: entries.filter((e) => e.model !== model).sort(byTime),
  };
}

/** The 1-based rank the entry has, or would have, among the others of its model */
export function rankOf(entries: readonly RaceEntry[], entry: RaceEntry): number {
  const others = rankEntries(entries, entry.model).ranked.filter((e) => e.id !== entry.id);
  return 1 + others.filter((e) => byTime(e, entry) < 0).length;
}

export function ordinal(n: number): string {
  const tail = n % 100 >= 11 && n % 100 <= 13 ? 0 : n % 10;
  return `${n}${['th', 'st', 'nd', 'rd'][tail] ?? 'th'}`;
}

/** "3rd of 7", "New best, 24 s faster", or for one outside the table why it is not kept */
export function headline(entries: readonly RaceEntry[], entry: RaceEntry): string {
  const { ranked } = rankEntries(entries, entry.model);
  const others = ranked.filter((e) => e.id !== entry.id);
  const rank = rankOf(entries, entry);
  if (rank > TABLE_SIZE) return `${ordinal(rank)}: not in the top ${TABLE_SIZE}, so not kept`;
  const next = others[0];
  if (rank === 1 && !next) return 'New best, the first time on this course';
  if (rank === 1 && next && next.seconds > entry.seconds) {
    const gain = tenth(next.seconds - entry.seconds);
    return `New best, ${gain < 10 ? gain.toFixed(1) : Math.round(gain)} s faster`;
  }
  return `${ordinal(rank)} of ${Math.min(TABLE_SIZE, others.length + 1)}`;
}

/** "42:17.3" or "1:02:05.0" */
export function formatRaceTime(seconds: number): string {
  const t = Math.round(seconds * 10);
  const h = Math.floor(t / 36000);
  const m = Math.floor((t % 36000) / 600);
  const s = (t % 600) / 10;
  const ss = s.toFixed(1).padStart(4, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

// ---- ghost (FR-25.6) ----

/** Where the ghost was after `t` seconds of its race, m. After its finish it waits at the end. */
export function ghostPosition(e: RaceEntry, t: number, length: number): number {
  if (t <= 0 || e.trace.length === 0) return 0;
  if (t >= e.seconds) return length;
  const i = Math.min(Math.floor(t), e.trace.length - 1);
  const a = e.trace[i] as number;
  const next = e.trace[i + 1];
  // past the last whole second the trace leads to the finish
  const b = next ?? length;
  const span = next === undefined ? e.seconds - i : 1;
  return a + (b - a) * (span > 0 ? Math.min(1, (t - i) / span) : 1);
}

/** The race time at which the ghost first reached a position */
export function ghostTimeAt(
  e: Pick<RaceEntry, 'seconds' | 'trace'>,
  position: number,
  length: number,
): number {
  if (position <= 0 || e.trace.length === 0) return 0;
  if (position >= length) return e.seconds;
  let lo = 0;
  let hi = e.trace.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((e.trace[mid] as number) < position) lo = mid + 1;
    else hi = mid;
  }
  if (lo === 0) return 0;
  const a = e.trace[lo - 1] as number;
  const next = e.trace[lo];
  const b = next ?? length;
  const span = next === undefined ? e.seconds - (lo - 1) : 1;
  return lo - 1 + (b > a ? ((position - a) / (b - a)) * span : 0);
}

/** The rider's race time less the ghost's at the same position: negative is ahead */
export function ghostGap(e: RaceEntry, time: number, position: number, length: number): number {
  return time - ghostTimeAt(e, position, length);
}

const clockOf = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** "8 s under par" or "12 s over par" (FR-29.6) */
export function parGapLabel(gap: number): { text: string; note: string; side: -1 | 0 | 1 } {
  const s = Math.round(Math.abs(gap));
  if (s === 0) return { text: '0 s', note: 'on par', side: 0 };
  const side = gap < 0 ? -1 : 1;
  return {
    text: s < 100 ? `${s} s` : clockOf(s),
    note: `${side < 0 ? 'under' : 'over'} par`,
    side,
  };
}

/** "−8 s" (ahead) or "+12 s" (behind), and how it is read out */
export function gapLabel(gap: number): { text: string; spoken: string; side: -1 | 0 | 1 } {
  const s = Math.round(Math.abs(gap));
  if (s === 0) return { text: '0 s', spoken: 'level with the ghost', side: 0 };
  const side = gap < 0 ? -1 : 1;
  return {
    text: `${side < 0 ? '−' : '+'}${s < 100 ? `${s} s` : clockOf(s)}`,
    spoken: `${s} ${s === 1 ? 'second' : 'seconds'} ${side < 0 ? 'ahead' : 'behind'}`,
    side,
  };
}
