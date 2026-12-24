import { bodyOf, steadySpeed, TOP_SPEED_MPS, type Body } from './physics.ts';
import { GRADIENT_LIMIT_PCT, headwindAt, type Route, type Wind } from './route.ts';
import type { Settings } from './types.ts';

/**
 * Route facts and the ride time estimate (FR-15.1 to FR-15.6). Pure: no I/O.
 * The facts are known without the full route, so the library lists, filters, and times a
 * built-in route without fetching it.
 */

// ---- facts ----

export const BAND_PCT = 0.5;
/** Bands of 0.5 % from -20 % to +30 % (FR-15.2) */
export const BAND_COUNT = Math.round((GRADIENT_LIMIT_PCT.max - GRADIENT_LIMIT_PCT.min) / BAND_PCT);
export const THUMB_POINTS = 60;
/** Headwinds are summarised in steps of this many m/s (FR-24.9) */
export const HEADWIND_STEP = 0.5;
/** The thumbnail scale is never finer than this many metres, so a flat route stays flat */
export const THUMB_MIN_SPAN_M = 20;

export interface RouteFacts {
  /** Metres */
  length: number;
  ascent: number;
  descent: number;
  /** Ascent divided by length, percent (FR-15 "average gradient") */
  gradient: number;
  /** About 60 points along the route: whole metres above its lowest point, so routes compare */
  thumb: number[];
  /** Metres of the route in each 0.5 % gradient band from -20 % to +30 % */
  bands: number[];
  /**
   * Mean gradient in percent of each band that has any metres, in the order of `bands`. Missing
   * only in an old index, where the middle of the band stands in.
   */
  bandMeans?: number[];
  wind?: Wind;
  /**
   * With a wind: the route in groups of 0.5 % gradient and 0.5 m/s headwind, as
   * [mean headwind in m/s, mean gradient in percent, metres]. A calm route has `bands` only.
   */
  windBands?: [number, number, number][];
  /** Latitude and longitude of the start, for the overview map (FR-23.6); missing only in an old index */
  start?: [number, number];
}

const round = (v: number, digits: number) => {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
};

export const bandIndex = (gradientPct: number): number =>
  Math.min(
    BAND_COUNT - 1,
    Math.max(0, Math.floor((gradientPct - GRADIENT_LIMIT_PCT.min) / BAND_PCT)),
  );

/** The gradient a band stands for: its middle */
export const bandGradient = (i: number): number => GRADIENT_LIMIT_PCT.min + (i + 0.5) * BAND_PCT;

/** Length of the route in each gradient band, metres */
export function gradientSummary(route: Pick<Route, 'gradient' | 'step'>): number[] {
  const bands = new Array<number>(BAND_COUNT).fill(0);
  for (const g of route.gradient) bands[bandIndex(g)]! += route.step;
  return bands;
}

/** The mean gradient of each band that the route has any metres in, in band order */
function bandMeans(route: Pick<Route, 'gradient'>): number[] {
  const sums = new Array<number>(BAND_COUNT).fill(0);
  const counts = new Array<number>(BAND_COUNT).fill(0);
  for (const g of route.gradient) {
    sums[bandIndex(g)]! += g;
    counts[bandIndex(g)]! += 1;
  }
  return sums.flatMap((s, i) => (counts[i] ? [round(s / counts[i]!, 2)] : []));
}

/** Elevation sampled at `n` evenly spaced points, in whole metres above the lowest one */
export function thumbnailPoints(elevation: readonly number[], n = THUMB_POINTS): number[] {
  const last = elevation.length - 1;
  const at = (x: number) => {
    const i = Math.min(Math.floor(x), last - 1);
    const f = x - i;
    return (elevation[i] as number) + ((elevation[i + 1] as number) - (elevation[i] as number)) * f;
  };
  const ys = Array.from({ length: n }, (_, k) => at((k / (n - 1)) * last));
  const lo = Math.min(...ys);
  return ys.map((y) => Math.round(y - lo));
}

