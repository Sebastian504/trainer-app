/** Filtering, sorting, and grouping of the workout library (FR-13.15, FR-13.17). Pure. */
import { CATEGORIES } from './workout';
import type { LibraryEntry } from './workoutLibrary';

export type TypeFilter = 'all' | 'favorites' | (typeof CATEGORIES)[number]['id'] | 'other';
export type DurationBucket = 'short' | 'medium' | 'long' | 'veryLong';

export const DURATION_BUCKETS: { id: DurationBucket; label: string }[] = [
  { id: 'short', label: 'Up to 30 min' },
  { id: 'medium', label: '30 to 60 min' },
  { id: 'long', label: '60 to 90 min' },
  { id: 'veryLong', label: 'Over 90 min' },
];

/** Up to 30 min, 30 to 60 min, 60 to 90 min, over 90 min. The upper edge belongs to the lower bucket. */
export function bucketOf(seconds: number): DurationBucket {
  const m = seconds / 60;
  if (m <= 30) return 'short';
  if (m <= 60) return 'medium';
  if (m <= 90) return 'long';
  return 'veryLong';
}

export interface Filters {
  search: string;
  type: TypeFilter;
  duration?: DurationBucket;
  noFtp: boolean;
}

export const NO_FILTERS: Filters = { search: '', type: 'all', noFtp: false };

export const filtersActive = (f: Filters): boolean =>
  !!f.search.trim() || f.type !== 'all' || !!f.duration || f.noFtp;

const typeOrder = (e: LibraryEntry) => {
  const i = CATEGORIES.findIndex((c) => c.id === e.category);
  return i < 0 ? CATEGORIES.length : i;
};

export const typeLabel = (e: Pick<LibraryEntry, 'category'>): string =>
  CATEGORIES.find((c) => c.id === e.category)?.label ?? 'Other';

/** By type in display order (Other last), then duration ascending, then name */
export function sortEntries(entries: readonly LibraryEntry[]): LibraryEntry[] {
  return [...entries].sort(
    (a, b) =>
      typeOrder(a) - typeOrder(b) ||
      (a.seconds ?? Infinity) - (b.seconds ?? Infinity) ||
      a.def.name.localeCompare(b.def.name),
  );
}

/** All filters combine with AND. `skipType` leaves the type out, for the counts on the type chips. */
export function filterEntries(
  entries: readonly LibraryEntry[],
  f: Filters,
  favorites: readonly string[],
  skipType = false,
): LibraryEntry[] {
  const q = f.search.trim().toLowerCase();
  return entries.filter((e) => {
    if (q && !`${e.def.name} ${e.def.description ?? ''}`.toLowerCase().includes(q)) return false;
    if (!skipType) {
      if (f.type === 'favorites' && !favorites.includes(e.id)) return false;
      if (f.type !== 'all' && f.type !== 'favorites' && f.type !== e.category) return false;
    }
    if (f.duration && (e.seconds === undefined || bucketOf(e.seconds) !== f.duration)) return false;
    if (f.noFtp && e.needsNumbers) return false;
    return true;
  });
}

/** Favorites first, each group keeping its order */
export function favoritesFirst(
  entries: readonly LibraryEntry[],
  favorites: readonly string[],
): LibraryEntry[] {
  return [
    ...entries.filter((e) => favorites.includes(e.id)),
    ...entries.filter((e) => !favorites.includes(e.id)),
  ];
}

/** Up to `n` workouts ridden most recently, not counting favorites */
export function recents(
  entries: readonly LibraryEntry[],
  lastRidden: Record<string, number>,
  favorites: readonly string[],
  n = 3,
): LibraryEntry[] {
  return entries
    .filter((e) => lastRidden[e.id] !== undefined && !favorites.includes(e.id))
    .sort((a, b) => (lastRidden[b.id] as number) - (lastRidden[a.id] as number))
    .slice(0, n);
}

export function ago(then: number, now: number): string {
  const days = Math.floor((now - then) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return `${days} days ago`;
}
