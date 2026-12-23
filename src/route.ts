import type { Result } from './workout.ts';

/**
 * Routes (FR-11.1): GPX or route file in, a smooth gradient profile by distance out.
 * Pure: the only environment it needs is an XML parser, which the caller can inject.
 */

export const EARTH_RADIUS_M = 6_371_008.8;
export const STEP_M = 25;
export const MIN_LENGTH_M = 500;
export const MAX_LENGTH_M = 300_000;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const GRADIENT_LIMIT_PCT = { min: -20, max: 30 };
export const FORMAT = 'trainer-app-route';
export const VERSION = 1;
/** Namespace of the app's own GPX extension (FR-24.1) */
export const GPX_NAMESPACE = 'urn:trainer-app:gpx:1';
export const MAX_WIND_MPS = 25;
/** The road's bearing is taken over this distance, so that coordinate noise does not turn it */
export const HEADING_SPAN_M = 100;

/** The one wind of a route, the same on every ride of it (FR-24) */
export interface Wind {
  /** Where it comes from, degrees clockwise from north, 0 to less than 360 */
  from: number;
  /** m/s */
  speed: number;
}

export const DIFFICULTY_MIN = 10;
export const DIFFICULTY_MAX = 100;
export const DIFFICULTY_STEP = 5;

/** The processed route as stored and exported */
export interface RouteFile {
  format: typeof FORMAT;
  version: typeof VERSION;
  name: string;
  step: number;
  elevation: number[];
  lat: number[];
  lon: number[];
  /** Absent for a calm route */
  wind?: Wind;
}

export interface Route {
  name: string;
  step: number;
  elevation: number[];
  lat: number[];
  lon: number[];
  /** Percent, one per step between neighbouring points, 0.1 resolution */
  gradient: number[];
  length: number;
  ascent: number;
  descent: number;
  wind?: Wind;
}

export interface Imported {
  route: Route;
  /** Steps whose gradient was beyond the limits and was cut (FR: import reports it) */
  limited: number;
}

interface Point {
  lat: number;
  lon: number;
  ele: number;
}

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });
const round = (v: number, digits: number) => {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
};

export function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)));
}

// ---- wind ----

/** Check a wind from a file; speed 0 is calm and gives none */
function checkWind(from: unknown, speed: unknown): Result<Wind | undefined> {
  if (typeof from !== 'number' || !(from >= 0 && from < 360)) {
    return fail('wind: "from" must be a direction from 0 to less than 360 degrees');
  }
  if (typeof speed !== 'number' || !(speed >= 0 && speed <= MAX_WIND_MPS)) {
    return fail(`wind: "speed" must be from 0 to ${MAX_WIND_MPS} metres per second`);
  }
  const s = round(speed, 1);
  return { ok: true, value: s > 0 ? { from, speed: s } : undefined };
}

/** The wind extension of the track or route element the name comes from */
function gpxWind(owner: Element | undefined): Result<Wind | undefined> {
  const el = Array.from(owner?.children ?? [])
    .filter((c) => c.localName === 'extensions')
    .flatMap((c) => Array.from(c.children))
    .find((c) => c.localName === 'wind' && c.namespaceURI === GPX_NAMESPACE);
  if (!el) return { ok: true, value: undefined };
  const number = (name: string) => {
    const text = el.getAttribute(name)?.trim();
    return text ? Number(text) : undefined;
  };
  return checkWind(number('from'), number('speed'));
}

// ---- GPX ----

export interface XmlParser {
  parseFromString(text: string, type: DOMParserSupportedType): Document;
}

function childText(el: Element, tag: string): string | undefined {
  for (const c of Array.from(el.children)) {
    if (c.localName === tag) return c.textContent ?? '';
  }
  return undefined;
}

