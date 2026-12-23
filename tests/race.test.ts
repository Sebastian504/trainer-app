import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import {
  advanceRace,
  courseOf,
  formatRaceTime,
  gapLabel,
  ghostGap,
  ghostPosition,
  headline,
  newRace,
  sinceStart,
  rankEntries,
  rankOf,
  whyNotCounted,
  type RaceEntry,
} from '../src/race';
import { IdbRaceStore, MemoryRaceStore, type RaceStore } from '../src/raceStore';
import { routeFromFile, serializeRoute, parseRouteText, type Route } from '../src/route';
import type { RideRoute } from '../src/types';

const file = (o: Record<string, unknown> = {}) => ({
  format: 'trainer-app-route',
  version: 1,
  name: 'Road',
  step: 25,
  elevation: Array.from({ length: 41 }, (_, i) => 500 + i),
  lat: Array.from({ length: 41 }, (_, i) => 47 + i * 0.000225),
  lon: Array.from({ length: 41 }, () => 8),
  ...o,
});
const route = (o: Record<string, unknown> = {}): Route => {
  const r = routeFromFile(file(o));
  if (!r.ok) throw new Error(r.error);
  return r.value.route;
};

const entry = (id: string, seconds: number, o: Partial<RaceEntry> = {}): RaceEntry => ({
  id,
  course: 'c',
  model: 1,
  date: Number(id.replace(/\D/g, '')) || 0,
  seconds,
  trainers: [],
  riderMass: 75,
  bikeMass: 10,
  cda: 0.32,
  crr: 0.004,
  trace: [],
  ...o,
});

