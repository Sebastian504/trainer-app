import { readFileSync, readdirSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { buildRoutes, routeIndex } from '../build/routesPlugin';
import { G, gearFactor, gearTable, realRatio, simulationParams } from '../src/gearing';
import { parseRouteText, type Route } from '../src/route';
import {
  BAND_COUNT,
  MAX_SPEED_MPS,
  MIN_SPEED_MPS,
  displayMinutes,
  effortPower,
  estimateFromBands,
  estimateFromRoute,
  formatDuration,
  formatTime,
  gradientSummary,
  makeEstimator,
  routeFacts,
  speedAt,
  speedTable,
  thumbLow,
  thumbScale,
  thumbnailPoints,
  timeParams,
  type TimeParams,
} from '../src/routeFacts';
import { RouteLibrary, loadEffort, saveEffort } from '../src/routeLibrary';
import {
  NO_ROUTE_FILTERS,
  climbRange,
  filterRoutes,
  lengthRange,
  recentRoutes,
  rangeOf,
  sortRoutes,
  timeRange,
  LENGTH_BUCKETS,
  type RouteItem,
} from '../src/routeView';
import { DEFAULT_SETTINGS } from '../src/types';

const mem = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
};

const parser = new new JSDOM('').window.DOMParser();
const sample = (name: string): Route => {
  const r = parseRouteText(readFileSync(`routes/${name}`, 'utf8'), name, parser);
  if (!r.ok) throw new Error(r.error);
  return r.value.route;
};
const files = readdirSync('routes').filter((f) => f.endsWith('.gpx'));

const base: TimeParams = { massKg: 85, cda: 0.32, crr: 0.004, power: 225, difficulty: 100 };
const power = (v: number, gradientPct: number, p = base) =>
  v *
  (p.massKg * G * ((gradientPct / 100) * (p.difficulty / 100) + p.crr) + 0.5 * 1.2 * p.cda * v * v);

describe('time model', () => {
  it('satisfies the power equation on the flat', () => {
    const v = speedAt(0, base);
    expect(Math.abs(power(v, 0) - 225) / 225).toBeLessThan(0.001);
    // 20 km flat takes about 33 minutes
    expect(20_000 / v / 60).toBeGreaterThan(32);
    expect(20_000 / v / 60).toBeLessThan(34);
  });

  it('is slower on a 10 % climb than on a 5 % climb', () => {
    expect(speedAt(10, base)).toBeLessThan(speedAt(5, base));
  });

  it('gives the floor to a 0 W rider on a climb and the cap on a descent', () => {
    expect(speedAt(8, { ...base, power: 0 })).toBeCloseTo(MIN_SPEED_MPS, 9);
    expect(speedAt(-15, base)).toBeCloseTo(MAX_SPEED_MPS, 9);
    for (let g = -20; g <= 30; g += 0.5) {
      expect(speedAt(g, base)).toBeLessThanOrEqual(MAX_SPEED_MPS);
      expect(speedAt(g, base)).toBeGreaterThanOrEqual(MIN_SPEED_MPS);
    }
  });

  it('is faster at a lower difficulty', () => {
    expect(speedAt(8, { ...base, difficulty: 50 })).toBeGreaterThan(speedAt(8, base));
  });

  it('does not depend on the gear', () => {
    const range = { minPct: -100, maxPct: 100 };
    const settings = { ...DEFAULT_SETTINGS };
    const s = 0.05;
    const virtual = [4, 12, 20].map((gear) => {
      const k = gearFactor(gearTable(settings.gearPreset)[gear - 1] as number, realRatio(settings));
      // the real speed at which the trainer's force needs exactly 225 W
      const f = (v: number) => {
        const { params } = simulationParams({
          settings,
          gear,
          baseGradient: s,
          realSpeedMps: v,
          range,
        });
        return v * settings.trainerMass * G * (params.gradientPct / 100 + params.crr) - 225;
      };
      let lo = 0;
      let hi = 40;
      for (let i = 0; i < 80; i++) {
        const mid = (lo + hi) / 2;
        if (f(mid) < 0) lo = mid;
        else hi = mid;
      }
      return k * lo;
    });
    const p = timeParams(settings, 300, 'steady', 100)!;
    const expected = speedAt(5, p);
    for (const v of virtual) expect(Math.abs(v - expected) / expected).toBeLessThan(0.001);
  });
});

