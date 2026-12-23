import { describe, expect, it } from 'vitest';
import { buildRoutes, routeIndex } from '../build/routesPlugin';
import { project } from '../src/mapTiles';
import {
  anyInView,
  clampCamera,
  CONTINENT,
  COUNTRY,
  fitCamera,
  groupPlaces,
  loadCamera,
  loadPickerView,
  openingCamera,
  panBy,
  placeOf,
  LOCAL,
  REGION,
  routeShape,
  saveCamera,
  scaleOf,
  screenOf,
  selectCamera,
  wrap,
  wrapDelta,
  zoomAround,
  type Camera,
  type Step,
} from '../src/overviewMap';

const index = routeIndex(buildRoutes('routes'));
const places = index.map((r) => placeOf(r.id, r.start as [number, number]));
const STEPS: Step[] = [0, 1, 2, 3, 4];
const together = (step: Step, a: string, b: string, all = places) =>
  groupPlaces(all, step).some((g) => g.ids.includes(a) && g.ids.includes(b));
const mem = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
};

describe('start coordinates in the built-in index', () => {
  it('holds the start of every route, in under 50 bytes each', () => {
    for (const b of buildRoutes('routes')) {
      const entry = index.find((i) => i.id === `builtin:${b.id}`)!;
      expect(entry.start![0]).toBeCloseTo(b.route.lat[0] as number, 4);
      expect(entry.start![1]).toBeCloseTo(b.route.lon[0] as number, 4);
      expect(JSON.stringify({ start: entry.start }).length).toBeLessThan(50);
    }
  });
});

describe('grouping', () => {
  const nufenen = 'builtin:nufenen-pass-north';
  const gotthard = 'builtin:gotthard-tremola';

  it('keeps every route at every step', () => {
    for (const step of STEPS) {
      const ids = groupPlaces(places, step).flatMap((g) => g.ids);
      expect(ids.sort()).toEqual(places.map((p) => p.id).sort());
    }
  });

  it('has Nufenen and Gotthard as one group at the country step, two markers at the region', () => {
    expect(together(COUNTRY, nufenen, gotthard)).toBe(true);
    expect(together(REGION, nufenen, gotthard)).toBe(false);
  });

  it('keeps two routes with the same start together at the region step', () => {
    const two = [placeOf('a', [46, 7]), placeOf('b', [46, 7])];
    expect(groupPlaces(two, REGION)).toHaveLength(1);
  });

  it('leaves no two markers closer than 44 px, also across the date line', () => {
    let seed = 1;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const many = Array.from({ length: 200 }, (_, i) =>
      placeOf(`${i}`, [random() * 100 - 50, random() * 360 - 180]),
    );
    for (const step of STEPS) {
      const groups = groupPlaces(many, step);
      for (const [i, a] of groups.entries()) {
        for (const b of groups.slice(i + 1)) {
          const d = Math.hypot(wrapDelta(a.x, b.x), a.y - b.y) * scaleOf(step);
          expect(d).toBeGreaterThanOrEqual(44 - 1e-6);
        }
      }
    }
    const fiji = [placeOf('east', [-17, 179.99]), placeOf('west', [-17, -179.99])];
    const [g] = groupPlaces(fiji, REGION);
    expect(g!.ids).toHaveLength(2);
    expect(Math.abs(wrapDelta(g!.x, 0))).toBeLessThan(0.001);
  });
});

