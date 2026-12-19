import type { HistoryPoint } from './history';

/** A value to draw, in display units. Undefined means missing. */
export type Accessor = (p: HistoryPoint) => number | undefined;

export const power: Accessor = (p) => p.power;
export const power3s: Accessor = (p) => p.power3s;
export const cadence: Accessor = (p) => p.cadence;
export const heartRate: Accessor = (p) => p.heartRate;
/** Virtual speed in km/h, as the tile shows it */
export const speedKmh: Accessor = (p) => (p.speed === undefined ? undefined : p.speed * 3.6);

/** Vertical scale rules (FR-9.6). The floors are starting values, to be tuned on the trainer. */
export interface ScaleRule {
  floor: readonly [number, number];
  /** The scale grows in multiples of this */
  step: number;
}

export const SCALE_RULES = {
  power: { floor: [0, 300], step: 50 },
  cadence: { floor: [40, 120], step: 10 },
  heartRate: { floor: [60, 180], step: 10 },
  speed: { floor: [0, 40], step: 10 },
} as const satisfies Record<string, ScaleRule>;

/**
 * The floor, grown to the next round step beyond the data. Stateless, so it shrinks
 * back as soon as the data that caused the growth leaves the window.
 */
export function niceScale(values: readonly number[], rule: ScaleRule): [lo: number, hi: number] {
  let [lo, hi] = rule.floor;
  if (values.length) {
    lo = Math.min(lo, Math.floor(Math.min(...values) / rule.step) * rule.step);
    hi = Math.max(hi, Math.ceil(Math.max(...values) / rule.step) * rule.step);
  }
  return [lo, hi];
}

export interface PathOptions {
  /** Time at the "now" position, unix ms */
  now: number;
  windowMs: number;
  scale: readonly [number, number];
  width: number;
  height: number;
  /** Where "now" sits across the width, 0 to 1 (FR-9.10) */
  nowPos?: number;
  /** A larger step between two points breaks the line */
  maxGapMs?: number;
}

export interface Paths {
  line: string;
  area: string;
}

/** Values of points that fall inside the window. */
export function visibleValues(
  points: readonly HistoryPoint[],
  get: Accessor,
  now: number,
  windowMs: number,
): number[] {
  const out: number[] = [];
  for (const p of points) {
    const v = get(p);
    const age = now - p.t;
    if (v !== undefined && age >= 0 && age <= windowMs) out.push(v);
  }
  return out;
}

const f = (n: number) => String(Math.round(n * 10) / 10);

/**
 * SVG path data for one series. The x position of a point is its age; missing values and
 * steps longer than maxGapMs break the line (FR-9.5), never interpolated.
 */
export function buildPaths(points: readonly HistoryPoint[], get: Accessor, o: PathOptions): Paths {
  const nowPos = o.nowPos ?? 1;
  const maxGap = o.maxGapMs ?? 1500;
  const [lo, hi] = o.scale;
  const span = hi - lo || 1;
  const x = (t: number) => nowPos * o.width * (1 - (o.now - t) / o.windowMs);
  const y = (v: number) => o.height * (1 - Math.min(1, Math.max(0, (v - lo) / span)));

  const runs: [number, number][][] = [];
  let prevT: number | undefined;
  for (const p of points) {
    const v = get(p);
    const age = o.now - p.t;
    if (v === undefined || age < 0 || age > o.windowMs) {
      prevT = undefined;
      continue;
    }
    if (prevT === undefined || p.t - prevT > maxGap) runs.push([]);
    (runs.at(-1) as [number, number][]).push([x(p.t), y(v)]);
    prevT = p.t;
  }

  let line = '';
  let area = '';
  for (const run of runs) {
    const [x0, y0] = run[0] as [number, number];
    line += `M${f(x0)} ${f(y0)}`;
    if (run.length === 1) line += `L${f(x0)} ${f(y0)}`;
    for (const [px, py] of run.slice(1)) line += `L${f(px)} ${f(py)}`;
    if (run.length > 1) {
      const [xn] = run.at(-1) as [number, number];
      area += `M${f(x0)} ${f(o.height)}`;
      for (const [px, py] of run) area += `L${f(px)} ${f(py)}`;
      area += `L${f(xn)} ${f(o.height)}Z`;
    }
  }
  return { line, area };
}
