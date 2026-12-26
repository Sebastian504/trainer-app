/** The route overview map (FR-23): zoom steps, the camera, and the markers. Pure. */
import { project, TILE_SIZE, type View } from './mapTiles';

export const STEPS = [
  { name: 'World', zoom: 2 },
  { name: 'Continent', zoom: 4 },
  { name: 'Country', zoom: 6 },
  { name: 'Region', zoom: 9 },
  { name: 'Local', zoom: 12 },
] as const;
export type Step = 0 | 1 | 2 | 3 | 4;
export const CONTINENT: Step = 1;
export const COUNTRY: Step = 2;
export const REGION: Step = 3;
/** The most detailed step: a selected route is shown here */
export const LOCAL: Step = 4;

/** CSS pixels per world width at a step */
export const scaleOf = (step: Step): number => TILE_SIZE * 2 ** STEPS[step].zoom;

/** Markers closer than this are merged (FR-23.6), CSS pixels */
export const MERGE_PX = 44;
/** Room kept around the outermost markers when the map moves to show them */
const FIT_PAD = 32;

/** The step and the world position in the middle of the map */
export interface Camera {
  step: Step;
  cx: number;
  cy: number;
  /** While a route is selected: where the map goes back to (FR-23.16) */
  back?: Camera | undefined;
}

export interface Point {
  x: number;
  y: number;
}

export interface Place extends Point {
  id: string;
}

export const placeOf = (id: string, [lat, lon]: readonly [number, number]): Place => ({
  id,
  ...project(lat, lon),
});

/** A world x from 0 to 1: the map repeats from east to west */
export const wrap = (x: number): number => ((x % 1) + 1) % 1;

/** The shortest way east (positive) or west from `from` to `to`, in world widths */
export const wrapDelta = (to: number, from: number): number => wrap(to - from + 0.5) - 0.5;

/** The camera kept on the map: wrapped east to west, and not beyond the north and south edges */
export function clampCamera(c: Camera, h: number): Camera {
  const half = h / 2 / scaleOf(c.step);
  const cy = half >= 0.5 ? 0.5 : Math.min(1 - half, Math.max(half, c.cy));
  return { ...c, cx: wrap(c.cx), cy };
}

export const viewOf = (c: Camera, w: number, h: number): View => ({
  cx: c.cx,
  cy: c.cy,
  scale: scaleOf(c.step),
  w,
  h,
});

/** Move the map by a drag of `dx`, `dy` pixels */
export function panBy(c: Camera, dx: number, dy: number, h: number): Camera {
  const s = scaleOf(c.step);
  return clampCamera({ ...c, cx: c.cx - dx / s, cy: c.cy - dy / s }, h);
}

/** To another step, keeping the point at `px`, `py` of the map where it is (FR-23.4) */
export function zoomAround(
  c: Camera,
  step: number,
  px: number,
  py: number,
  w: number,
  h: number,
): Camera {
  const to = Math.min(STEPS.length - 1, Math.max(0, step)) as Step;
  if (to === c.step) return c;
  const d = 1 / scaleOf(c.step) - 1 / scaleOf(to);
  return clampCamera({ step: to, cx: c.cx + (px - w / 2) * d, cy: c.cy + (py - h / 2) * d }, h);
}

export interface Group extends Point {
  /** The ids, joined: the same routes give the same key */
  key: string;
  ids: string[];
}

/**
 * The markers of a step: the closest two are merged, at their weighted middle, until none are
 * closer than MERGE_PX. It depends on the step only, so groups do not change while panning.
 */
export function groupPlaces(places: readonly Place[], step: Step): Group[] {
  const min = MERGE_PX / scaleOf(step);
  const groups = [...places]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((p) => ({ x: p.x, y: p.y, ids: [p.id] }));
  const distance = (a: Point, b: Point) => Math.hypot(wrapDelta(a.x, b.x), a.y - b.y);
  // each group remembers its nearest neighbour, so that a merge does not search all pairs again
  type G = (typeof groups)[number];
  const near = new Map<G, { to: G; d: number }>();
  const find = (g: G) => {
    let best: { to: G; d: number } | undefined;
    for (const o of groups) {
      if (o === g) continue;
      const d = distance(g, o);
      if (!best || d < best.d) best = { to: o, d };
    }
    if (best) near.set(g, best);
    else near.delete(g);
  };
  groups.forEach(find);
  for (;;) {
    let a: G | undefined;
    for (const g of groups) {
      const n = near.get(g);
      if (n && n.d < min && (!a || n.d < near.get(a)!.d)) a = g;
    }
    if (!a) break;
    const b = near.get(a)!.to;
    const n = a.ids.length + b.ids.length;
    const merged: G = {
      x: wrap(a.x + (wrapDelta(b.x, a.x) * b.ids.length) / n),
      y: a.y + ((b.y - a.y) * b.ids.length) / n,
      ids: [...a.ids, ...b.ids],
    };
    groups.splice(groups.indexOf(a), 1);
    groups.splice(groups.indexOf(b), 1);
    groups.push(merged);
    near.delete(a);
    near.delete(b);
    for (const g of groups) {
      const best = near.get(g);
      if (g === merged || !best || best.to === a || best.to === b) find(g);
      else if (distance(g, merged) < best.d) near.set(g, { to: merged, d: distance(g, merged) });
    }
  }
  return groups.map((g) => ({ ...g, key: g.ids.join(' ') }));
}

/** Where a world position is on the map, in pixels; of the repeated copies the one nearest the middle */
export function screenOf(p: Point, c: Camera, w: number, h: number): Point {
  const s = scaleOf(c.step);
  return { x: w / 2 + wrapDelta(p.x, c.cx) * s, y: h / 2 + (p.y - c.cy) * s };
}

