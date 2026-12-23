import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { classify } from '../src/coachFolder';
import { simulationParams } from '../src/gearing';
import { MassCheck, WINDOW_S } from '../src/massCheck';
import {
  headwindAt,
  headwindLabel,
  parseRouteText,
  routeFromFile,
  serializeRoute,
  toRouteFile,
  windLabel,
  type Route,
  type Wind,
} from '../src/route';
import { RouteLibrary } from '../src/routeLibrary';
import { estimateFromRoute, makeEstimator, routeFacts, type TimeParams } from '../src/routeFacts';
import { DEFAULT_SETTINGS } from '../src/types';
import { buildRoutes } from '../build/routesPlugin';

const parser = new new JSDOM('').window.DOMParser();
const M_PER_DEG = (Math.PI / 180) * 6_371_008.8;

/** 1 km due north */
const north = (wind?: Wind, points = 41): Route => {
  const i = [...Array(points).keys()];
  const r = routeFromFile({
    format: 'trainer-app-route',
    version: 1,
    name: 'North',
    step: 25,
    elevation: i.map(() => 100),
    lat: i.map((k) => 47 + (k * 25) / M_PER_DEG),
    lon: i.map(() => 8),
    ...(wind ? { wind } : {}),
  });
  if (!r.ok) throw new Error(r.error);
  return r.value.route;
};

describe('headwind', () => {
  it.each([
    [0, 5],
    [90, 0],
    [180, -5],
    [270, 0],
  ])('road north, wind from %i°: %i m/s', (from, expected) => {
    for (const d of [0, 500, 1000]) {
      expect(headwindAt(north({ from, speed: 5 }), d)).toBeCloseTo(expected, 3);
    }
  });

  it('has both signs on an out-and-back, and none without wind', () => {
    const half = [...Array(41).keys()];
    const lat = [...half, ...half.slice(0, -1).reverse()].map((k) => 47 + (k * 25) / M_PER_DEG);
    const r = routeFromFile({
      format: 'trainer-app-route',
      version: 1,
      name: 'Loop',
      step: 25,
      elevation: lat.map(() => 0),
      lat,
      lon: lat.map(() => 8),
      wind: { from: 0, speed: 5 },
    });
    if (!r.ok) throw new Error(r.error);
    expect(headwindAt(r.value.route, 500)).toBeCloseTo(5, 3);
    expect(headwindAt(r.value.route, 1500)).toBeCloseTo(-5, 3);
    expect(Math.abs(headwindAt(r.value.route, 1000))).toBeCloseTo(5, 3); // the turn
    expect(headwindAt(north(), 500)).toBe(0);
  });

  it('is named in words', () => {
    expect(windLabel({ from: 270, speed: 5 })).toBe('Wind 18 km/h from W');
    expect(windLabel({ from: 22.5, speed: 22.2 })).toBe('Wind 80 km/h from NNE');
    expect(headwindLabel(3.34)).toBe('Headwind 12 km/h');
    expect(headwindLabel(-2.22)).toBe('Tailwind 8 km/h');
    expect(headwindLabel(0.05)).toBe('Side wind');
  });
});