describe('route facts', () => {
  const routes = files.map((f) => [f, sample(f)] as const);

  it('summarises a route in 100 bands that add up to its length', () => {
    for (const [, r] of routes) {
      const f = routeFacts(r);
      expect(f.bands).toHaveLength(BAND_COUNT);
      expect(f.bands.reduce((a, b) => a + b, 0)).toBe(r.length);
      expect(f.thumb).toHaveLength(60);
      expect(Math.min(...f.thumb)).toBeGreaterThanOrEqual(0);
      expect(Math.min(...f.thumb)).toBe(0);
      expect(f.gradient).toBeCloseTo((r.ascent / r.length) * 100, 1);
    }
  });

  it('reproduces the time of the full route within 1 %', () => {
    for (const [name, r] of routes) {
      for (const difficulty of [10, 50, 100]) {
        for (const pw of [135, 225, 270]) {
          const p = { ...base, power: pw, difficulty };
          const full = estimateFromRoute(r, p).seconds;
          const summary = makeEstimator(p)(routeFacts(r)).seconds;
          expect(Math.abs(summary - full) / full, `${name} ${difficulty} % ${pw} W`).toBeLessThan(
            0.01,
          );
        }
      }
    }
  });

  it('puts gradient edges in the right band and clamps the limits', () => {
    const f = gradientSummary({ step: 25, gradient: [-20, -0.1, 0, 0.4, 0.5, 29.9, 30] });
    expect(f[0]).toBe(25);
    expect(f[39]).toBe(25);
    expect(f[40]).toBe(50);
    expect(f[41]).toBe(25);
    expect(f[99]).toBe(50);
  });

  it('gives thumbnails metres, so one scale fits all routes', () => {
    const small = thumbnailPoints([100, 150, 200]);
    const big = thumbnailPoints([0, 500, 1000]);
    expect(Math.max(...small)).toBe(100);
    expect(Math.max(...big)).toBe(1000);
    expect(thumbScale([small, big])).toBe(1000);
    expect(thumbScale([])).toBe(20);
    expect(thumbLow([small, big])).toBe(100);
  });

  it('keeps a flat route flat in the thumbnail', () => {
    const t = thumbnailPoints(Array.from({ length: 100 }, () => 500));
    expect(new Set(t).size).toBe(1);
  });

  it('is cached by the stored text and changed by the library', () => {
    const lib = new RouteLibrary(mem(), '/', () => Promise.reject(new Error('no network')));
    expect(lib.list()).toEqual([]);
    const gpx = readFileSync('tests/fixtures/sample-climb.gpx', 'utf8');
    const r = lib.add(gpx, 'Sample');
    expect(r.ok).toBe(true);
    const a = lib.list();
    expect(a).toHaveLength(1);
    expect(a[0]!.facts.bands).toHaveLength(BAND_COUNT);
    expect(lib.list()).toBe(a);
  });
});

describe('built-in index', () => {
  it('carries the facts of every route, in under 1 KB each, and the page lists them without the files', async () => {
    const built = buildRoutes('routes');
    const index = routeIndex(built);
    expect(index).toHaveLength(built.length);
    expect(index.length).toBeGreaterThanOrEqual(3);
    for (const e of index) {
      expect(e.thumb).toHaveLength(60);
      expect(e.bands).toHaveLength(BAND_COUNT);
      expect(typeof e.gradient).toBe('number');
      expect(JSON.stringify({ t: e.thumb, b: e.bands }).length).toBeLessThan(1000);
    }
    const requested: string[] = [];
    const lib = new RouteLibrary(mem(), '/', (url) => {
      requested.push(String(url));
      return Promise.resolve(new Response(JSON.stringify(index)));
    });
    const list = await lib.builtIns();
    expect(list.map((b) => b.id)).toEqual(index.map((b) => b.id));
    expect(estimateFromBands(list[0]!.bands, speedTable(base)).seconds).toBeGreaterThan(0);
    expect(requested).toEqual(['/routes/index.json']);
  });
});

