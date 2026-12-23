import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { historyFigures, historyGraph, MAX_POINTS, onPlan, thin } from '../src/historyCard';
import { HISTORY_LIMIT, IdbStore, MemoryStore, type RideStore } from '../src/storage';
import type { Ride, Sample } from '../src/types';
import { expandWorkout, parseWorkout, resolveWorkout } from '../src/workout';
import { DEFAULT_ZONES, ZONE_COLORS } from '../src/zones';

const samples = (n: number, make: (i: number) => Partial<Sample> = () => ({})): Sample[] =>
  Array.from({ length: n }, (_, i) => ({
    t: i * 1000,
    power: 200,
    speed: 6,
    distance: i * 6,
    gear: 12,
    gradient: 0.02,
    ...make(i),
  }));

const ride = (over: Partial<Ride> = {}): Ride => ({
  id: 'r',
  startedAt: 0,
  samples: samples(600),
  events: [
    { t: 0, type: 'start' },
    { t: 600_000, type: 'stop' },
  ],
  status: 'stopped',
  ...over,
});

const parsed = parseWorkout({
  name: 'Two steps',
  segments: [
    { type: 'steady', name: 'A', seconds: 60, watts: 100 },
    { type: 'steady', name: 'B', seconds: 60, watts: 200 },
  ],
});
if (!parsed.ok) throw new Error(parsed.error);
const result = resolveWorkout(parsed.value, {});
if (!result.ok) throw new Error(result.error);
const resolved = result.value;
const steps = expandWorkout(resolved);
const workout = (skips: number[] = []) => ({ resolved, values: {}, skips });

describe('history figures', () => {
  it('shows ascent for a route and TSS for a workout, with the FTP of the day', () => {
    const labels = (r: Ride) => historyFigures(r, 250).map((f) => f.label);
    expect(labels(ride())).toEqual(['Time', 'Distance km', 'Avg power W', 'Norm. power W']);
    expect(labels(ride({ workout: workout() }))).toContain('TSS');
    const zones = { ...DEFAULT_ZONES, ftp: 200 };
    const tss = historyFigures(ride({ workout: workout(), zones }), 400).at(-1);
    expect(tss).toEqual({ label: 'TSS', value: '17' }); // 10 min at FTP
  });
});

describe('thinning', () => {
  it('draws at most MAX_POINTS, and a dropout is a gap, not 0', () => {
    const points = thin(
      samples(3600, (i) => (i >= 1200 && i < 2400 ? { power: undefined } : {})).map((s, i) => ({
        x: i,
        power: s.power,
      })),
      3600,
    );
    expect(points).toHaveLength(MAX_POINTS);
    expect(points[150]).toEqual({ x: points[150]!.x });
    expect(points.every((p) => p.y === undefined || p.y === 200)).toBe(true);
  });

  it('keeps a short route without false gaps', () => {
    const points = thin(
      [0, 100, 200].map((x) => ({ x, power: 150 })),
      200,
    );
    expect(points.map((p) => p.y)).toEqual([150, 150, 150]);
  });
});

describe('power on the plan', () => {
  it('leaves the rest of a skipped step empty and drops riding after the end', () => {
    const placed = onPlan(samples(200), steps, [20]);
    const xs = placed.map((p) => p.x);
    expect(xs.slice(18, 22)).toEqual([18, 19, 60, 61]);
    expect(xs.at(-1)).toBe(119);
    const gap = thin(placed, 120, true)[30]!;
    expect(gap.y).toBeUndefined();
  });
});

describe('history graph', () => {
  it('colours a free ride by the zones of its day', () => {
    const svg = historyGraph(ride({ zones: { ...DEFAULT_ZONES, ftp: 200 } }))!;
    expect(svg).toContain(ZONE_COLORS[3]);
    expect(historyGraph(ride())).toContain('#4ade80');
    expect(historyGraph(ride({ samples: samples(600, () => ({ power: undefined })) }))).toBe(
      undefined,
    );
  });

  it('draws the power over the plan and over the profile', () => {
    const w = historyGraph(ride({ workout: workout() }))!;
    expect(w).toContain('data-step="1"');
    expect(w).toContain('class="power"');
    const route = { file: { name: 'Hill' }, difficulty: 100 } as Ride['route'];
    const r = historyGraph(ride({ route, samples: samples(600, (i) => ({ altitude: i / 10 })) }))!;
    expect(r).toContain('class="power"');
    expect(r).not.toContain('<rect');
  });
});

describe.each<[string, () => RideStore]>([
  ['MemoryStore', () => new MemoryStore()],
  ['IdbStore', () => new IdbStore(new IDBFactory())],
])('%s history', (_, make) => {
  it('keeps the newest rides up to the limit and deletes one', async () => {
    const store = make();
    for (let i = 0; i <= HISTORY_LIMIT; i++)
      await store.addToHistory(ride({ id: `r${i}`, startedAt: i, samples: [] }));
    let list = await store.listHistory();
    expect(list).toHaveLength(30);
    expect(list.map((r) => r.id)).not.toContain('r0');
    await store.deleteFromHistory('r5');
    list = await store.listHistory();
    expect(list).toHaveLength(29);
    expect(list.map((r) => r.id)).not.toContain('r5');
  });
});
