import { afterEach, describe, expect, it } from 'vitest';
import {
  fitView,
  FOLLOW_SPAN_M,
  followView,
  project,
  TILE_SOURCE,
  tilesIn,
  zoomFor,
  type View,
} from '../src/mapTiles';
import { coordsAt, haversine, type Route } from '../src/route';
import { loadSettings } from '../src/settings';

const route = (lat: number[], lon: number[]) => ({ lat, lon }) as Route;
const r = route([46, 46.02, 46.05], [7, 7.04, 7.02]);
/** A straight road of `points` points 50 m apart, from 46° N 7° E; heading 0 is east, 90 south */
function straight(heading: number, points = 201): Route {
  const rad = (heading * Math.PI) / 180;
  const deg = 50 / 111_195;
  const i = Array.from({ length: points }, (_, n) => n);
  return {
    lat: i.map((n) => 46 - n * deg * Math.sin(rad)),
    lon: i.map((n) => 7 + (n * deg * Math.cos(rad)) / Math.cos((46 * Math.PI) / 180)),
    elevation: i.map(() => 0),
    step: 50,
    length: (points - 1) * 50,
  } as Route;
}
const none = { top: 0, right: 0, bottom: 0, left: 0 };

/** Screen position of a coordinate */
function screen(v: View, lat: number, lon: number) {
  const p = project(lat, lon);
  return { x: (p.x - v.cx) * v.scale + v.w / 2, y: (p.y - v.cy) * v.scale + v.h / 2 };
}

describe('projection', () => {
  it('maps the world to the unit square, north up', () => {
    expect(project(0, 0)).toEqual({ x: 0.5, y: expect.closeTo(0.5, 10) });
    expect(project(85.0511, -180).y).toBeCloseTo(0, 5);
    expect(project(47, 8).y).toBeLessThan(project(46, 8).y);
  });
  it('matches the tile numbers of OpenStreetMap', () => {
    const p = project(47.3769, 8.5417); // Zürich
    expect([Math.floor(p.x * 1024), Math.floor(p.y * 1024)]).toEqual([536, 358]);
  });
});

describe('whole route', () => {
  it('fits every point inside the insets, touching on one axis', () => {
    const v = fitView(r, 600, 300, { top: 10, right: 10, bottom: 30, left: 10 });
    const pts = r.lat.map((la, i) => screen(v, la, r.lon[i] as number));
    for (const p of pts) {
      expect(p.x).toBeGreaterThanOrEqual(10 - 1e-6);
      expect(p.x).toBeLessThanOrEqual(590 + 1e-6);
      expect(p.y).toBeGreaterThanOrEqual(10 - 1e-6);
      expect(p.y).toBeLessThanOrEqual(270 + 1e-6);
    }
    expect(Math.min(...pts.map((p) => p.y))).toBeCloseTo(10, 4);
    expect(Math.max(...pts.map((p) => p.y))).toBeCloseTo(270, 4);
  });
  it('fills the whole map area with tiles', () => {
    const tiles = tilesIn(fitView(r, 900, 200, none));
    expect(Math.min(...tiles.map((t) => t.left))).toBeLessThanOrEqual(0);
    expect(Math.max(...tiles.map((t) => t.left + t.width))).toBeGreaterThanOrEqual(900);
    expect(Math.min(...tiles.map((t) => t.top))).toBeLessThanOrEqual(0);
    expect(Math.max(...tiles.map((t) => t.top + t.height))).toBeGreaterThanOrEqual(200);
  });
});

