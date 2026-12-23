import { describe, expect, it } from 'vitest';
import {
  ascentRemaining,
  baseGradient,
  clampDifficulty,
  coordsAt,
  elevationAt,
  gradientAt,
  haversine,
  MIN_SECTION_M,
  nextSectionStart,
  routeSections,
  parseGpx,
  parseRouteText,
  routeFromFile,
  serializeRoute,
  toRouteFile,
  type Route,
} from '../src/route';

const M_PER_DEG = (Math.PI / 180) * 6_371_008.8;

/** GPX of a straight road north, `km` long, climbing with `grade` (a function of distance in m) */
function gpx(opts: {
  km?: number;
  grade?: (d: number) => number;
  tag?: 'trk' | 'rte';
  segments?: number;
  noEle?: number;
  every?: number;
  name?: string;
  spike?: number;
}): string {
  const { km = 5, grade = () => 0.08, tag = 'trk', segments = 1, every = 50 } = opts;
  const pt = tag === 'trk' ? 'trkpt' : 'rtept';
  const n = Math.round((km * 1000) / every);
  const pts: string[] = [];
  let ele = 500;
  for (let i = 0; i <= n; i++) {
    const d = i * every;
    if (i > 0) ele += grade(d) * every;
    const z = opts.spike === i ? ele + 80 : ele;
    const el = opts.noEle === i + 1 ? '' : `<ele>${z.toFixed(1)}</ele>`;
    pts.push(`<${pt} lat="${(47 + d / M_PER_DEG).toFixed(6)}" lon="8"> ${el}</${pt}>`);
  }
  const per = Math.ceil(pts.length / segments);
  let body = '';
  if (tag === 'trk') {
    for (let s = 0; s < segments; s++) {
      body += `<trkseg>${pts.slice(s * per, (s + 1) * per).join('')}</trkseg>`;
    }
  } else body = pts.join('');
  const name = opts.name === undefined ? '' : `<name>${opts.name}</name>`;
  return `<?xml version="1.0"?><gpx xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="1" lon="1"/><${tag}>${name}${body}</${tag}></gpx>`;
}

function ok(text: string, name?: string) {
  const r = parseGpx(text, name);
  if (!r.ok) throw new Error(r.error);
  return r.value;
}

describe('haversine', () => {
  it('is one degree of latitude = 111.2 km', () => {
    expect(haversine(0, 0, 1, 0)).toBeCloseTo(111_195, -1);
  });
});

describe('GPX parsing', () => {
  it('reads a track, with its name and length', () => {
    const { route } = ok(gpx({ name: 'Furka' }));
    expect(route.name).toBe('Furka');
    expect(route.length).toBeGreaterThan(4990);
    expect(route.length).toBeLessThan(5010);
    expect(route.step).toBe(25);
    expect(route.elevation).toHaveLength(route.lat.length);
    expect(route.gradient).toHaveLength(route.elevation.length - 1);
  });
  it('falls back to the file name, and to route points without a track', () => {
    const { route } = ok(gpx({ tag: 'rte' }), 'my-file');
    expect(route.name).toBe('my-file');
    expect(route.length).toBeGreaterThan(4990);
  });
  it('joins several segments in file order', () => {
    const one = ok(gpx({})).route;
    const many = ok(gpx({ segments: 4 })).route;
    expect(many.length).toBeCloseTo(one.length, -1);
  });
  it('ignores waypoints', () => {
    const r = parseGpx('<gpx><wpt lat="1" lon="1"><ele>5</ele></wpt></gpx>');
    expect(r).toEqual({ ok: false, error: 'no track or route points found' });
  });
  it('names the point without elevation', () => {
    const r = parseGpx(gpx({ noEle: 14 }));
    expect(r).toEqual({ ok: false, error: 'trkpt 14: no elevation' });
  });
  it('rejects bad coordinates', () => {
    const r = parseGpx(
      '<gpx><trk><trkseg><trkpt lat="91" lon="0"><ele>1</ele></trkpt></trkseg></trk></gpx>',
    );
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain('trkpt 1: latitude');
    const r2 = parseGpx(
      '<gpx><trk><trkseg><trkpt lat="1" lon="200"><ele>1</ele></trkpt></trkseg></trk></gpx>',
    );
    expect(!r2.ok && r2.error).toContain('longitude');
  });
  it('rejects text that is not XML', () => {
    expect(parseGpx('this is { not xml')).toEqual({ ok: false, error: 'not valid XML' });
  });
  it('rejects a route that is too short or too long', () => {
    const short = parseGpx(gpx({ km: 0.3 }));
    expect(!short.ok && short.error).toContain('too short');
    const one = parseGpx(
      '<gpx><trk><trkseg><trkpt lat="1" lon="1"><ele>1</ele></trkpt></trkseg></trk></gpx>',
    );
    expect(one.ok).toBe(false);
    const long = parseGpx(gpx({ km: 320, every: 2000 }));
    expect(!long.ok && long.error).toContain('too long');
  });
});