/** Whether any of the places has its marker on the map */
export function anyInView(places: readonly Point[], c: Camera, w: number, h: number): boolean {
  const s = scaleOf(c.step);
  return places.some((p) => {
    const at = screenOf(p, c, w, h);
    // on a map wider than the world, a copy is always on it
    const across = w >= s || (at.x >= 0 && at.x <= w);
    return across && at.y >= 0 && at.y <= h;
  });
}

/**
 * The closest step at which all places fit on the map, centred on them; the world step when none
 * holds them (FR-23.9).
 */
export function fitCamera(places: readonly Point[], w: number, h: number): Camera {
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
  let step = LOCAL;
  while (step > 0) {
    const s = scaleOf(step);
    if (width * s <= w - 2 * FIT_PAD && height * s <= h - 2 * FIT_PAD) break;
    step = (step - 1) as Step;
  }
  return clampCamera({ step, cx: from + width / 2, cy: top + height / 2 }, h);
}

export interface RouteShape {
  /** World positions along the route, from the start, without a jump at the date line */
  points: Point[];
  min: Point;
  max: Point;
  /** Whether the route runs mostly east of its start, so that its card goes to the west */
  east: boolean;
}

/** The line of a route on the world map, with at most about `n` points */
export function routeShape(lat: readonly number[], lon: readonly number[], n = 1000): RouteShape {
  const every = Math.max(1, Math.ceil(lat.length / n));
  const points: Point[] = [];
  const start = project(lat[0] as number, lon[0] as number);
  const min = { ...start };
  const max = { ...start };
  let x = start.x;
  let sum = 0;
  for (let i = 0; i < lat.length; i++) {
    const p = project(lat[i] as number, lon[i] as number);
    x += wrapDelta(p.x, x);
    sum += x - start.x;
    min.x = Math.min(min.x, x);
    min.y = Math.min(min.y, p.y);
    max.x = Math.max(max.x, x);
    max.y = Math.max(max.y, p.y);
    if (i % every === 0 || i === lat.length - 1) points.push({ x, y: p.y });
  }
  return { points, min, max, east: sum > 0 };
}

/** The card of a selected route and the room around it, CSS pixels */
const CARD_ROOM = 296;

/**
 * The view of a selected route (FR-23.16): the local step, the route centred in the room its card
 * leaves. A route too long for it still has its start on the map.
 */
export function selectCamera(shape: RouteShape, w: number, h: number): Camera {
  const s = scaleOf(LOCAL);
  const start = shape.points[0] as Point;
  const shift = (shape.east ? CARD_ROOM : -CARD_ROOM) / 2;
  /** The wanted centre, moved as far as needed to keep the start MERGE_PX / 2 inside */
  const keep = (centre: number, at: number, size: number) => {
    const reach = Math.max(0, size / 2 - MERGE_PX) / s;
    return Math.min(at + reach, Math.max(at - reach, centre));
  };
  const cx = keep((shape.min.x + shape.max.x) / 2 - shift / s, start.x, w);
  const cy = keep((shape.min.y + shape.max.y) / 2, start.y, h);
  return clampCamera({ step: LOCAL, cx, cy }, h);
}

/**
 * Where the map opens the first time (FR-23.5): the country around the route ridden last, else the
 * continent around the largest group of routes.
 */
export function openingCamera(
  places: readonly Place[],
  lastRidden: Record<string, number>,
): Camera {
  let last: Place | undefined;
  for (const p of places) {
    const at = lastRidden[p.id];
    if (at !== undefined && (!last || at > (lastRidden[last.id] as number))) last = p;
  }
  if (last) return { step: COUNTRY, cx: last.x, cy: last.y };
  let largest: Group | undefined;
  for (const g of groupPlaces(places, CONTINENT)) {
    if (!largest || g.ids.length > largest.ids.length) largest = g;
  }
  return largest
    ? { step: CONTINENT, cx: largest.x, cy: largest.y }
    : { step: 0, cx: 0.5, cy: 0.5 };
}

const KEY_CAMERA = 'trainer-app.overview-camera';
const KEY_VIEW = 'trainer-app.route-view';
const KEY_RACE_VIEW = 'trainer-app.race-view';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function loadCamera(storage: Store = localStorage): Camera | undefined {
  try {
    const v = JSON.parse(storage.getItem(KEY_CAMERA) ?? 'null') as Partial<Camera> | null;
    const ok =
      v &&
      STEPS[v.step as Step] &&
      Number.isFinite(v.cx) &&
      Number.isFinite(v.cy) &&
      Number.isInteger(v.step);
    return ok ? (v as Camera) : undefined;
  } catch {
    return undefined;
  }
}

export type PickerView = 'list' | 'map';

export function loadPickerView(storage: Store = localStorage, key = KEY_VIEW): PickerView {
  try {
    return storage.getItem(key) === 'map' ? 'map' : 'list';
  } catch {
    return 'list';
  }
}

const set = (storage: Store, key: string, value: string) => {
  try {
    storage.setItem(key, value);
  } catch {
    // a full or blocked storage only loses the preference
  }
};
export const saveCamera = (c: Camera, storage: Store = localStorage) =>
  set(storage, KEY_CAMERA, JSON.stringify(c.back ?? c));
export const savePickerView = (v: PickerView, storage: Store = localStorage) =>
  set(storage, KEY_VIEW, v);
export const loadRaceView = (storage: Store = localStorage) =>
  loadPickerView(storage, KEY_RACE_VIEW);
export const saveRaceView = (v: PickerView, storage: Store = localStorage) =>
  set(storage, KEY_RACE_VIEW, v);
