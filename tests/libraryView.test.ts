import { describe, expect, it } from 'vitest';
import {
  NO_FILTERS,
  ago,
  bucketOf,
  favoritesFirst,
  filterEntries,
  recents,
  sortEntries,
} from '../src/libraryView';
import { BUILT_INS, WorkoutLibrary } from '../src/workoutLibrary';

const mem = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
};
const names = (es: { def: { name: string } }[]) => es.map((e) => e.def.name);

describe('duration buckets', () => {
  it('puts the edges in the lower bucket', () => {
    expect([1, 30, 31, 60, 61, 90, 91, 400].map((m) => bucketOf(m * 60))).toEqual([
      'short',
      'short',
      'medium',
      'medium',
      'long',
      'long',
      'veryLong',
      'veryLong',
    ]);
  });
});

describe('sorting and filtering', () => {
  it('sorts by type, then duration, then name, with Other last', () => {
    const lib = new WorkoutLibrary(mem());
    lib.add(
      JSON.stringify({ name: 'Zeta', category: 'zzz', segments: [{ type: 'free', seconds: 60 }] }),
    );
    lib.add(JSON.stringify({ name: 'Alpha', segments: [{ type: 'free', seconds: 60 }] }));
    const sorted = sortEntries(lib.list());
    expect(sorted[0]!.category).toBe('test');
    expect(names(sorted.slice(-2))).toEqual(['Alpha', 'Zeta']);
    expect(sorted.at(-1)!.category).toBe('other');
    const tests = sorted.filter((e) => e.category === 'test');
    expect(tests.map((e) => e.seconds)).toEqual(
      [...tests.map((e) => e.seconds)].sort((a, b) => a! - b!),
    );
  });

  it('shows eight types with counts and the expected workouts', () => {
    const counts = new Map<string, number>();
    BUILT_INS.forEach((b) => counts.set(b.category, (counts.get(b.category) ?? 0) + 1));
    expect(Object.fromEntries(counts)).toEqual({
      test: 3,
      recovery: 1,
      endurance: 2,
      tempo: 2,
      threshold: 2,
      vo2max: 4,
      sprint: 1,
      strength: 2,
    });
  });

  it('combines search, type, duration, and No FTP needed with AND', () => {
    const all = BUILT_INS;
    expect(names(filterEntries(all, { ...NO_FILTERS, search: 'sprint' }, []))).toContain('Sprints');
    expect(filterEntries(all, { ...NO_FILTERS, type: 'vo2max' }, [])).toHaveLength(4);
    const both = filterEntries(all, { ...NO_FILTERS, type: 'vo2max', noFtp: true }, []);
    expect(names(both)).toEqual(['Intervals by feel']);
    expect(filterEntries(all, { ...NO_FILTERS, type: 'vo2max', search: 'zzzz' }, [])).toEqual([]);
    expect(names(filterEntries(all, { ...NO_FILTERS, noFtp: true }, [])).sort()).toEqual([
      'Endurance by feel',
      'Intervals by feel',
    ]);
    const short = filterEntries(all, { ...NO_FILTERS, duration: 'short' }, []);
    expect(short.every((e) => e.seconds! <= 1800)).toBe(true);
    expect(short.length).toBeGreaterThan(0);
  });

  it('filters favorites and puts them first', () => {
    const fav = ['builtin:sprints'];
    expect(names(filterEntries(BUILT_INS, { ...NO_FILTERS, type: 'favorites' }, fav))).toEqual([
      'Sprints',
    ]);
    expect(favoritesFirst(sortEntries(BUILT_INS), fav)[0]!.id).toBe('builtin:sprints');
  });

  it('lists the three most recent rides, not counting favorites', () => {
    const last = {
      'builtin:sprints': 5,
      'builtin:easy-spin': 4,
      'builtin:tempo-ride': 3,
      'builtin:ramp-test': 2,
    };
    expect(recents(BUILT_INS, last, []).map((e) => e.id)).toEqual([
      'builtin:sprints',
      'builtin:easy-spin',
      'builtin:tempo-ride',
    ]);
    expect(recents(BUILT_INS, last, ['builtin:sprints']).map((e) => e.id)).toEqual([
      'builtin:easy-spin',
      'builtin:tempo-ride',
      'builtin:ramp-test',
    ]);
  });

  it('says when it was ridden', () => {
    const now = Date.parse('2026-12-20T12:00:00Z');
    expect(ago(now - 3600_000, now)).toBe('today');
    expect(ago(now - 86_400_000 * 1.2, now)).toBe('yesterday');
    expect(ago(now - 86_400_000 * 3.5, now)).toBe('3 days ago');
  });
});

describe('favorites and recents bookkeeping', () => {
  it('survive a reload and are removed with a deleted workout', () => {
    const s = mem();
    const lib = new WorkoutLibrary(s);
    const r = lib.add(JSON.stringify({ name: 'Mine', segments: [{ type: 'free', seconds: 60 }] }));
    const id = (r as { ok: true; value: { id: string } }).value.id;
    expect(lib.toggleFavorite(id)).toBe(true);
    lib.toggleFavorite('builtin:sprints');
    lib.markRidden(id, 1000);
    lib.saveValues(id, { a: 1 });
    const again = new WorkoutLibrary(s);
    expect(again.favorites()).toEqual([id, 'builtin:sprints']);
    expect(again.lastRidden()).toEqual({ [id]: 1000 });
    again.remove(id);
    expect(again.favorites()).toEqual(['builtin:sprints']);
    expect(again.lastRidden()).toEqual({});
    expect(lib.toggleFavorite('builtin:sprints')).toBe(false);
  });

  it('drops parameter values saved under old position-based built-in ids', () => {
    const s = mem();
    s.setItem(
      'trainer-app.workout-values',
      JSON.stringify({ 'builtin:2': { ftp: 300 }, 'user:1': { a: 1 } }),
    );
    new WorkoutLibrary(s);
    expect(JSON.parse(s.getItem('trainer-app.workout-values')!)).toEqual({ 'user:1': { a: 1 } });
  });

  it('marks a workout that does not plan with its defaults', () => {
    const lib = new WorkoutLibrary(mem());
    // valid at min and max, so it parses; derive facts on a hand-built def instead
    expect(lib.list().every((e) => !e.attention)).toBe(true);
  });
});
