/** Filtering, sorting, and recents of the route library (FR-15.7, FR-15.8, FR-15.10). Pure. */
import { displayMinutes, type RouteFacts } from './routeFacts';

export interface RouteItem extends RouteFacts {
  /** `builtin:<name>` or `user:<n>` */
  id: string;
  name: string;
  builtIn: boolean;
  /** Estimated moving time at the chosen effort; undefined without an FTP */
  seconds?: number;
}

export type Range = 'a' | 'b' | 'c' | 'd';

/** Upper edges of the first three ranges; the upper edge belongs to the lower range */
interface Buckets {
  edges: [number, number, number];
  labels: Record<Range, string>;
}

export const LENGTH_BUCKETS: Buckets = {
  edges: [10, 20, 40],
  labels: { a: 'Up to 10 km', b: '10 to 20 km', c: '20 to 40 km', d: 'Over 40 km' },
};
export const CLIMB_BUCKETS: Buckets = {
  edges: [300, 700, 1200],
  labels: { a: 'Up to 300 m', b: '300 to 700 m', c: '700 to 1200 m', d: 'Over 1200 m' },
};
export const TIME_BUCKETS: Buckets = {
  edges: [30, 60, 120],
  labels: { a: 'Up to 30 min', b: '30 to 60 min', c: '1 to 2 h', d: 'Over 2 h' },
};
export const RANGES: Range[] = ['a', 'b', 'c', 'd'];

export function rangeOf(value: number, b: Buckets): Range {
  if (value <= b.edges[0]) return 'a';
  if (value <= b.edges[1]) return 'b';
  if (value <= b.edges[2]) return 'c';
  return 'd';
}

export const lengthRange = (r: Pick<RouteItem, 'length'>) =>
  rangeOf(r.length / 1000, LENGTH_BUCKETS);
export const climbRange = (r: Pick<RouteItem, 'ascent'>) => rangeOf(r.ascent, CLIMB_BUCKETS);
/** The time as shown, in whole minutes, so a row never sits in a range its time does not name */
export const timeRange = (r: Pick<RouteItem, 'seconds'>): Range | undefined =>
  r.seconds === undefined ? undefined : rangeOf(displayMinutes(r.seconds), TIME_BUCKETS);

export interface RouteFilters {
  search: string;
  favorites: boolean;
  length?: Range;
  climb?: Range;
  time?: Range;
}

export const NO_ROUTE_FILTERS: RouteFilters = { search: '', favorites: false };

export const routeFiltersActive = (f: RouteFilters): boolean =>
  !!f.search.trim() || f.favorites || !!f.length || !!f.climb || !!f.time;

export type RouteSort = 'name' | 'length' | 'ascent' | 'steepness' | 'time';
export const ROUTE_SORTS: { id: RouteSort; label: string }[] = [
  { id: 'name', label: 'Name' },
  { id: 'length', label: 'Length' },
  { id: 'ascent', label: 'Ascent' },
  { id: 'steepness', label: 'Steepness' },
  { id: 'time', label: 'Time' },
];

/** All filters combine with AND. `skip` leaves one dropdown out, for the counts in its list. */
export function filterRoutes(
  items: readonly RouteItem[],
  f: RouteFilters,
  favorites: readonly string[],
  skip?: 'length' | 'climb' | 'time',
): RouteItem[] {
  const q = f.search.trim().toLowerCase();
  return items.filter((r) => {
    if (q && !r.name.toLowerCase().includes(q)) return false;
    if (f.favorites && !favorites.includes(r.id)) return false;
    if (skip !== 'length' && f.length && lengthRange(r) !== f.length) return false;
    if (skip !== 'climb' && f.climb && climbRange(r) !== f.climb) return false;
    if (skip !== 'time' && f.time && timeRange(r) !== f.time) return false;
    return true;
  });
}

const byName = (a: RouteItem, b: RouteItem) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || a.id.localeCompare(b.id);

/** Favorites first in every order, ties by name; a stable sort of a copy */
export function sortRoutes(
  items: readonly RouteItem[],
  sort: RouteSort,
  favorites: readonly string[],
): RouteItem[] {
  const key = (r: RouteItem): number => {
    switch (sort) {
      case 'length':
        return r.length;
      case 'ascent':
        return r.ascent;
      case 'steepness':
        return -r.gradient;
      case 'time':
        return r.seconds ?? Infinity;
      default:
        return 0;
    }
  };
  const fav = (r: RouteItem) => (favorites.includes(r.id) ? 0 : 1);
  return [...items].sort((a, b) => {
    const k = key(a) - key(b);
    return fav(a) - fav(b) || (Number.isNaN(k) ? 0 : k) || byName(a, b);
  });
}

/** Up to `n` routes ridden most recently, not counting favorites */
export function recentRoutes(
  items: readonly RouteItem[],
  lastRidden: Record<string, number>,
  favorites: readonly string[],
  n = 3,
): RouteItem[] {
  return items
    .filter((r) => lastRidden[r.id] !== undefined && !favorites.includes(r.id))
    .sort((a, b) => (lastRidden[b.id] as number) - (lastRidden[a.id] as number))
    .slice(0, n);
}