/** The height every thumbnail in a list is drawn against: the biggest relief among them */
export const thumbScale = (thumbs: readonly (readonly number[])[]): number =>
  Math.max(THUMB_MIN_SPAN_M, ...thumbs.map((t) => Math.max(0, ...t)));

/** The smallest relief among the thumbnails (at least one metre), which fills half the height */
export const thumbLow = (thumbs: readonly (readonly number[])[]): number =>
  Math.min(Infinity, ...thumbs.filter((t) => t.length > 1).map((t) => Math.max(1, ...t)));

/** The headwind of each step of the route, m/s, taken at its middle */
const headwinds = (r: Route): number[] =>
  r.gradient.map((_, i) => headwindAt(r, (i + 0.5) * r.step));

function windSummary(r: Route): [number, number, number][] {
  const groups = new Map<string, { wind: number; gradient: number; metres: number }>();
  headwinds(r).forEach((w, i) => {
    const gradient = r.gradient[i] as number;
    const key = `${Math.round(w / HEADWIND_STEP)}:${bandIndex(gradient)}`;
    const g = groups.get(key) ?? { wind: 0, gradient: 0, metres: 0 };
    g.wind += w * r.step;
    g.gradient += gradient * r.step;
    g.metres += r.step;
    groups.set(key, g);
  });
  // means, not the middle of the group: on a long, straight, flat road rounding would not even out
  return [...groups.values()].map((g) => [
    round(g.wind / g.metres, 2),
    round(g.gradient / g.metres, 2),
    g.metres,
  ]);
}

export function routeFacts(r: Route): RouteFacts {
  return {
    length: r.length,
    ascent: r.ascent,
    descent: r.descent,
    gradient: r.length > 0 ? round((r.ascent / r.length) * 100, 1) : 0,
    thumb: thumbnailPoints(r.elevation),
    bands: gradientSummary(r),
    bandMeans: bandMeans(r),
    ...(r.wind ? { wind: r.wind, windBands: windSummary(r) } : {}),
    // 5 decimals are about a metre
    start: [round(r.lat[0] as number, 5), round(r.lon[0] as number, 5)],
  };
}

// ---- effort ----

export const EFFORTS = [
  { id: 'easy', label: 'Easy', share: 0.6, note: 'A long ride with room to spare' },
  {
    id: 'steady',
    label: 'Steady',
    share: 0.75,
    note: 'A ride of an hour or more at a pace that can be held',
  },
  {
    id: 'hard',
    label: 'Hard',
    share: 0.9,
    note: 'A climb ridden near the limit, up to about an hour',
  },
] as const;
export type EffortId = (typeof EFFORTS)[number]['id'];
export const DEFAULT_EFFORT: EffortId = 'steady';

export const isEffort = (v: unknown): v is EffortId => EFFORTS.some((e) => e.id === v);
export const effortOf = (id: EffortId) => EFFORTS.find((e) => e.id === id)!;

/** FTP times the share of the effort, in whole watts (FR-15.4) */
export const effortPower = (ftp: number, id: EffortId): number =>
  Math.round(ftp * effortOf(id).share);

// ---- time model ----

/** The top speed of the ride, so that the estimate and the ride agree */
export const MAX_SPEED_MPS = TOP_SPEED_MPS;
/** A bad file or a very steep step cannot make the estimate explode */
export const MIN_SPEED_MPS = 3 / 3.6;

export interface TimeParams {
  /** Rider and bike, kg */
  massKg: number;
  cda: number;
  crr: number;
  /** Watts held on the whole route */
  power: number;
  /** Percent (FR-11.7) */
  difficulty: number;
}

export interface TimeEstimate {
  seconds: number;
  /** Metres per second over the whole route */
  avgSpeed: number;
}