/** Parse a GPX document into a route (FR-11.1). `fileName` is the fallback route name. */
export function parseGpx(
  text: string,
  fileName = 'Route',
  parser: XmlParser = new DOMParser(),
): Result<Imported> {
  if (text.length > MAX_FILE_BYTES) return fail('File is larger than 10 MB');
  let doc: Document;
  try {
    doc = parser.parseFromString(text, 'application/xml');
  } catch {
    return fail('not valid XML');
  }
  if (doc.getElementsByTagName('parsererror').length > 0 || !doc.documentElement) {
    return fail('not valid XML');
  }
  const all = (tag: string) => Array.from(doc.getElementsByTagName(tag));

  // Tracks win over routes; waypoints are ignored
  const trkpts = all('trk').flatMap((trk) =>
    Array.from(trk.getElementsByTagName('trkseg')).flatMap((seg) =>
      Array.from(seg.getElementsByTagName('trkpt')),
    ),
  );
  const useTrack = trkpts.length > 0;
  const points = useTrack ? trkpts : all('rtept');
  const kind = useTrack ? 'trkpt' : 'rtept';
  if (points.length === 0) return fail('no track or route points found');

  const parsed: Point[] = [];
  for (const [i, el] of points.entries()) {
    const label = `${kind} ${i + 1}`;
    const lat = Number(el.getAttribute('lat'));
    const lon = Number(el.getAttribute('lon'));
    if (!el.hasAttribute('lat') || !Number.isFinite(lat) || lat < -90 || lat > 90) {
      return fail(`${label}: latitude missing or out of range`);
    }
    if (!el.hasAttribute('lon') || !Number.isFinite(lon) || lon < -180 || lon > 180) {
      return fail(`${label}: longitude missing or out of range`);
    }
    const eleText = childText(el, 'ele')?.trim();
    if (!eleText) return fail(`${label}: no elevation`);
    const ele = Number(eleText);
    if (!Number.isFinite(ele)) return fail(`${label}: elevation is not a number`);
    parsed.push({ lat, lon, ele });
  }

  const owner = useTrack ? all('trk')[0] : all('rte')[0];
  const name = (owner && childText(owner, 'name')?.trim()) || fileName;
  const wind = gpxWind(owner);
  if (!wind.ok) return wind;
  return processPoints(parsed, name, wind.value);
}

// ---- processing ----

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
}

/** Window of `half` points either side, shrunk at the ends */
function windowed(v: number[], half: number, f: (w: number[]) => number): number[] {
  return v.map((_, i) => f(v.slice(Math.max(0, i - half), Math.min(v.length, i + half + 1))));
}

function processPoints(raw: Point[], name: string, wind?: Wind): Result<Imported> {
  if (raw.length < 2) return fail('A route needs at least 2 points');

  // Distance along the route; points closer than 1 m to the previous kept one are dropped
  const pts: Point[] = [raw[0] as Point];
  const dist: number[] = [0];
  for (const p of raw.slice(1)) {
    const last = pts[pts.length - 1] as Point;
    const d = haversine(last.lat, last.lon, p.lat, p.lon);
    if (d < 1) continue;
    pts.push(p);
    dist.push((dist[dist.length - 1] as number) + d);
  }
  const length = dist[dist.length - 1] as number;
  if (pts.length < 2 || length < MIN_LENGTH_M) {
    return fail(`Route is too short: ${Math.round(length)} m (at least ${MIN_LENGTH_M} m)`);
  }
  if (length > MAX_LENGTH_M) {
    return fail(`Route is too long: ${(length / 1000).toFixed(0)} km (at most 300 km)`);
  }

  // Resample every 25 m. The last point is the end of the route.
  const n = Math.max(1, Math.round(length / STEP_M));
  const lat: number[] = [];
  const lon: number[] = [];
  const ele: number[] = [];
  let j = 0;
  for (let k = 0; k <= n; k++) {
    const d = Math.min(k * STEP_M, length);
    while (j < pts.length - 2 && (dist[j + 1] as number) < d) j++;
    const a = pts[j] as Point;
    const b = pts[j + 1] as Point;
    const span = (dist[j + 1] as number) - (dist[j] as number);
    const f = span > 0 ? Math.min(1, Math.max(0, (d - (dist[j] as number)) / span)) : 0;
    lat.push(a.lat + (b.lat - a.lat) * f);
    lon.push(a.lon + (b.lon - a.lon) * f);
    ele.push(a.ele + (b.ele - a.ele) * f);
  }

  // Spikes out (median of 5), then a 100 m moving average; the ends keep their elevation
  const smooth = windowed(
    windowed(ele, 2, median),
    2,
    (w) => w.reduce((a, b) => a + b, 0) / w.length,
  );
  smooth[0] = ele[0] as number;
  smooth[n] = ele[n] as number;

  return {
    ok: true,
    value: derive({
      name,
      step: STEP_M,
      elevation: smooth.map((v) => round(v, 1)),
      lat: lat.map((v) => round(v, 5)),
      lon: lon.map((v) => round(v, 5)),
      ...(wind ? { wind } : {}),
    }),
  };
}

