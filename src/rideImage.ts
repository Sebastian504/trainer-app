import { totals } from './fit';
import { ascentRidden, fileBase, normalizedPower } from './rideSummary';
import { bandColor } from './route';
import type { Ride, RideFtpResult, Sample } from './types';
import { expandWorkout, lapsFor, peakWatts, totalSeconds, type Step } from './workout';

/** Ride image (FR-18): one card per route or workout ride, as an SVG string. */

export const CARD_W = 1080;
/** The shape of the photo box in Strava's feed, 676 × 437: any other shape is cut off there */
export const CARD_H = 698;
/** Safe area: at least 6 % of the width at the sides and 8 % of the height at top and bottom (FR-18.12) */
export const MARGIN_X = 72;
export const MARGIN_Y = 56;
/** A ride shorter than this has no card (FR-18.14), timer seconds */
export const MIN_CARD_S = 60;

const FIGURE_PX = 66;
const LABEL_PX = 30;
const ROW_PITCH = 112;
const MAX_PER_ROW = 4;
const NOTE_PX = 32;
/** From the top of a row of figures to the baseline of its labels */
const ROW_H = 96;
const MAX_SEGMENTS = 150;

const BG = '#0c1512';
const FG = '#eef5f0';
const DIM = '#93aa9e';
const ACCENT = '#4ade80';
const SIM = '#60a5fa';
const ERR = '#f87171';
const ERG = '#b58cff';
/** The app's font, put into the image when it is drawn (cardFont.ts) */
const FONT = "'Barlow Semi Condensed', system-ui, sans-serif";
/** The heads of the milestones */
const ORANGE = '#fb923c';
/** A route card keeps these out of its row of figures: they stand on milestones over the profile */
const STONE_LABELS: Record<string, { head: string; unit: string }> = {
  'Distance km': { head: 'Distance', unit: 'km' },
  'Ascent m': { head: 'Ascent', unit: 'm' },
};
const STONE_W = 134;
const STONE_HEAD_H = 62;
const STONE_H = 164;
const STONE_GAP = 16;
/** The stones rise from the graph into the space beside the date */
const STONE_TOP = MARGIN_Y + 68;

export type CardKind = 'route' | 'workout';

export interface CardOptions {
  /** The rider's threshold power in watts, only to work out TSS. It is never drawn. */
  ftp?: number;
}

export interface Figure {
  value: string;
  label: string;
  /** The figure as one phrase for the Strava description (FR-19.4), for example "Distance 31.4 km" */
  plain: string;
}

/** The figures of a ride without a card, for the Strava description (FR-19.4) */
export type FigureKind = CardKind | 'free';

/** Which card a ride gets, or undefined when it gets none (FR-18.1, FR-18.14) */
export function cardKind(ride: Ride): CardKind | undefined {
  if (totals(ride).timerSec < MIN_CARD_S) return undefined;
  if (ride.route) {
    return ride.samples.filter((s) => s.altitude !== undefined).length >= 2 ? 'route' : undefined;
  }
  return ride.workout ? 'workout' : undefined;
}

