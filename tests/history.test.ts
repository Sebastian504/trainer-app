import { describe, expect, it } from 'vitest';
import { HISTORY_S, HistoryBuffer } from '../src/history';
import type { Live } from '../src/state';
import type { Sample } from '../src/types';

const T0 = Date.UTC(2026, 11, 19, 10, 0, 0);
const live = (o: Partial<Live> = {}): Live => ({
  distance: 0,
  gear: 12,
  ratio: 2,
  gradient: 0,
  ...o,
});

describe('HistoryBuffer', () => {
  it('stores one point per second with the five values', () => {
    const h = new HistoryBuffer();
    h.tick(T0, live({ power: 200, power3s: 190, cadence: 90, heartRate: 140, speed: 8 }));
    h.tick(T0 + 1000, live({ power: 210 }));
    expect(h.points).toHaveLength(2);
    expect(h.points[0]).toEqual({
      t: T0,
      power: 200,
      power3s: 190,
      cadence: 90,
      heartRate: 140,
      speed: 8,
    });
  });

  it('keeps missing values missing, never 0 and never copied from before', () => {
    const h = new HistoryBuffer();
    h.tick(T0, live({ power: 200, heartRate: 140 }));
    h.tick(T0 + 1000, live({ power: 0 }));
    expect(h.points[1]?.power).toBe(0);
    expect(h.points[1]?.heartRate).toBeUndefined();
    expect(h.points[1]?.cadence).toBeUndefined();
  });

  it('records no point without a snapshot, but time still moves', () => {
    const h = new HistoryBuffer();
    h.tick(T0, live({ power: 100 }));
    const v = h.version;
    h.tick(T0 + 1000);
    h.tick(T0 + 2000);
    h.tick(T0 + 3000, live({ power: 100 }));
    expect(h.points.map((p) => p.t)).toEqual([T0, T0 + 3000]);
    expect(h.now).toBe(T0 + 3000);
    expect(h.version).toBe(v + 3);
  });

  it('ignores a second tick within the same second', () => {
    const h = new HistoryBuffer();
    h.tick(T0, live({ power: 1 }));
    h.tick(T0 + 200, live({ power: 2 }));
    expect(h.points).toHaveLength(1);
  });

  it('holds at most 10 minutes, at most 600 points', () => {
    const h = new HistoryBuffer();
    for (let i = 0; i < 1000; i++) h.tick(T0 + i * 1000, live({ power: i }));
    expect(h.points).toHaveLength(HISTORY_S);
    expect(h.points[0]?.power).toBe(400);
    expect(h.points.at(-1)?.power).toBe(999);
  });

  it('drops old points even when no new ones arrive', () => {
    const h = new HistoryBuffer();
    h.tick(T0, live({ power: 1 }));
    h.tick(T0 + HISTORY_S * 1000);
    expect(h.points).toHaveLength(0);
  });
});

describe('HistoryBuffer.seed', () => {
  const sample = (i: number, o: Partial<Sample> = {}): Sample => ({
    t: T0 + i * 1000,
    distance: 0,
    gear: 12,
    gradient: 0,
    ...o,
  });

  it('seeds from samples inside the window and leaves the time away as a gap', () => {
    const samples = Array.from({ length: 900 }, (_, i) => sample(i, { power: 100, speed: 5 }));
    const h = new HistoryBuffer();
    h.seed(samples, T0 + 959_000);
    // samples 360..899 fall within 600 s of now (age 599..60)
    expect(h.points).toHaveLength(540);
    expect(h.points[0]?.t).toBe(T0 + 360_000);
    expect(h.points.at(-1)?.t).toBe(T0 + 899_000);
    expect(h.now).toBe(T0 + 959_000);
  });

  it('recomputes 3 s power from the samples, skipping missing power', () => {
    const samples = [
      sample(0, { power: 100 }),
      sample(1, { power: 200 }),
      sample(2, { power: undefined }),
      sample(3, { power: 300 }),
      sample(10, { power: undefined }),
    ];
    const h = new HistoryBuffer();
    h.seed(samples, T0 + 10_000);
    expect(h.points.map((p) => p.power3s)).toEqual([100, 150, 150, 250, undefined]);
  });

  it('starts empty without samples', () => {
    const h = new HistoryBuffer();
    h.seed([], T0);
    expect(h.points).toEqual([]);
  });
});