/** Gradient, length, ascent and descent from the stored lists (FR-11.1). No smoothing here. */
function derive(f: Pick<Route, 'name' | 'step' | 'elevation' | 'lat' | 'lon' | 'wind'>): Imported {
  const gradient: number[] = [];
  let limited = 0;
  let ascent = 0;
  let descent = 0;
  for (let i = 0; i + 1 < f.elevation.length; i++) {
    const dz = (f.elevation[i + 1] as number) - (f.elevation[i] as number);
    if (dz > 0) ascent += dz;
    else descent -= dz;
    const g = round((dz / f.step) * 100, 1);
    const c = Math.min(GRADIENT_LIMIT_PCT.max, Math.max(GRADIENT_LIMIT_PCT.min, g));
    if (c !== g) limited++;
    gradient.push(c);
  }
  return {
    route: {
      ...f,
      gradient,
      length: gradient.length * f.step,
      ascent: round(ascent, 1),
      descent: round(descent, 1),
    },
    limited,
  };
}

// ---- route file ----

export function toRouteFile(r: Route): RouteFile {
  return {
    format: FORMAT,
    version: VERSION,
    name: r.name,
    step: r.step,
    elevation: r.elevation,
    lat: r.lat,
    lon: r.lon,
    ...(r.wind ? { wind: r.wind } : {}),
  };
}

export function serializeRoute(r: Route): string {
  return JSON.stringify(toRouteFile(r));
}

const isNumbers = (v: unknown): v is number[] =>
  Array.isArray(v) && v.every((x) => typeof x === 'number' && Number.isFinite(x));

/** Validate a parsed route file (also used for the route a ride carries) */
export function routeFromFile(o: unknown): Result<Imported> {
  if (typeof o !== 'object' || o === null) return fail('Not a route file');
  const f = o as Record<string, unknown>;
  if (f.format !== FORMAT) return fail(`Not a route file: format must be "${FORMAT}"`);
  if (f.version !== VERSION) return fail(`Unknown route file version: ${String(f.version)}`);
  if (typeof f.name !== 'string' || !f.name.trim()) return fail('Route file: name is missing');
  if (typeof f.step !== 'number' || !(f.step > 0) || !Number.isFinite(f.step)) {
    return fail('Route file: step must be a positive number');
  }
  if (!isNumbers(f.elevation) || !isNumbers(f.lat) || !isNumbers(f.lon)) {
    return fail('Route file: elevation, lat and lon must be lists of numbers');
  }
  if (f.elevation.length !== f.lat.length || f.lat.length !== f.lon.length) {
    return fail('Route file: elevation, lat and lon differ in length');
  }
  if (f.elevation.length < 2) return fail('A route needs at least 2 points');
  if (f.lat.some((v) => v < -90 || v > 90)) return fail('Route file: latitude out of range');
  if (f.lon.some((v) => v < -180 || v > 180)) return fail('Route file: longitude out of range');
  const length = (f.elevation.length - 1) * f.step;
  if (length < MIN_LENGTH_M) return fail(`Route is too short: ${Math.round(length)} m`);
  if (length > MAX_LENGTH_M) return fail('Route is too long (at most 300 km)');
  let wind: Wind | undefined;
  if (f.wind !== undefined) {
    const w = (typeof f.wind === 'object' && f.wind !== null ? f.wind : {}) as Partial<Wind>;
    const checked = checkWind(w.from, w.speed);
    if (!checked.ok) return fail(`Route file: ${checked.error}`);
    wind = checked.value;
  }
  return {
    ok: true,
    value: derive({
      name: f.name.trim(),
      step: f.step,
      elevation: f.elevation,
      lat: f.lat,
      lon: f.lon,
      ...(wind ? { wind } : {}),
    }),
  };
}