describe('processing', () => {
  it('measures a constant climb', () => {
    const { route, limited } = ok(gpx({ km: 5, grade: () => 0.08 }));
    expect(limited).toBe(0);
    expect(route.ascent).toBeGreaterThan(395);
    expect(route.ascent).toBeLessThan(405);
    expect(route.descent).toBeLessThan(2);
    for (const g of route.gradient.slice(6, -6)) expect(g).toBeCloseTo(8, 0);
  });
  it('removes an elevation spike', () => {
    const { route } = ok(gpx({ km: 5, grade: () => 0, spike: 50, every: 25 }));
    expect(Math.max(...route.gradient.map(Math.abs))).toBeLessThan(2);
    expect(route.ascent).toBeLessThan(10);
  });
  it('keeps the ascent of a rolling profile within tolerance', () => {
    const grade = (d: number) => 0.06 + 0.04 * Math.sin(d / 800);
    const raw = (() => {
      let a = 0;
      for (let d = 50; d <= 5000; d += 50) a += Math.max(0, grade(d) * 50);
      return a;
    })();
    const { route } = ok(gpx({ grade }));
    expect(Math.abs(route.ascent - raw) / raw).toBeLessThan(0.03);
  });
  it('limits impossible gradients and counts them', () => {
    // 100 m cliff of 60 %, at 25 m steps and after smoothing it stays beyond +30 % somewhere
    const { route, limited } = ok(
      gpx({ km: 2, every: 25, grade: (d) => (d > 1000 && d <= 1500 ? 0.9 : 0) }),
    );
    expect(limited).toBeGreaterThan(0);
    expect(Math.max(...route.gradient)).toBeLessThanOrEqual(30);
    expect(Math.min(...route.gradient)).toBeGreaterThanOrEqual(-20);
  });
  it('drops points closer than 1 m', () => {
    const base = gpx({ km: 1 });
    const lastLat = 47 + 1000 / M_PER_DEG + 0.5 / M_PER_DEG;
    const dup = base.replace(
      '</trkseg>',
      `<trkpt lat="${lastLat.toFixed(7)}" lon="8"><ele>1</ele></trkpt></trkseg>`,
    );
    expect(ok(dup).route.length).toBeCloseTo(ok(base).route.length, -1);
    expect(ok(dup).route.elevation.at(-1)).toBe(ok(base).route.elevation.at(-1));
  });
});

describe('route file', () => {
  const route = ok(gpx({ name: 'Furka', grade: (d) => 0.05 + d / 100_000 })).route;

  it('round-trips to an identical route', () => {
    const text = serializeRoute(route);
    const back = parseRouteText(text);
    expect(back.ok && back.value.route).toEqual(route);
    expect(JSON.parse(text)).toMatchObject({ format: 'trainer-app-route', version: 1, step: 25 });
  });
  it('rejects a wrong format, version, lengths and numbers', () => {
    const f = toRouteFile(route);
    const err = (o: unknown) => {
      const r = routeFromFile(o);
      return r.ok ? '' : r.error;
    };
    expect(err({ ...f, format: 'x' })).toContain('format');
    expect(err({ ...f, version: 2 })).toContain('version');
    expect(err({ ...f, lon: f.lon.slice(1) })).toContain('differ in length');
    expect(err({ ...f, elevation: f.elevation.map(() => 'a') })).toContain('numbers');
    expect(err({ ...f, lat: f.lat.map(() => 99) })).toContain('latitude');
    expect(err(null)).toBeTruthy();
    expect(parseRouteText('{ nope').ok).toBe(false);
  });
});