describe('effort and display', () => {
  it('takes a share of the FTP in whole watts', () => {
    expect(effortPower(300, 'easy')).toBe(180);
    expect(effortPower(300, 'steady')).toBe(225);
    expect(effortPower(301, 'hard')).toBe(271);
  });

  it('stores the effort and defaults to steady', () => {
    const s = mem();
    expect(loadEffort(s)).toBe('steady');
    saveEffort('hard', s);
    expect(loadEffort(s)).toBe('hard');
    s.setItem('trainer-app.route-effort', '"nonsense"');
    expect(loadEffort(s)).toBe('steady');
  });

  it('has no estimate without an FTP', () => {
    expect(timeParams(DEFAULT_SETTINGS, undefined, 'steady', 100)).toBeUndefined();
  });

  it('formats times', () => {
    expect(formatTime(45 * 60)).toBe('≈ 45 min');
    expect(formatTime(72 * 60)).toBe('≈ 1 h 12 min');
    expect(formatTime(60 * 60)).toBe('≈ 1 h');
    expect(displayMinutes(3 * 3600 + 7 * 60)).toBe(185);
    expect(formatDuration(3 * 3600 + 7 * 60)).toBe('3 h 5 min');
    expect(formatDuration(10.2 * 3600)).toBe('10 h');
  });

  it('makes one estimator per set of numbers', () => {
    const r = sample('Gotthard (Tremola).gpx');
    const f = routeFacts(r);
    const full = estimateFromRoute(r, base).seconds;
    expect(Math.abs(makeEstimator(base)(f).seconds - full) / full).toBeLessThan(0.001);
    // an index from before the means were kept takes the middle of each band
    expect(makeEstimator(base)({ bands: f.bands }).seconds).toBeCloseTo(
      estimateFromBands(f.bands, speedTable(base)).seconds,
      6,
    );
  });
});

const item = (id: string, name: string, over: Partial<RouteItem> = {}): RouteItem => ({
  id,
  name,
  builtIn: false,
  length: 10_000,
  ascent: 100,
  descent: 100,
  gradient: 1,
  thumb: [],
  bands: [],
  ...over,
});