describe('camera', () => {
  const c: Camera = { step: COUNTRY, cx: 0.52, cy: 0.35 };

  it('keeps the point under the pointer when zooming', () => {
    const [w, h, px, py] = [1000, 600, 800, 150];
    const at = (cam: Camera) => ({
      x: cam.cx + (px - w / 2) / scaleOf(cam.step),
      y: cam.cy + (py - h / 2) / scaleOf(cam.step),
    });
    for (const to of [CONTINENT, REGION]) {
      const z = zoomAround(c, to, px, py, w, h);
      expect(z.step).toBe(to);
      expect(at(z).x).toBeCloseTo(at(c).x, 10);
      expect(at(z).y).toBeCloseTo(at(c).y, 10);
    }
    expect(zoomAround(c, 9, px, py, w, h).step).toBe(LOCAL);
  });

  it('wraps from east to west and stops at the north and south edges', () => {
    expect(wrap(-0.25)).toBeCloseTo(0.75);
    expect(panBy(c, scaleOf(COUNTRY), 0, 600).cx).toBeCloseTo(c.cx);
    expect(panBy({ ...c, cx: 0.99 }, -0.02 * scaleOf(COUNTRY), 0, 600).cx).toBeCloseTo(0.01);
    expect(panBy(c, 0, 1e9, 600).cy).toBeCloseTo(300 / scaleOf(COUNTRY));
    expect(panBy(c, 0, -1e9, 600).cy).toBeCloseTo(1 - 300 / scaleOf(COUNTRY));
    // a map taller than the world keeps it in the middle
    expect(clampCamera({ step: 0, cx: 0.3, cy: 0.1 }, 2000).cy).toBe(0.5);
    // the marker of a place just across the date line is just across the map
    const at = screenOf({ x: 0.01, y: c.cy }, { ...c, cx: 0.99 }, 1000, 600);
    expect(at.x).toBeCloseTo(500 + 0.02 * scaleOf(COUNTRY));
  });

  it('shows hidden places at the closest step that holds them, else the world', () => {
    const near = [project(46.5, 8.3), project(46.53, 8.6)];
    expect(fitCamera(near, 1000, 600).step).toBe(LOCAL);
    const wide = [project(46, 7), project(43, -2)];
    const fit = fitCamera(wide, 1000, 600);
    expect(fit.step).toBe(COUNTRY);
    for (const p of wide) expect(anyInView([p], fit, 1000, 600)).toBe(true);
    const fiji = fitCamera([project(-17, 179.9), project(-17, -179.9)], 1000, 600);
    expect(fiji.step).toBe(LOCAL);
    expect(Math.abs(wrapDelta(fiji.cx, 0))).toBeLessThan(0.001);
    expect(fitCamera([project(0, -90), project(0, 90), project(0, 0)], 800, 400).step).toBe(0);
    expect(anyInView(near, { step: REGION, cx: 0.1, cy: 0.5 }, 1000, 600)).toBe(false);
  });
});

describe('selected route', () => {
  const [w, h] = [1200, 500];
  const shapes = buildRoutes('routes').map((b) => [b.id, routeShape(b.route.lat, b.route.lon)]) as [
    string,
    ReturnType<typeof routeShape>,
  ][];

  it('is shown at the local step, with its start on the map', () => {
    for (const [id, shape] of shapes) {
      const c = selectCamera(shape, w, h);
      expect(c.step, id).toBe(LOCAL);
      const at = screenOf(shape.points[0]!, c, w, h);
      expect(at.x >= 0 && at.x <= w && at.y >= 0 && at.y <= h, id).toBe(true);
    }
  });

  it('leaves room for the card beside a route that fits', () => {
    const [, shape] = shapes.find(([id]) => id === 'nufenen-pass-north')!;
    const c = selectCamera(shape, w, h);
    const west = screenOf(shape.min, c, w, h).x;
    const east = screenOf(shape.max, c, w, h).x;
    expect(shape.east ? west : w - east).toBeGreaterThanOrEqual(296);
    expect(west).toBeGreaterThanOrEqual(0);
    expect(east).toBeLessThanOrEqual(w);
  });

  it('stores the view it goes back to, not the close-up', () => {
    const store = mem();
    const back: Camera = { step: COUNTRY, cx: 0.5, cy: 0.4 };
    saveCamera({ step: LOCAL, cx: 0.1, cy: 0.2, back }, store);
    expect(loadCamera(store)).toEqual(back);
  });
});

describe('opening position', () => {
  const at = (id: string) => places.find((p) => p.id === id)!;

  it('is the country around the route ridden last', () => {
    const c = openingCamera(places, {
      'builtin:mt-ventoux': 1,
      'builtin:wuling-pass-taiwan': 2,
      'user:gone': 3,
    });
    const taiwan = at('builtin:wuling-pass-taiwan');
    expect(c).toEqual({ step: COUNTRY, cx: taiwan.x, cy: taiwan.y });
  });

  it('else is the continent around the largest group', () => {
    const c = openingCamera(places, {});
    const largest = groupPlaces(places, CONTINENT).sort((a, b) => b.ids.length - a.ids.length)[0]!;
    expect(c).toEqual({ step: CONTINENT, cx: largest.x, cy: largest.y });
    expect(openingCamera([], {}).step).toBe(0);
  });

  it('is stored, as is the choice of list or map', () => {
    const store = mem();
    expect(loadCamera(store)).toBeUndefined();
    expect(loadPickerView(store)).toBe('list');
    saveCamera({ step: REGION, cx: 0.5, cy: 0.4 }, store);
    expect(loadCamera(store)).toEqual({ step: REGION, cx: 0.5, cy: 0.4 });
    store.setItem('trainer-app.overview-camera', '{"step":7,"cx":0,"cy":0}');
    expect(loadCamera(store)).toBeUndefined();
  });
});
