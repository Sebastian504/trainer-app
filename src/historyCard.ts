/** What a card of the ride history shows (FR-27.2, FR-27.3). Pure: figures and an SVG string. */
import { totals } from './fit';
import {
  MAX_POINTS,
  routeBands,
  routePoints,
  thin,
  unreachedSteps,
  workoutBars,
  workoutTop,
  type Box,
  type PowerPoint,
} from './rideImage';
import { ascentRidden, normalizedPower } from './rideSummary';
import type { Ride, Sample } from './types';
import { expandWorkout, lapsFor, totalSeconds, type Step } from './workout';
import { boundaries, ZONE_COLORS, zoneOf } from './zones';

export { MAX_POINTS, thin, type PowerPoint };

export const GRAPH: Box = { gx: 0, gy: 0, gw: 600, gh: 150 };

export interface CardFigure {
  label: string;
  value: string;
}

function duration(seconds: number): string {
  const s = Math.round(seconds);
  const pad = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

/** `ftpNow` stands in for rides that did not record the FTP of their day */
export function historyFigures(ride: Ride, ftpNow?: number): CardFigure[] {
  const t = totals(ride);
  const np = normalizedPower(ride.samples);
  const ftp = ride.zones?.ftp ?? ftpNow;
  const hasSpeed = ride.samples.some((s) => s.speed !== undefined);
  const out: CardFigure[] = [{ label: 'Time', value: duration(t.timerSec) }];
  const add = (label: string, v: number | undefined, digits = 0) => {
    if (v !== undefined && Number.isFinite(v)) out.push({ label, value: v.toFixed(digits) });
  };
  add('Distance km', hasSpeed && t.distance > 0 ? t.distance / 1000 : undefined, 1);
  add('Avg power W', t.power.avg);
  add('Norm. power W', np);
  add('Avg heart rate', t.heartRate.avg);
  if (ride.route) add('Ascent m', ascentRidden(ride));
  if (ride.workout && np !== undefined && ftp)
    add('TSS', ((t.timerSec * np * (np / ftp)) / (ftp * 3600)) * 100);
  return out;
}

/**
 * Each second at its place in the plan (FR-27.3): a skip leaves the rest of its step empty, and
 * riding after the workout ended is left out.
 */
export function onPlan(
  samples: readonly Sample[],
  steps: readonly Step[],
  skips: readonly number[],
): { x: number; power?: number }[] {
  return lapsFor(steps, samples.length, skips).flatMap((lap) => {
    const step = steps[lap.step];
    if (!step) return [];
    return samples
      .slice(Math.floor(lap.from), Math.floor(lap.to))
      .map((s, i) => ({ x: step.start + i, power: s.power }));
  });
}

const n1 = (v: number) => String(Math.round(v * 10) / 10);

function line(points: readonly PowerPoint[], top: number): string {
  let d = '';
  let pen = false;
  for (const p of points) {
    if (p.y === undefined) {
      pen = false;
      continue;
    }
    const at = `${n1(p.x * GRAPH.gw)},${n1(GRAPH.gh - (p.y / top) * GRAPH.gh)}`;
    // a lone point between two gaps still shows, as a dot
    d += pen ? `L${at}` : `M${at}h0.01`;
    pen = true;
  }
  return d
    ? `<path class="power" d="${d}" fill="none" stroke="#eef5f0" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`
    : '';
}

const topOf = (points: readonly PowerPoint[], least: number) =>
  Math.max(least, ...points.map((p) => (p.y ?? 0) * 1.1));

/** The bars of a free ride, in the colours of the zones of its day */
function zoneBars(ride: Ride): string {
  const points = thin(
    ride.samples.map((s, i) => ({ x: i, power: s.power })),
    ride.samples.length,
  );
  if (ride.samples.filter((s) => s.power !== undefined).length < 2) return '';
  const top = topOf(points, 100);
  const z = ride.zones;
  const bounds = z?.ftp ? boundaries(z.ftp, z.power) : undefined;
  const w = GRAPH.gw / points.length;
  return points
    .map((p) => {
      if (p.y === undefined) return '';
      const h = (p.y / top) * GRAPH.gh;
      const fill = bounds ? ZONE_COLORS[zoneOf(p.y, bounds) - 1] : '#4ade80';
      // a little wider than its stretch, so that no seams show between bars
      return `<rect x="${n1(p.x * GRAPH.gw - w / 2)}" y="${n1(GRAPH.gh - h)}" width="${n1(w + 0.3)}" height="${n1(h)}" fill="${fill}"/>`;
    })
    .join('');
}

function workoutBody(ride: Ride, workout: NonNullable<Ride['workout']>): string {
  const steps = expandWorkout(workout.resolved);
  const points = thin(onPlan(ride.samples, steps, workout.skips), totalSeconds(steps), true);
  const top = topOf(points, workoutTop(steps));
  const unreached = unreachedSteps(ride, steps, ride.samples.length);
  return workoutBars(steps, unreached, top, GRAPH).join('') + line(points, top);
}

function routeBody(ride: Ride): string {
  const pts = routePoints(ride);
  const d0 = pts[0]!.distance;
  const span = Math.max(pts.at(-1)!.distance - d0, 1);
  // a stretch skipped on the route has no power to draw across it
  const gaps = new Set((ride.route?.gaps ?? []).map((g) => g.at));
  const points = thin(
    pts.map((s) => ({ x: s.distance - d0, power: s.power })),
    span,
  );
  const skipped = ride.samples.flatMap((s, i) => {
    const prev = ride.samples[i - 1];
    return gaps.has(i) && prev ? [[(prev.distance - d0) / span, (s.distance - d0) / span]] : [];
  });
  const cut = points.map((p) => (skipped.some(([a, b]) => p.x > a! && p.x < b!) ? { x: p.x } : p));
  for (const [a, b] of skipped) cut.push({ x: (a! + b!) / 2 });
  cut.sort((a, b) => a.x - b.x);
  return routeBands(pts, GRAPH).join('') + line(cut, topOf(points, 100));
}

/** The graph of a card as an SVG string, or undefined when there is nothing to draw */
export function historyGraph(ride: Ride): string | undefined {
  const body =
    ride.route && routePoints(ride).length >= 2
      ? routeBody(ride)
      : ride.workout
        ? workoutBody(ride, ride.workout)
        : zoneBars(ride);
  if (!body) return undefined;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="history-graph" viewBox="0 0 ${GRAPH.gw} ${GRAPH.gh}" preserveAspectRatio="none" aria-hidden="true">${body}</svg>`;
}
