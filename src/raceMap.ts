/** The map of the race courses (FR-29.2): the view that holds them all, and their labels. Pure. */
import { TILE_SIZE } from './mapTiles';
import { wrap, wrapDelta, type Place, type Point } from './overviewMap';

export interface MapView {
  /** World position in the middle of the map */
  cx: number;
  cy: number;
  /** CSS pixels per world width */
  scale: number;
}

/** No closer than the tiles of zoom 12, the local step of the route overview */
export const MAX_SCALE = TILE_SIZE * 2 ** 12;
export const MIN_SCALE = TILE_SIZE;
/** Room kept around the outermost markers, for their labels */
const PAD_X = 150;
const PAD_Y = 70;

/** The view that holds all places as large as they fit, at any scale, not only at a tile zoom */
export function fitPlaces(places: readonly Point[], w: number, h: number): MapView {
  // the shortest stretch of longitude holding all places leaves out the widest gap between them
  const xs = places.map((p) => p.x).sort((a, b) => a - b);
  let from = xs[0] ?? 0.5;
  let gap = 1 - ((xs.at(-1) ?? from) - from);
  for (let i = 1; i < xs.length; i++) {
    const g = (xs[i] as number) - (xs[i - 1] as number);
    if (g > gap) {
      gap = g;
      from = xs[i] as number;
    }
  }
  const width = 1 - gap;
  const ys = places.map((p) => p.y);
  const top = places.length ? Math.min(...ys) : 0.5;
  const height = places.length ? Math.max(...ys) - top : 0;
  const scale = Math.max(
    MIN_SCALE,
    Math.min(
      MAX_SCALE,
      Math.max(1, w - 2 * PAD_X) / Math.max(width, 1e-9),
      Math.max(1, h - 2 * PAD_Y) / Math.max(height, 1e-9),
    ),
  );
  return clampView({ cx: from + width / 2, cy: top + height / 2, scale }, h);
}

/** Kept on the map: wrapped east to west, and not beyond the north and south edges */
export function clampView(v: MapView, h: number): MapView {
  const scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, v.scale));
  const half = h / 2 / scale;
  const cy = half >= 0.5 ? 0.5 : Math.min(1 - half, Math.max(half, v.cy));
  return { cx: wrap(v.cx), cy, scale };
}

/** To another scale, keeping the point at `px`, `py` of the map where it is */
export function zoomView(
  v: MapView,
  factor: number,
  px: number,
  py: number,
  w: number,
  h: number,
): MapView {
  const scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, v.scale * factor));
  const d = 1 / v.scale - 1 / scale;
  return clampView({ cx: v.cx + (px - w / 2) * d, cy: v.cy + (py - h / 2) * d, scale }, h);
}

export const onScreen = (p: Point, v: MapView, w: number, h: number): Point => ({
  x: w / 2 + wrapDelta(p.x, v.cx) * v.scale,
  y: h / 2 + (p.y - v.cy) * v.scale,
});

/** Places closer than this on the screen share one label */
const SAME_PX = 44;
export const LABEL_W = 250;
export const ROW_H = 34;
const GAP = 4;
/** How far a flag reaches from its place, CSS pixels */
export const FLAG = { left: 18, right: 18, above: 30, below: 2 };
/** Places closer than this share one flag */
const ONE_FLAG_PX = 14;

export interface Box extends Point {
  w: number;
  h: number;
}

export interface Label {
  ids: string[];
  /** The markers of its places, screen pixels */
  dots: Point[];
  box: Box;
}

const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

interface Cluster {
  ids: string[];
  dots: Point[];
}