/** `<file base>-route.png` or `<file base>-workout.png` (FR-18.10) */
export function cardFilename(ride: Ride): string | undefined {
  const kind = cardKind(ride);
  return kind && `${fileBase(ride)}-${kind}.png`;
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n1 = (v: number) => String(Math.round(v * 10) / 10);

function clock(totalSeconds: number): string {
  const s = Math.round(totalSeconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

/** The figures of a card, in order, without the ones that have no value (FR-18.5) */
export function cardFigures(ride: Ride, kind: FigureKind, opts: CardOptions = {}): Figure[] {
  const t = totals(ride);
  const np = normalizedPower(ride.samples);
  const tss =
    np !== undefined && opts.ftp
      ? ((t.timerSec * np * (np / opts.ftp)) / (opts.ftp * 3600)) * 100
      : undefined;
  const hasSpeed = ride.samples.some((s) => s.speed !== undefined);
  const out: (Figure | undefined)[] = [];
  /** `label` is drawn on the card; `name` and `unit` make the description phrase */
  const fig = (
    v: number | undefined,
    label: string,
    fmt: (v: number) => string,
    name: string,
    unit = '',
  ): Figure | undefined =>
    v === undefined || !Number.isFinite(v)
      ? undefined
      : { value: fmt(v), label, plain: `${name} ${fmt(v)}${unit && ` ${unit}`}` };
  const w = (v: number) => String(Math.round(v));
  const dist = t.distance > 0 && hasSpeed ? t.distance / 1000 : undefined;
  if (kind === 'route') {
    out.push(
      fig(dist, 'Distance km', (v) => v.toFixed(1), 'Distance', 'km'),
      fig(t.timerSec, 'Time', clock, 'Time'),
      fig(ascentRidden(ride), 'Ascent m', w, 'Ascent', 'm'),
      fig(t.power.avg, 'Avg power W', w, 'Avg power', 'W'),
      fig(np, 'Norm. power W', w, 'NP', 'W'),
      fig(
        hasSpeed && t.timerSec > 0 ? (t.distance / t.timerSec) * 3.6 : undefined,
        'Speed km/h',
        n1,
        'Avg speed',
        'km/h',
      ),
      fig(t.heartRate.avg, 'Avg heart rate', w, 'Avg HR'),
    );
  } else if (kind === 'workout') {
    out.push(
      fig(t.timerSec, 'Duration', clock, 'Time'),
      fig(t.power.avg, 'Avg power W', w, 'Avg power', 'W'),
      fig(np, 'Norm. power W', w, 'NP', 'W'),
      fig(tss, 'TSS', w, 'TSS'),
      fig(t.heartRate.avg, 'Avg heart rate', w, 'Avg HR'),
      fig(t.cadence.avg, 'Avg cadence rpm', w, 'Avg cadence', 'rpm'),
    );
  } else {
    out.push(
      fig(t.timerSec, 'Time', clock, 'Time'),
      fig(dist, 'Distance km', (v) => v.toFixed(1), 'Distance', 'km'),
      fig(t.power.avg, 'Avg power W', w, 'Avg power', 'W'),
      fig(np, 'Norm. power W', w, 'NP', 'W'),
      fig(t.heartRate.avg, 'Avg heart rate', w, 'Avg HR'),
    );
  }
  return out.filter((f): f is Figure => f !== undefined);
}

/** The result line of a test workout, for example "Estimated threshold power 232 W" (FR-18.6) */
export function testResultLine(ride: Ride): string | undefined {
  const lines = (ride.ftpResults ?? []).flatMap((r: RideFtpResult) => {
    const kind = r.kind ?? 'ftp';
    if (kind === 'cp') return r.cpWatts === undefined ? [] : [`Test series effort ${r.cpWatts} W`];
    return r.estimate === undefined ? [] : [`Estimated threshold power ${r.estimate} W`];
  });
  return lines.at(-1);
}

/** Rows of figures, as even as possible, at most `most` in a row */
function rowsOf(n: number, most: number): number[] {
  const rows = Math.ceil(n / most);
  return Array.from({ length: rows }, (_, i) => Math.floor(n / rows) + (i < n % rows ? 1 : 0));
}

/** 0.52 em a character is a safe upper bound for the narrow font of the card */
const fit = (text: string, px: number, width: number) => {
  const max = Math.floor(width / (px * 0.52));
  return text.length <= max ? text : `${text.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
};

/** Where a graph is drawn */
export interface Box {
  gx: number;
  gy: number;
  gw: number;
  gh: number;
}

interface Layout extends Box {
  parts: string[];
  /** Baseline of the date, which the note shares */
  dateY: number;
}

const text = (
  x: number,
  y: number,
  px: number,
  fill: string,
  body: string,
  anchor: 'start' | 'middle' | 'end' = 'start',
  weight = 500,
) =>
  `<text x="${n1(x)}" y="${n1(y)}" font-size="${px}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${esc(body)}</text>`;

function frame(ride: Ride, name: string, figs: Figure[], most = MAX_PER_ROW): Layout {
  const parts: string[] = [];
  const innerW = CARD_W - 2 * MARGIN_X;
  parts.push(text(MARGIN_X, MARGIN_Y + 52, 60, FG, fit(name, 60, innerW), 'start', 700));
  const date = new Date(ride.startedAt).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const dateY = MARGIN_Y + 100;
  parts.push(text(MARGIN_X, dateY, NOTE_PX, DIM, date));

  // Figures sit at the bottom of the safe area, rows centred, figures sharing a row evenly
  const rows = rowsOf(figs.length, most);
  const lastLabelY = CARD_H - MARGIN_Y;
  const firstRowTop = lastLabelY - ((rows.length - 1) * ROW_PITCH + ROW_H);
  let k = 0;
  rows.forEach((count, r) => {
    const top = firstRowTop + r * ROW_PITCH;
    for (let i = 0; i < count; i++) {
      const f = figs[k++] as Figure;
      const cx = MARGIN_X + ((i + 0.5) * innerW) / count;
      // five in a row are a little smaller, so that a time of over an hour keeps its distance
      const px = count > MAX_PER_ROW ? FIGURE_PX - 2 : FIGURE_PX;
      parts.push(text(cx, top + 60, px, FG, f.value, 'middle', 700));
      parts.push(text(cx, top + ROW_H, LABEL_PX, DIM, f.label, 'middle'));
    }
  });

  const gy = dateY + 24;
  return { parts, gx: MARGIN_X, gy, gw: innerW, gh: firstRowTop - 24 - gy, dateY };
}

export type RoutePoint = Sample & { altitude: number };

export const routePoints = (ride: Ride): RoutePoint[] =>
  ride.samples.filter((s): s is RoutePoint => s.altitude !== undefined);

/**
 * The elevation profile over distance, filled by gradient band. Needs two points. With `clear`, the
 * profile stays below `y` from `x` on, where something stands on the graph.
 */
export function routeBands(
  pts: readonly RoutePoint[],
  box: Box,
  clear?: { x: number; y: number },
): string[] {
  const lo = Math.min(...pts.map((p) => p.altitude));
  const hi = Math.max(...pts.map((p) => p.altitude));
  const span = Math.max(hi - lo, 20); // a flat route stays flat
  const d0 = (pts[0] as Sample).distance;
  const dSpan = Math.max((pts.at(-1) as Sample).distance - d0, 1);
  const x = (i: number) => box.gx + (((pts[i] as Sample).distance - d0) / dSpan) * box.gw;
  const base = box.gy + box.gh;
  const rise = (i: number) => ((pts[i] as RoutePoint).altitude - lo) / span;
  let scale = box.gh - 24;
  if (clear) {
    pts.forEach((_, i) => {
      if (x(i) >= clear.x && rise(i) > 0) scale = Math.min(scale, (base - 8 - clear.y) / rise(i));
    });
  }
  const y = (i: number) => base - 8 - rise(i) * scale;
  const steps = pts.length - 1;
  const size = Math.max(1, Math.ceil(steps / MAX_SEGMENTS));
  const parts: string[] = [];
  for (let a = 0; a < steps; a += size) {
    const b = Math.min(steps, a + size);
    let g = 0;
    for (let i = a + 1; i <= b; i++) g += (pts[i] as Sample).gradient * 100;
    const fill = bandColor(g / (b - a));
    let d = `M${n1(x(a))},${n1(base)}`;
    for (let i = a; i <= b; i++) d += `L${n1(x(i))},${n1(y(i))}`;
    d += `L${n1(x(b))},${n1(base)}Z`;
    parts.push(`<path d="${d}" fill="${fill}" stroke="${fill}" stroke-width="1"/>`);
  }
  return parts;
}

/** A milestone as in the app: a domed orange head over the figure */
function stone(x: number, y: number, f: Figure): string {
  const { head, unit } = STONE_LABELS[f.label]!;
  const mid = x + STONE_W / 2;
  const r = STONE_W / 2;
  const dome = `M${n1(x)},${n1(y + 46)}A${r},46 0 0 1 ${n1(x + STONE_W)},${n1(y + 46)}`;
  // three digits and a decimal are too wide
  const value = f.value.length > 4 ? String(Math.round(Number(f.value))) : f.value;
  return [
    `<path d="${dome}V${n1(y + STONE_H - 8)}q0,8 -8,8H${n1(x + 8)}q-8,0 -8,-8Z" fill="${FG}"/>`,
    `<path d="${dome}V${n1(y + STONE_HEAD_H)}H${n1(x)}Z" fill="${ORANGE}"/>`,
    `<path d="M${n1(x)},${n1(y + STONE_HEAD_H)}h${STONE_W}" stroke="${BG}" stroke-width="4"/>`,
    text(mid, y + 48, 30, BG, head, 'middle', 700),
    text(mid, y + STONE_HEAD_H + 62, 64, BG, value, 'middle', 700),
    text(mid, y + STONE_HEAD_H + 92, 30, BG, unit, 'middle', 600),
  ].join('');
}

function routeProfile(ride: Ride, L: Layout, stones: Figure[]): void {
  const pts = routePoints(ride);
  // the axis takes the foot of the graph's space
  const box = { ...L, gh: L.gh - 40 };
  const width = stones.length * STONE_W + (stones.length - 1) * STONE_GAP;
  const left = L.gx + L.gw - width;
  L.parts.push(
    ...routeBands(
      pts,
      box,
      stones.length ? { x: left - STONE_GAP, y: STONE_TOP + STONE_H + STONE_GAP } : undefined,
    ),
    ...stones.map((f, i) => stone(left + i * (STONE_W + STONE_GAP), STONE_TOP, f)),
  );
  const lo = Math.min(...pts.map((p) => p.altitude));
  const hi = Math.max(...pts.map((p) => p.altitude));
  const d0 = (pts[0] as Sample).distance;
  const dSpan = Math.max((pts.at(-1) as Sample).distance - d0, 1);
  const axisY = box.gy + box.gh + 36;
  const km = (m: number) => `${(m / 1000).toFixed(1)} km`;
  L.parts.push(text(L.gx, axisY, 30, DIM, km(d0), 'start'));
  L.parts.push(
    text(L.gx + L.gw / 2, axisY, 30, DIM, `${Math.round(lo)} – ${Math.round(hi)} m`, 'middle'),
  );
  L.parts.push(text(L.gx + L.gw, axisY, 30, DIM, km(d0 + dSpan), 'end'));
}

/** Steps the ride never got to: it stopped before they began (FR-18.4) */
export function unreachedSteps(
  ride: Ride,
  steps: readonly Step[],
  timerSeconds: number,
): Set<number> {
  const reached = new Set(
    lapsFor(steps, timerSeconds, ride.workout?.skips ?? [])
      .map((l) => l.step)
      .filter((i) => i >= 0),
  );
  return new Set(steps.filter((s) => !reached.has(s.index)).map((s) => s.index));
}

/** The top of the workout graph, watts */
export const workoutTop = (steps: readonly Step[]): number =>
  Math.max(100, ...steps.map((s) => peakWatts(s) ?? 0)) * 1.1;

/** The planned steps as bars, the ones never reached dimmed; `top` is the watts at full height */
export function workoutBars(
  steps: readonly Step[],
  unreached: ReadonlySet<number>,
  top: number,
  box: Box,
): string[] {
  const total = totalSeconds(steps) || 1;
  const base = box.gy + box.gh;
  const x = (s: number) => box.gx + (s / total) * box.gw;
  const y = (w: number) => base - (w / top) * box.gh;
  return steps.map((s) => {
    const fill =
      s.kind === 'max' ? ERR : s.watts === undefined ? DIM : s.control === 'sim' ? SIM : ERG;
    const opacity = unreached.has(s.index)
      ? 0.25
      : s.kind !== 'max' && s.watts === undefined
        ? 0.6
        : 1;
    const x0 = x(s.start);
    const x1 = x0 + Math.max(1, x(s.seconds) - x(0) - 2);
    let shape: string;
    if (s.watts !== undefined && s.rampTo !== undefined) {
      shape = `<polygon points="${n1(x0)},${n1(base)} ${n1(x0)},${n1(y(s.watts))} ${n1(x1)},${n1(y(s.rampTo))} ${n1(x1)},${n1(base)}"`;
    } else {
      // a max effort has no target but is the hardest part: full height, in red
      const h =
        s.kind === 'max'
          ? box.gh
          : s.watts === undefined
            ? box.gh * 0.18
            : (s.watts / top) * box.gh;
      shape = `<rect x="${n1(x0)}" y="${n1(base - h)}" width="${n1(x1 - x0)}" height="${n1(h)}"`;
    }
    return `${shape} fill="${fill}" opacity="${opacity}" data-step="${s.index}"/>`;
  });
}

function workoutGraph(ride: Ride, L: Layout, timerSeconds: number): void {
  const steps = expandWorkout((ride.workout as NonNullable<Ride['workout']>).resolved);
  const unreached = unreachedSteps(ride, steps, timerSeconds);
  L.parts.push(...workoutBars(steps, unreached, workoutTop(steps), L));
}

/**
 * The card of a ride as an SVG string of 1080 × 698, or undefined when the ride gets none.
 * Drawn from the recorded ride alone, so it needs no network (FR-18.2).
 */
export function buildRideCard(ride: Ride, opts: CardOptions = {}): string | undefined {
  const kind = cardKind(ride);
  if (!kind) return undefined;
  const all = cardFigures(ride, kind, opts);
  const stones = kind === 'route' ? all.filter((f) => f.label in STONE_LABELS) : [];
  const figs = all.filter((f) => !stones.includes(f));
  const name = ride.route?.file.name ?? ride.workout?.resolved.name ?? 'Ride';
  const L = frame(ride, name, figs, kind === 'route' ? MAX_PER_ROW + 1 : MAX_PER_ROW);

  let note: string | undefined;
  if (kind === 'route') {
    routeProfile(ride, L, stones);
    const difficulty = ride.route?.difficulty;
    if (difficulty !== undefined && difficulty < 100)
      note = `Difficulty ${Math.round(difficulty)} %`;
  } else {
    workoutGraph(ride, L, ride.samples.length);
    note = testResultLine(ride);
  }
  if (note && kind === 'workout') {
    L.parts.push(text(L.gx + L.gw, L.dateY, NOTE_PX, ACCENT, note, 'end', 600));
  } else if (note) {
    // the milestones have the right side: the note goes to the middle of the date's line
    L.parts.push(text(L.gx + L.gw / 2, L.dateY, NOTE_PX, DIM, note, 'middle', 600));
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}" font-family="${FONT}">` +
    `<rect width="${CARD_W}" height="${CARD_H}" fill="${BG}"/>` +
    L.parts.join('') +
    '</svg>'
  );
}