describe('filtering and sorting', () => {
  it('puts the upper edge in the lower range', () => {
    expect([10_000, 10_001, 20_000, 40_000, 40_001].map((m) => lengthRange({ length: m }))).toEqual(
      ['a', 'b', 'b', 'c', 'd'],
    );
    expect([300, 301, 1200, 1201].map((m) => climbRange({ ascent: m }))).toEqual([
      'a',
      'b',
      'c',
      'd',
    ]);
    expect(
      [30 * 60, 30 * 60 + 40, 120 * 60, 121 * 60].map((s) => timeRange({ seconds: s })),
    ).toEqual(['a', 'b', 'c', 'd']);
    expect(timeRange({})).toBeUndefined();
    expect(rangeOf(5, LENGTH_BUCKETS)).toBe('a');
  });

  const all = [
    item('1', 'alpine', { length: 30_000, ascent: 1500, gradient: 5, seconds: 7000 }),
    item('2', 'Bravo', { length: 8_000, ascent: 200, gradient: 2.5, seconds: 1500 }),
    item('3', 'charlie', { length: 15_000, ascent: 600, gradient: 4, seconds: 3000 }),
    item('4', 'Delta', { length: 15_000, ascent: 600, gradient: 4, seconds: 3000 }),
  ];

  it('combines filters with AND and finds nothing when nothing matches', () => {
    expect(filterRoutes(all, { ...NO_ROUTE_FILTERS, search: 'AL' }, []).map((r) => r.id)).toEqual([
      '1',
    ]);
    expect(
      filterRoutes(all, { ...NO_ROUTE_FILTERS, length: 'b', climb: 'b' }, []).map((r) => r.id),
    ).toEqual(['3', '4']);
    expect(filterRoutes(all, { ...NO_ROUTE_FILTERS, length: 'a', climb: 'd' }, [])).toEqual([]);
    expect(
      filterRoutes(all, { ...NO_ROUTE_FILTERS, favorites: true }, ['2']).map((r) => r.id),
    ).toEqual(['2']);
  });

  it('counts a dropdown without its own filter', () => {
    const f = { ...NO_ROUTE_FILTERS, length: 'a' as const, climb: 'b' as const };
    expect(filterRoutes(all, f, [], 'length').map((r) => r.id)).toEqual(['3', '4']);
  });

  it('does not match a time filter without an estimate', () => {
    const none = all.map((r) => ({ ...r, seconds: undefined }));
    expect(filterRoutes(none, { ...NO_ROUTE_FILTERS, time: 'a' }, [])).toEqual([]);
  });

  it('sorts by name, case-insensitive, with favorites first and ties by name', () => {
    const ids = (s: Parameters<typeof sortRoutes>[1], fav: string[] = []) =>
      sortRoutes(all, s, fav).map((r) => r.id);
    expect(ids('name')).toEqual(['1', '2', '3', '4']);
    expect(ids('name', ['4'])).toEqual(['4', '1', '2', '3']);
    expect(ids('length')).toEqual(['2', '3', '4', '1']);
    expect(ids('ascent')).toEqual(['2', '3', '4', '1']);
    expect(ids('steepness')).toEqual(['1', '3', '4', '2']);
    expect(ids('time', ['1'])).toEqual(['1', '2', '3', '4']);
    expect(sortRoutes(all, 'time', []).map((r) => r.id)).toEqual(['2', '3', '4', '1']);
  });

  it('sorts routes without a time last', () => {
    const mixed = [item('a', 'A'), item('b', 'B', { seconds: 100 })];
    expect(sortRoutes(mixed, 'time', []).map((r) => r.id)).toEqual(['b', 'a']);
  });

  it('lists the three most recent, not counting favorites', () => {
    const ridden = { '1': 10, '2': 40, '3': 30, '4': 20 };
    expect(recentRoutes(all, ridden, []).map((r) => r.id)).toEqual(['2', '3', '4']);
    expect(recentRoutes(all, ridden, ['2']).map((r) => r.id)).toEqual(['3', '4', '1']);
  });
});

describe('favorites and last ridden', () => {
  it('follows a built-in route that was renamed', () => {
    const storage = mem();
    const lib = new RouteLibrary(storage, '/', () => Promise.reject(new Error('no network')));
    lib.toggleFavorite('builtin:camino-de-st-jaques-from-st-jean');
    lib.markRidden('builtin:camino-de-st-jaques-from-st-jean', 1000);
    const id = 'builtin:camino-de-st-jacques-from-st-jean';
    expect(lib.favorites()).toEqual([id]);
    expect(lib.lastRidden()).toEqual({ [id]: 1000 });
  });

  it('stores them and forgets them when the route is deleted', () => {
    const lib = new RouteLibrary(mem(), '/', () => Promise.reject(new Error('no network')));
    const gpx = readFileSync('tests/fixtures/sample-climb.gpx', 'utf8');
    const r = lib.add(gpx, 'Sample');
    if (!r.ok) throw new Error(r.error);
    const id = r.value.id;
    expect(lib.toggleFavorite(id)).toBe(true);
    lib.toggleFavorite('builtin:other');
    lib.markRidden(id, 1000);
    lib.markRidden('builtin:other', 2000);
    expect(lib.favorites()).toEqual([id, 'builtin:other']);
    expect(lib.lastRidden()).toEqual({ [id]: 1000, 'builtin:other': 2000 });
    lib.remove(id);
    expect(lib.favorites()).toEqual(['builtin:other']);
    expect(lib.lastRidden()).toEqual({ 'builtin:other': 2000 });
    expect(lib.list()).toEqual([]);
    expect(lib.toggleFavorite('builtin:other')).toBe(false);
  });
});
