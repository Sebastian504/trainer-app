/** The map behind a route (FR-20): Web Mercator, the view, and the tiles it needs. Pure. */
import type { Route } from './route';

/** The one place that names the map source */
export const TILE_SOURCE = {
  url: (z: number, x: number, y: number) =>
    // the same tile always comes from the same host, so the browser's cache is hit
    `https://${'abc'[(x + y) % 3]}.tile.opentopomap.org/${z}/${x}/${y}.png`,
  maxZoom: 17,
  attribution: [
    {
      text: '© OpenStreetMap contributors, SRTM',
      href: 'https://www.openstreetmap.org/copyright',
    },
    { text: '© OpenTopoMap (CC-BY-SA)', href: 'https://opentopomap.org' },
  ],
};

export const TILE_SIZE = 256;
/** Ground covered by the longer side of the follow view (FR-20.3), metres */
export const FOLLOW_SPAN_M = 5000;
const EQUATOR_M = 40_075_016.686;

/** A position in the world square: 0 to 1, from the west and from the north */
export function project(lat: number, lon: number): { x: number; y: number } {
  const rad = (Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180;
  return {
    x: (lon + 180) / 360,
    y: (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2,
  };
}

export interface View {
  /** World position in the middle of the map */
  cx: number;
  cy: number;
  /** CSS pixels per world width */
  scale: number;
  /** Size of the map, CSS pixels */
  w: number;
  h: number;
}

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** The whole route, as large as fits inside the insets (FR-20.2) */
export function fitView(route: Route, w: number, h: number, inset: Insets): View {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < route.lat.length; i++) {
    const p = project(route.lat[i] as number, route.lon[i] as number);
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  const innerW = Math.max(1, w - inset.left - inset.right);
  const innerH = Math.max(1, h - inset.top - inset.bottom);
  const scale = Math.min(
    innerW / Math.max(maxX - minX, 1e-9),
    innerH / Math.max(maxY - minY, 1e-9),
    TILE_SIZE * 2 ** TILE_SOURCE.maxZoom,
  );
  return {
    cx: (minX + maxX) / 2 + (inset.right - inset.left) / 2 / scale,
    cy: (minY + maxY) / 2 + (inset.bottom - inset.top) / 2 / scale,
    scale,
    w,
    h,
  };
}

/**
 * Centred on the rider, the longer side covering FOLLOW_SPAN_M (FR-20.3). The ground scale is taken
 * at the route's start, so that it does not change while riding.
 */
export function followView(
  route: Route,
  here: { lat: number; lon: number },
  w: number,
  h: number,
): View {
  const lat0 = ((route.lat[0] as number) * Math.PI) / 180;
  const scale = (Math.max(w, h) * EQUATOR_M * Math.cos(lat0)) / FOLLOW_SPAN_M;
  const c = project(here.lat, here.lon);
  return { cx: c.x, cy: c.y, scale, w, h };
}

export interface Tile {
  key: string;
  url: string;
  /** Place on the map, whole CSS pixels, so that neighbours leave no seam */
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The zoom level whose tiles are closest to their own size on screen (FR-20.9) */
export function zoomFor(scale: number): number {
  const z = Math.round(Math.log2(scale / TILE_SIZE));
  return Math.max(0, Math.min(TILE_SOURCE.maxZoom, z));
}

/** The tiles that show in the view, or come within `margin` pixels of it */
export function tilesIn(v: View, margin = 0): Tile[] {
  if (v.w <= 0 || v.h <= 0) return [];
  const z = zoomFor(v.scale);
  const n = 2 ** z;
  const originX = v.w / 2 - v.cx * v.scale;
  const originY = v.h / 2 - v.cy * v.scale;
  const first = (origin: number) => Math.floor(((-margin - origin) / v.scale) * n);
  const last = (origin: number, size: number) =>
    Math.ceil(((size + margin - origin) / v.scale) * n) - 1;
  const at = (origin: number, i: number) => Math.round(origin + (i / n) * v.scale);
  const out: Tile[] = [];
  for (let y = Math.max(0, first(originY)); y <= Math.min(n - 1, last(originY, v.h)); y++) {
    for (let x = first(originX); x <= last(originX, v.w); x++) {
      const wrapped = ((x % n) + n) % n;
      const left = at(originX, x);
      const top = at(originY, y);
      out.push({
        key: `${z}/${x}/${y}`,
        url: TILE_SOURCE.url(z, wrapped, y),
        left,
        top,
        width: at(originX, x + 1) - left,
        height: at(originY, y + 1) - top,
      });
    }
  }
  return out;
}