/** A GPX document or a route file, told apart by its first character */
export function parseRouteText(
  text: string,
  fileName = 'Route',
  parser?: XmlParser,
): Result<Imported> {
  if (text.length > MAX_FILE_BYTES) return fail('File is larger than 10 MB');
  if (text.trimStart().startsWith('{')) {
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      return fail('Route file is not valid JSON');
    }
    return routeFromFile(json);
  }
  return parseGpx(text, fileName, parser);
}

// ---- lookups ----

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Position as a fractional point index, clamped to the route */
function index(r: Route, d: number): number {
  return clamp(d / r.step, 0, r.elevation.length - 1);
}

function lerpAt(v: number[], x: number): number {
  const i = Math.min(Math.floor(x), v.length - 2);
  const f = x - i;
  return (v[i] as number) + ((v[i + 1] as number) - (v[i] as number)) * f;
}

export function elevationAt(r: Route, d: number): number {
  return lerpAt(r.elevation, index(r, d));
}

/**
 * Gradient in percent at distance d: linear between the gradients of neighbouring steps,
 * taken at the middle of each step. The end values apply before the start and after the end.
 */
export function gradientAt(r: Route, d: number): number {
  const g = r.gradient;
  const x = d / r.step - 0.5; // step i is centred at i + 0.5
  if (x <= 0) return g[0] as number;
  if (x >= g.length - 1) return g[g.length - 1] as number;
  return lerpAt(g, x);
}

/** Ascent still to come after distance d, metres */
export function ascentRemaining(r: Route, d: number): number {
  const x = index(r, d);
  const i = Math.floor(x);
  if (i >= r.elevation.length - 1) return 0;
  // rest of the current step, then whole steps
  let sum = Math.max(0, (r.elevation[i + 1] as number) - elevationAt(r, d));
  for (let k = i + 1; k + 1 < r.elevation.length; k++) {
    sum += Math.max(0, (r.elevation[k + 1] as number) - (r.elevation[k] as number));
  }
  return sum;
}

export function coordsAt(r: Route, d: number): { lat: number; lon: number } {
  const x = index(r, d);
  return { lat: lerpAt(r.lat, x), lon: lerpAt(r.lon, x) };
}

/** Bearing of the road around distance d, degrees; undefined where it goes nowhere */
function headingAt(r: Route, d: number): number | undefined {
  const lo = clamp(d - HEADING_SPAN_M / 2, 0, Math.max(0, r.length - HEADING_SPAN_M));
  const hi = Math.min(r.length, lo + HEADING_SPAN_M);
  const at = clamp(d, lo, hi);
  // at the tip of an out-and-back the ends meet: then look only behind, or ahead
  for (const [a, b] of [
    [lo, hi],
    [lo, at],
    [at, hi],
  ] as const) {
    const p = coordsAt(r, a);
    const q = coordsAt(r, b);
    if (haversine(p.lat, p.lon, q.lat, q.lon) < HEADING_SPAN_M / 5) continue;
    const rad = Math.PI / 180;
    const east = (q.lon - p.lon) * Math.cos(((p.lat + q.lat) / 2) * rad);
    return (Math.atan2(east, q.lat - p.lat) / rad + 360) % 360;
  }
  return undefined;
}

/** Headwind in m/s at distance d, positive against the rider and negative behind (FR-24.3) */
export function headwindAt(r: Route, d: number): number {
  if (!r.wind) return 0;
  const heading = headingAt(r, d);
  if (heading === undefined) return 0;
  return r.wind.speed * Math.cos(((r.wind.from - heading) * Math.PI) / 180);
}