describe('follow view', () => {
  it.each([
    [1200, 600],
    [360, 500],
  ])('covers about 5 km on its longer side (%i × %i)', (w, h) => {
    const v = followView(straight(0), 1000, w, h);
    const degLon = Math.max(w, h) / v.scale;
    const span = haversine(46, 7, 46, 7 + degLon * 360);
    expect(Math.abs(span - FOLLOW_SPAN_M)).toBeLessThan(50);
  });

  /** Where the rider is on the map at `d` m, as parts of its width and height */
  const rider = (route: Route, d: number, w = 900, h = 600) => {
    const c = coordsAt(route, d);
    const p = screen(followView(route, d, w, h), c.lat, c.lon);
    return { x: p.x / w, y: p.y / h };
  };

  it.each([
    ['east', 0, 1 / 3, 1 / 2],
    ['south', 90, 1 / 2, 1 / 3],
    ['west', 180, 2 / 3, 1 / 2],
    ['north', 270, 1 / 2, 2 / 3],
  ])('leaves two thirds of the map ahead, riding %s', (_, heading, x, y) => {
    const p = rider(straight(heading), 1000);
    expect(p.x).toBeCloseTo(x, 2);
    expect(p.y).toBeCloseTo(y, 2);
  });

  it('centres the rider at the end of the route', () => {
    const route = straight(0);
    expect(rider(route, route.length)).toEqual({ x: 0.5, y: 0.5 });
  });

  it('moves the rider smoothly through a turn back', () => {
    const out = straight(0, 101);
    const back = [...out.lon].reverse().slice(1);
    const route = {
      ...out,
      lat: [...out.lat, ...back.map(() => 46)],
      lon: [...out.lon, ...back],
      elevation: [...out.elevation, ...back.map(() => 0)],
      length: 2 * out.length,
    };
    let last = rider(route, 0);
    for (let d = 10; d <= route.length; d += 10) {
      const p = rider(route, d);
      expect(Math.abs(p.x - last.x)).toBeLessThan(0.02);
      last = p;
    }
    expect(rider(route, 7000).x).toBeCloseTo(2 / 3, 2);
  });
});

describe('tile selection', () => {
  // zoom 10: a tile is 256 px, the world 262144 px
  const at = (x: number, y: number, w = 256, h = 256): View => ({
    cx: x / 1024,
    cy: y / 1024,
    scale: 256 * 1024,
    w,
    h,
  });

  it('takes only the tiles in view, also exactly on tile edges', () => {
    expect(tilesIn(at(500.5, 300.5)).map((t) => t.key)).toEqual(['10/500/300']);
    expect(tilesIn(at(501, 301)).map((t) => t.key)).toEqual([
      '10/500/300',
      '10/501/300',
      '10/500/301',
      '10/501/301',
    ]);
  });
  it('adds no more than one ring for a margin', () => {
    expect(tilesIn(at(500.5, 300.5), 64)).toHaveLength(9);
  });
  it('leaves no seam between neighbours', () => {
    const tiles = tilesIn({ ...at(500.3, 300.7, 700, 500), scale: 256 * 1024 * 1.17 });
    for (const t of tiles) {
      const [z, x, y] = t.key.split('/').map(Number) as [number, number, number];
      const right = tiles.find((o) => o.key === `${z}/${x + 1}/${y}`);
      if (right) expect(right.left).toBe(t.left + t.width);
    }
  });
  it('wraps across the date line and stops at the poles', () => {
    const tiles = tilesIn(at(0, 0));
    expect(tiles.map((t) => t.url.split('org/')[1])).toEqual(['10/1023/0.png', '10/0/0.png']);
  });
  it('asks for nothing when the map is hidden', () => {
    expect(tilesIn(at(500, 300, 0, 0), 64)).toEqual([]);
  });
  it('picks the zoom for the size on screen, up to the highest of the source', () => {
    expect(zoomFor(256 * 1024)).toBe(10);
    expect(zoomFor(256 * 1024 * 1.5)).toBe(11);
    expect(zoomFor(256 * 2 ** 22)).toBe(TILE_SOURCE.maxZoom);
  });
});

describe('map background setting', () => {
  afterEach(() => localStorage.clear());
  it('is on by default, also for saved settings from before', () => {
    expect(loadSettings().mapBackground).toBe(true);
    localStorage.setItem('trainer-app.settings', JSON.stringify({ riderMass: 70 }));
    expect(loadSettings().mapBackground).toBe(true);
  });
  it('stays off once turned off', () => {
    localStorage.setItem('trainer-app.settings', JSON.stringify({ mapBackground: false }));
    expect(loadSettings().mapBackground).toBe(false);
  });
});