/** The box of one label: beside its markers, where it covers the least, and on the map */
function placeBox(g: Cluster, others: readonly Box[], w: number, h: number) {
  const bw = LABEL_W;
  const bh = g.ids.length * ROW_H + 8;
  const xs = g.dots.map((d) => d.x);
  const ys = g.dots.map((d) => d.y);
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
  const mx = (left + right) / 2;
  const my = (top + bottom) / 2;
  const east = right + FLAG.right + GAP;
  const west = left - FLAG.left - GAP - bw;
  const south = bottom + FLAG.below + GAP;
  const north = top - FLAG.above - GAP - bh;
  // a flag stands above its place, so a box beside it is centred on the flag
  const level = my - FLAG.above / 2 - bh / 2;
  const candidates = [
    [east, level],
    [west, level],
    [mx - bw / 2, south],
    [mx - bw / 2, north],
    [east, south],
    [west, south],
    [east, north],
    [west, north],
  ].map(([x, y]) => ({
    x: Math.max(4, Math.min(x!, w - bw - 4)),
    y: Math.max(4, Math.min(y!, h - bh - 4)),
    w: bw,
    h: bh,
  }));
  const cost = (b: Box) => others.reduce((sum, o) => sum + overlap(b, o), 0);
  const box = candidates.reduce((best, b) => (cost(b) < cost(best) ? b : best));
  return { box, cost: cost(box) };
}

const markerOf = (d: Point): Box => ({
  x: d.x - FLAG.left,
  y: d.y - FLAG.above,
  w: FLAG.left + FLAG.right,
  h: FLAG.above + FLAG.below,
});

export interface Flag extends Point {
  /** How many courses it stands for */
  courses: number;
}

/** One flag for each place: courses at the same spot on the screen share it */
export function flagsOf(dots: readonly Point[]): Flag[] {
  const flags: Flag[] = [];
  for (const d of dots) {
    const same = flags.find((f) => Math.hypot(f.x - d.x, f.y - d.y) < ONE_FLAG_PX);
    if (same) same.courses++;
    else flags.push({ x: d.x, y: d.y, courses: 1 });
  }
  return flags;
}

/**
 * One label for each group of nearby places on the map, naming all of them. Groups whose label
 * would cover another label or a marker are joined, until every label stands free.
 */
export function labelsOf(places: readonly Place[], v: MapView, w: number, h: number): Label[] {
  const groups: Cluster[] = [];
  for (const p of places) {
    const at = onScreen(p, v, w, h);
    if (at.x < 0 || at.x > w || at.y < 0 || at.y > h) continue;
    const near = groups.find((g) =>
      g.dots.some((d) => Math.hypot(d.x - at.x, d.y - at.y) < SAME_PX),
    );
    if (near) {
      near.ids.push(p.id);
      near.dots.push(at);
    } else groups.push({ ids: [p.id], dots: [at] });
  }
  for (;;) {
    const labels: (Label & { from: Cluster })[] = [];
    let blocked: Cluster | undefined;
    // the largest first: they have the fewest free sides
    for (const g of [...groups].sort((a, b) => b.ids.length - a.ids.length)) {
      const taken = [...labels.map((l) => l.box), ...groups.flatMap((o) => o.dots.map(markerOf))];
      const { box, cost } = placeBox(g, taken, w, h);
      if (cost > 0 && groups.length > 1) {
        blocked = g;
        break;
      }
      labels.push({ ids: g.ids, dots: g.dots, box, from: g });
    }
    if (!blocked) {
      // the courses of a label in the order of the list
      const order = places.map((p) => p.id);
      return labels.map(({ ids, dots, box }) => ({
        ids: [...ids].sort((a, b) => order.indexOf(a) - order.indexOf(b)),
        dots,
        box,
      }));
    }
    // joined with the group nearest to it
    const distance = (o: Cluster) =>
      Math.min(
        ...o.dots.flatMap((a) => blocked!.dots.map((b) => Math.hypot(a.x - b.x, a.y - b.y))),
      );
    const other = groups
      .filter((o) => o !== blocked)
      .reduce((best, o) => (distance(o) < distance(best) ? o : best));
    other.ids.push(...blocked.ids);
    other.dots.push(...blocked.dots);
    groups.splice(groups.indexOf(blocked), 1);
  }
}