const COMPASS = 'N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW'.split(' ');

/** "Wind 18 km/h from W" */
export const windLabel = (w: Wind): string =>
  `Wind ${Math.round(w.speed * 3.6)} km/h from ${COMPASS[Math.round(w.from / 22.5) % 16]}`;

/** "Headwind 12 km/h", "Tailwind 8 km/h", or across the road "Side wind" */
export function headwindLabel(mps: number): string {
  const kmh = Math.round(Math.abs(mps) * 3.6);
  if (kmh === 0) return 'Side wind';
  return `${mps > 0 ? 'Headwind' : 'Tailwind'} ${kmh} km/h`;
}

// ---- sections ----

/** A stretch of one gradient colour in the profile, from and to in metres */
export interface Section {
  from: number;
  to: number;
  /** Average gradient, percent */
  gradient: number;
}

/** Shortest section: shorter ones join a neighbour */
export const MIN_SECTION_M = 200;
/** On long routes the shortest section is this share of the route, so that it can be seen */
const MAX_SECTIONS = 150;

const sectionCache = new WeakMap<Route, Section[]>();

/**
 * The route cut where the gradient colour changes (FR-11.8). The profile is drawn from these,
 * and a skip jumps between them (FR-11.13), so it lands where the colour changes.
 */
export function routeSections(r: Route): Section[] {
  const cached = sectionCache.get(r);
  if (cached) return cached;
  const min = Math.max(MIN_SECTION_M, r.length / MAX_SECTIONS);
  const list: Section[] = r.gradient.map((g, i) => ({
    from: i * r.step,
    to: (i + 1) * r.step,
    gradient: g,
  }));
  const length = (s: Section) => s.to - s.from;
  /** Join section i + 1 to section i */
  const join = (i: number) => {
    const a = list[i] as Section;
    const b = list[i + 1] as Section;
    const gradient = (a.gradient * length(a) + b.gradient * length(b)) / (length(a) + length(b));
    list.splice(i, 2, { from: a.from, to: b.to, gradient });
  };
  const joinEqualColours = () => {
    for (let i = list.length - 2; i >= 0; i--) {
      if (bandColor(list[i]!.gradient) === bandColor(list[i + 1]!.gradient)) join(i);
    }
  };
  joinEqualColours();
  // The shortest first, into the neighbour with the closer gradient
  while (list.length > 1) {
    let i = 0;
    for (let k = 1; k < list.length; k++) if (length(list[k]!) < length(list[i]!)) i = k;
    if (length(list[i]!) >= min) break;
    const g = list[i]!.gradient;
    const before = list[i - 1];
    const after = list[i + 1];
    const toBefore =
      !after || (!!before && Math.abs(before.gradient - g) <= Math.abs(after.gradient - g));
    join(toBefore ? i - 1 : i);
    joinEqualColours();
  }
  sectionCache.set(r, list);
  return list;
}

/** Where a skip lands: the next change of colour after d. Undefined in the last section. */
export function nextSectionStart(r: Route, d: number): number | undefined {
  // the half metre keeps a position that rounding left just short of a change from landing on it
  return routeSections(r).find((s) => s.from > d + 0.5)?.from;
}

// ---- difficulty ----

export function clampDifficulty(v: number): number {
  if (!Number.isFinite(v)) return DIFFICULTY_MAX;
  const s = Math.round(v / DIFFICULTY_STEP) * DIFFICULTY_STEP;
  return clamp(s, DIFFICULTY_MIN, DIFFICULTY_MAX);
}

/** Base gradient (a fraction) for the trainer at distance d: profile times difficulty */
export function baseGradient(r: Route, d: number, difficultyPct: number): number {
  return (gradientAt(r, d) * difficultyPct) / 10_000;
}

/** Colour of a gradient band, in percent: blue downhill, then green, amber, orange, red */
export function bandColor(pct: number): string {
  if (pct < 0) return '#60a5fa';
  if (pct < 4) return '#4ade80';
  if (pct < 8) return '#fbbf24';
  if (pct < 12) return '#fb923c';
  return '#f87171';
}