describe('course (FR-25.1)', () => {
  it('is the same for the same file imported twice, whatever its name', () => {
    const text = serializeRoute(route());
    const twice = parseRouteText(text);
    expect(twice.ok && courseOf(twice.value.route)).toBe(courseOf(route()));
    expect(courseOf(route({ name: 'Other' }))).toBe(courseOf(route()));
  });

  it('differs for another wind, elevation, path, or step', () => {
    const others = [
      route({ wind: { from: 90, speed: 3 } }),
      route({ wind: { from: 91, speed: 3 } }),
      route({ elevation: file().elevation.map((e, i) => (i === 20 ? e + 0.1 : e)) }),
      route({ lon: file().lon.map((l, i) => (i === 20 ? l + 0.00001 : l)) }),
      route({ step: 26 }),
    ];
    const all = [route(), ...others].map(courseOf);
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('race clock (FR-25.2)', () => {
  const T = 1_000_000;

  it('starts at Start and ends where the rider crosses the end, to 0.1 s', () => {
    const p = newRace('c', T + 5000);
    const at = (s: number, from: number, to: number) =>
      advanceRace(p, { now: T + s * 1000, from, to, seconds: 1, length: 25 });
    at(6, 0, 10);
    at(7, 10, 20);
    // 5 of the 8 m of this second are still on the route
    expect(at(8, 20, 28)).toBe(true);
    expect(p.seconds).toBe(2.6);
    expect(p.trace).toEqual([0, 10, 20]);
    expect(sinceStart(p, T + 60_000)).toBe(55);
  });

  it('counts time that was not ridden, with the rider where they stopped', () => {
    const p = newRace('c', T);
    advanceRace(p, { now: T + 1000, from: 0, to: 10, seconds: 1, length: 1000 });
    advanceRace(p, { now: T + 64_000, from: 10, to: 20, seconds: 1, length: 1000 });
    expect(sinceStart(p, T + 64_000)).toBe(64);
    expect(p.trace).toHaveLength(65);
    expect(p.trace.slice(1, 63).every((m) => m === 10)).toBe(true);
    expect(p.trace.at(-1)).toBe(20);
  });

  it('averages power over the time ridden while moving, and heart rate over the time ridden', () => {
    const p = newRace('c', T);
    const a = { length: 1000, seconds: 1 };
    advanceRace(p, { ...a, now: T + 1000, from: 0, to: 5, power: 200, heartRate: 100 });
    advanceRace(p, { ...a, now: T + 2000, from: 5, to: 5, power: 0, heartRate: 120 });
    expect([p.joules / p.powerS, p.beats / p.heartS]).toEqual([200, 110]);
  });
});

describe('eligibility (FR-25.3)', () => {
  const rr = (o: Partial<RideRoute> = {}, seconds: number | undefined = 100): RideRoute => ({
    file: file() as RideRoute['file'],
    difficulty: 100,
    race: { ...newRace('c', 0), seconds },
    ...o,
  });

  it('counts a finished ride, and says why another does not', () => {
    expect(whyNotCounted(rr())).toBeUndefined();
    expect(whyNotCounted(rr({ eased: true }))).toMatch(/difficulty/);
    expect(whyNotCounted(rr({ difficulty: 95 }))).toMatch(/difficulty/);
    expect(whyNotCounted(rr({ skipped: 100 }))).toMatch(/skipped/);
    expect(whyNotCounted(rr({ race: newRace('c', 0) }))).toMatch(/end of the route/);
    expect(whyNotCounted(rr({ race: undefined }))).toMatch(/clock/);
  });
});

describe('ranking', () => {
  it('orders by time, then the older first, apart from earlier speed models', () => {
    const list = [
      entry('r3', 100),
      entry('r1', 101),
      entry('r2', 100),
      entry('r4', 90, { model: 0 }),
    ];
    const { ranked, earlier } = rankEntries(list, 1);
    expect(ranked.map((e) => e.id)).toEqual(['r2', 'r3', 'r1']);
    expect(earlier.map((e) => e.id)).toEqual(['r4']);
  });

  it('names the place', () => {
    const list = Array.from({ length: 10 }, (_, i) => entry(`r${i}`, 100 + i));
    expect(rankOf(list, entry('r99', 200))).toBe(11);
    expect(headline(list, entry('r99', 200))).toBe('11th: not in the top 10, so not kept');
    expect(headline(list, list[2]!)).toBe('3rd of 10');
    expect(headline([entry('r1', 100), entry('r2', 124)], entry('r1', 100))).toBe(
      'New best, 24 s faster',
    );
    expect(headline([], entry('r1', 100))).toMatch(/first time/);
  });

  it('formats times', () => {
    expect(formatRaceTime(2537.3)).toBe('42:17.3');
    expect(formatRaceTime(3725)).toBe('1:02:05.0');
    expect(formatRaceTime(59.96)).toBe('1:00.0');
  });
});

describe.each<[string, () => RaceStore]>([
  ['memory', () => new MemoryRaceStore()],
  ['IndexedDB', () => new IdbRaceStore('races', new IDBFactory())],
])('the %s store (FR-25.4)', (_, make) => {
  it('keeps the 10 best of each course, and deletes', async () => {
    const store = make();
    for (let i = 0; i < 11; i++) await store.add(entry(`r${i}`, 100 + i));
    await store.add(entry('r50', 500, { course: 'other' }));
    let list = await store.list('c');
    expect(list).toHaveLength(10);
    expect(list.some((e) => e.id === 'r10')).toBe(false);
    await store.delete('r0');
    list = await store.list('c');
    expect(rankEntries(list).ranked[0]!.id).toBe('r1');
    expect(await store.list('other')).toHaveLength(1);
  });
});

describe('ghost (FR-25.6)', () => {
  // 10 m/s, a pause of 2 s at 20 m, then on to the end at 45 m after 6.5 s
  const g = entry('r1', 6.5, { trace: [0, 10, 20, 20, 20, 30, 40] });

  it('replays the ride, waiting at the start and at the end', () => {
    expect(ghostPosition(g, 0, 45)).toBe(0);
    expect(ghostPosition(g, 1.5, 45)).toBe(15);
    expect(ghostPosition(g, 3, 45)).toBe(20);
    expect(ghostPosition(g, 6.25, 45)).toBe(42.5);
    expect(ghostPosition(g, 60, 45)).toBe(45);
  });

  it('gives the gap at the same position', () => {
    expect(ghostGap(g, 1, 15, 45)).toBe(-0.5); // ahead
    expect(ghostGap(g, 4, 15, 45)).toBe(2.5); // behind
    expect(ghostGap(g, 0, 0, 45)).toBe(0);
    expect(ghostGap(g, 6, 45, 45)).toBe(-0.5);
    expect(ghostGap(g, 9, 42.5, 45)).toBe(2.75);
  });

  it('writes and reads the gap', () => {
    expect(gapLabel(-8)).toEqual({ text: '−8 s', spoken: '8 seconds ahead', side: -1 });
    expect(gapLabel(12).text).toBe('+12 s');
    expect(gapLabel(75).text).toBe('+75 s');
    expect(gapLabel(130).text).toBe('+2:10');
    expect(gapLabel(0.2).side).toBe(0);
  });
});