describe('lookups', () => {
  // 2 km at 0 %, then 2 km at 10 %: hand-made, no processing
  const n = 160;
  const elevation = Array.from({ length: n + 1 }, (_, i) => 1000 + Math.max(0, i - 80) * 2.5);
  const r = routeFromFile({
    format: 'trainer-app-route',
    version: 1,
    name: 'T',
    step: 25,
    elevation,
    lat: elevation.map((_, i) => 47 + (i * 25) / M_PER_DEG),
    lon: elevation.map(() => 8),
  });
  if (!r.ok) throw new Error(r.error);
  const route: Route = r.value.route;

  it('has its length and ascent', () => {
    expect(route.length).toBe(4000);
    expect(route.ascent).toBe(200);
    expect(route.descent).toBe(0);
  });
  it('gives elevation by interpolation and clamps outside', () => {
    expect(elevationAt(route, 2000)).toBe(1000);
    expect(elevationAt(route, 3012.5)).toBeCloseTo(1000 + 1012.5 / 10, 5);
    expect(elevationAt(route, -50)).toBe(1000);
    expect(elevationAt(route, 99_999)).toBe(1200);
  });
  it('gives the gradient: middles of steps, smooth, end values outside', () => {
    expect(gradientAt(route, -100)).toBe(0);
    expect(gradientAt(route, 1000)).toBe(0);
    expect(gradientAt(route, 3000)).toBe(10);
    expect(gradientAt(route, 99_999)).toBe(10);
    // between the middle of the last flat step (1987.5) and of the first steep one (2012.5)
    expect(gradientAt(route, 2000)).toBeCloseTo(5, 5);
    expect(gradientAt(route, 1993.75)).toBeCloseTo(2.5, 5);
  });
  it('gives the ascent remaining', () => {
    expect(ascentRemaining(route, 0)).toBe(200);
    expect(ascentRemaining(route, 2000)).toBe(200);
    expect(ascentRemaining(route, 3000)).toBeCloseTo(100, 5);
    expect(ascentRemaining(route, 4000)).toBe(0);
    expect(ascentRemaining(route, 9999)).toBe(0);
  });
  it('gives coordinates, clamped', () => {
    expect(coordsAt(route, 0).lat).toBeCloseTo(47, 5);
    expect(coordsAt(route, 1000).lat).toBeCloseTo(47 + 1000 / M_PER_DEG, 4);
    expect(coordsAt(route, 1e9).lat).toBeCloseTo(47 + 4000 / M_PER_DEG, 4);
  });
});

describe('difficulty', () => {
  it('stays in 10 to 100 in steps of 5', () => {
    expect(clampDifficulty(100 + 5)).toBe(100);
    expect(clampDifficulty(12)).toBe(10);
    expect(clampDifficulty(0)).toBe(10);
    expect(clampDifficulty(57)).toBe(55);
    expect(clampDifficulty(NaN)).toBe(100);
  });
  it('scales the gradient as a fraction', () => {
    const route = { gradient: [10, 10], step: 25, elevation: [0, 0, 0] } as unknown as Route;
    expect(baseGradient(route, 10, 100)).toBeCloseTo(0.1);
    expect(baseGradient(route, 10, 50)).toBeCloseTo(0.05);
  });
});

describe('sections of one gradient colour', () => {
  const route = (slopes: number[]) => {
    const elevation = [1000];
    for (const g of slopes) elevation.push((elevation.at(-1) as number) + (25 * g) / 100);
    const r = routeFromFile({
      format: 'trainer-app-route',
      version: 1,
      name: 'S',
      step: 25,
      elevation,
      lat: elevation.map((_, i) => 47 + i * 0.000225),
      lon: elevation.map(() => 8),
    });
    if (!r.ok) throw new Error(r.error);
    return r.value.route;
  };
  const of = (n: number, g: number) => Array<number>(n).fill(g);

  it('cuts where the colour changes', () => {
    const r = route([...of(12, 2), ...of(12, 6), ...of(12, -3)]);
    expect(routeSections(r).map((s) => [s.from, s.to])).toEqual([
      [0, 300],
      [300, 600],
      [600, 900],
    ]);
    expect(nextSectionStart(r, 0)).toBe(300);
    expect(nextSectionStart(r, 300)).toBe(600);
    expect(nextSectionStart(r, 600)).toBeUndefined();
  });

  it('joins short stretches to a neighbour, also where the road hovers at a limit', () => {
    const hovering = Array.from({ length: 40 }, (_, i) => (i % 2 ? 4.3 : 3.7));
    expect(routeSections(route(hovering))).toHaveLength(1);
    const blip = route([...of(12, 2), ...of(2, 10), ...of(12, 2)]);
    expect(routeSections(blip)).toEqual([{ from: 0, to: 650, gradient: expect.any(Number) }]);
  });

  it('covers the whole route with sections of the shortest length or more', () => {
    const r = route(Array.from({ length: 400 }, (_, i) => 8 * Math.sin(i / 3) + (i % 5)));
    const list = routeSections(r);
    expect(list[0]!.from).toBe(0);
    expect(list.at(-1)!.to).toBe(r.length);
    for (const [i, s] of list.entries()) {
      expect(s.to - s.from).toBeGreaterThanOrEqual(MIN_SECTION_M);
      if (i) expect(s.from).toBe(list[i - 1]!.to);
    }
  });
});