/**
 * Speed in m/s at a steady power on a gradient (percent) with a headwind (m/s), by the model of
 * the ride, limited to 3 km/h and 70 km/h. The gear drops out, because the virtual gearing
 * scales both sides of the equation by the same factor.
 */
export function speedAt(gradientPct: number, p: TimeParams, headwind = 0): number {
  const body: Body = { massKg: p.massKg, cda: p.cda, crr: p.crr };
  const slope = (gradientPct / 100) * (p.difficulty / 100);
  return Math.max(MIN_SPEED_MPS, steadySpeed(body, p.power, slope, headwind, MAX_SPEED_MPS));
}

/** The numbers of the estimate from the rider's settings, FTP, effort, and difficulty (FR-15.4) */
export function timeParams(
  settings: Pick<Settings, 'riderMass' | 'bikeMass' | 'cda' | 'crr'>,
  ftp: number | undefined,
  effort: EffortId,
  difficulty: number,
): TimeParams | undefined {
  if (ftp === undefined) return undefined;
  return {
    ...bodyOf(settings),
    power: effortPower(ftp, effort),
    difficulty,
  };
}

/** The speed of every band for these numbers; the same table serves every route */
export function speedTable(p: TimeParams): number[] {
  return Array.from({ length: BAND_COUNT }, (_, i) => speedAt(bandGradient(i), p));
}

/** Time from a gradient summary and a table from `speedTable` (FR-15.3) */
export function estimateFromBands(
  bands: readonly number[],
  table: readonly number[],
): TimeEstimate {
  let seconds = 0;
  let length = 0;
  bands.forEach((m, i) => {
    seconds += m / (table[i] as number);
    length += m;
  });
  return { seconds, avgSpeed: seconds > 0 ? length / seconds : 0 };
}

/** Time from the 25 m steps of the full route, the reference for the summary */
export function estimateFromRoute(route: Route, p: TimeParams): TimeEstimate {
  let seconds = 0;
  const wind = headwinds(route);
  route.gradient.forEach((g, i) => (seconds += route.step / speedAt(g, p, wind[i])));
  const length = route.gradient.length * route.step;
  return { seconds, avgSpeed: seconds > 0 ? length / seconds : 0 };
}

/** An estimator for one set of numbers, computing the calm speed table once */
export function makeEstimator(
  p: TimeParams,
): (facts: Pick<RouteFacts, 'bands' | 'bandMeans' | 'windBands'>) => TimeEstimate {
  const table = speedTable(p);
  return ({ bands, bandMeans, windBands }) => {
    if (!windBands) {
      if (!bandMeans) return estimateFromBands(bands, table);
      let next = 0;
      const speeds = bands.map((m, i) => (m > 0 ? speedAt(bandMeans[next++]!, p) : table[i]!));
      return estimateFromBands(bands, speeds);
    }
    let seconds = 0;
    let length = 0;
    for (const [headwind, gradient, metres] of windBands) {
      seconds += metres / speedAt(gradient, p, headwind);
      length += metres;
    }
    return { seconds, avgSpeed: seconds > 0 ? length / seconds : 0 };
  };
}

// ---- display ----

/** Whole minutes, to the nearest 5 over 3 hours (FR-15.6) */
export function displayMinutes(seconds: number): number {
  const m = Math.round(seconds / 60);
  return m > 180 ? Math.round(m / 5) * 5 : m;
}

/** "45 min", "1 h 12 min", "10 h" */
export function formatDuration(seconds: number): string {
  const m = displayMinutes(seconds);
  if (m >= 600) return `${Math.round(m / 60)} h`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h === 0) return `${r} min`;
  return r === 0 ? `${h} h` : `${h} h ${r} min`;
}

/** "≈ 1 h 12 min" */
export const formatTime = (seconds: number): string => `≈ ${formatDuration(seconds)}`;

/** Thousands with a thin space, as in "1 600" */
export const spaced = (n: number): string =>
  Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');