describe('wind in files', () => {
  const NS = 'urn:trainer-app:gpx:1';
  const gpx = (ext: string, tag: 'trk' | 'rte' = 'trk', prefix = 'ta') => {
    const pt = tag === 'trk' ? 'trkpt' : 'rtept';
    const pts = [0, 1].map(
      (k) => `<${pt} lat="${47 + (k * 1000) / M_PER_DEG}" lon="8"><ele>0</ele></${pt}>`,
    );
    const body = tag === 'trk' ? `<trkseg>${pts.join('')}</trkseg>` : pts.join('');
    return `<gpx xmlns="http://www.topografix.com/GPX/1/1" xmlns:${prefix}="${NS}"><${tag}>
      <name>W</name>${ext ? `<extensions>${ext}</extensions>` : ''}${body}</${tag}></gpx>`;
  };
  const wind = (text: string) => {
    const r = parseRouteText(text, 'x', parser);
    if (!r.ok) throw new Error(r.error);
    return r.value.route.wind;
  };

  it('is read from a track or a route, with any prefix', () => {
    const ext = '<ta:wind from="270" speed="5.04"/>';
    expect(wind(gpx(ext))).toEqual({ from: 270, speed: 5 });
    expect(wind(gpx(ext, 'rte'))).toEqual({ from: 270, speed: 5 });
    expect(wind(gpx('<z:wind from="22.5" speed="22.2"/>', 'trk', 'z'))).toEqual({
      from: 22.5,
      speed: 22.2,
    });
  });

  it('is absent without the element, in another namespace, or at speed 0', () => {
    expect(wind(gpx(''))).toBeUndefined();
    expect(wind(gpx('<o:wind xmlns:o="urn:other" from="1" speed="5"/>'))).toBeUndefined();
    expect(wind(gpx('<ta:wind from="270" speed="0"/>'))).toBeUndefined();
  });

  it.each([
    'speed="5"',
    'from="270"',
    'from="360" speed="5"',
    'from="-1" speed="5"',
    'from="W" speed="5"',
    'from="" speed="5"',
    'from="270" speed="-1"',
    'from="270" speed="26"',
  ])('rejects the file for %s', (attrs) => {
    const r = parseRouteText(gpx(`<ta:wind ${attrs}/>`), 'x', parser);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/^wind:/);
  });

  it('survives the route file and the library', () => {
    const r = north({ from: 270, speed: 5 });
    expect(wind(serializeRoute(r))).toEqual({ from: 270, speed: 5 });
    expect(toRouteFile(north())).not.toHaveProperty('wind');
    const m = new Map<string, string>();
    const lib = new RouteLibrary({
      getItem: (k) => m.get(k) ?? null,
      setItem: (k, v) => void m.set(k, v),
    });
    lib.add(serializeRoute(r));
    expect(lib.list()[0]!.route.wind).toEqual({ from: 270, speed: 5 });
    expect(lib.list()[0]!.facts.wind).toEqual({ from: 270, speed: 5 });
  });

  it('makes a route of its own in the coach folder', () => {
    const key = (w?: Wind) => {
      const c = classify('a.json', serializeRoute(north(w)));
      return c.ok ? c.value.key : c.error;
    };
    expect(key({ from: 0, speed: 5 })).not.toBe(key());
  });

  it('is on the built-in headwind route: 80 km/h', () => {
    const r = buildRoutes('routes').find((b) => b.id === 'dutch-headwind-championships')!;
    expect(r.route.wind?.speed).toBe(22.2);
  });
});

describe('wind in the estimate (FR-24.9)', () => {
  const p: TimeParams = { massKg: 85, cda: 0.32, crr: 0.004, power: 225, difficulty: 100 };

  it('is within 1 % of the estimate from the steps', () => {
    for (const { route } of buildRoutes('routes')) {
      for (const [from, speed] of [
        [0, 5],
        [250, 12],
      ] as const) {
        const windy = { ...route, wind: { from, speed } };
        const full = estimateFromRoute(windy, p).seconds;
        const summary = makeEstimator(p)(routeFacts(windy)).seconds;
        expect(Math.abs(summary - full) / full, `${route.name} ${from}`).toBeLessThan(0.01);
      }
    }
  });

  it('keeps a calm route the same size as before', () => {
    expect(routeFacts(north())).not.toHaveProperty('windBands');
  });
});

describe('gradient sent to the trainer (FR-24.6)', () => {
  // k = 1 (28/14 is gear 12), m = M = 75 kg, v = 8 m/s, 2 %:
  // road = 75 g 0.024 = 17.652 N; air = 0.192 (8 + w)|8 + w|
  // gradient = (road + air) / (75 g) - 0.004
  const settings = { ...DEFAULT_SETTINGS, chainring: 28, cog: 14, riderMass: 65, bikeMass: 10 };
  it.each([
    [0, 3.6706],
    [5, 6.4113],
    [-5, 2.2349],
    [-12, 1.5823],
  ])('headwind %i m/s: %f %%', (headwindMps, expected) => {
    const r = simulationParams({
      settings,
      gear: 12,
      baseGradient: 0.02,
      realSpeedMps: 8,
      headwindMps,
      range: { minPct: -10, maxPct: 20 },
    });
    expect(r.params).toMatchObject({ windSpeed: 0, cw: 0, crr: 0.004 });
    expect(r.params.gradientPct).toBeCloseTo(expected, 2);
  });
});

describe('resistance check with wind', () => {
  it.each([0, 5, -5])('gets 85 kg back with a headwind of %i m/s', (w) => {
    const v = 2.5;
    const power = 85 * 9.80665 * 0.084 * v + 0.192 * (v + w) * Math.abs(v + w) * v;
    const check = new MassCheck();
    for (let i = 0; i < WINDOW_S; i++) {
      check.add({ power, speed: v, gradient: 0.08, headwind: w });
    }
    expect(check.estimate({ cda: 0.32, crr: 0.004 })).toBeCloseTo(85, 6);
  });
});
