import { beforeEach, describe, expect, it } from 'vitest';
import { layoutFields, takeFields, tileMetrics } from '../src/fieldLayout';
import {
  defaultFields,
  FIELDS,
  normalizeFields,
  visibleFields,
  type Available,
} from '../src/fields';
import { totals } from '../src/fit';
import type { HistoryPoint } from '../src/history';
import {
  freeOutlook,
  HOLD_MS,
  kcal,
  rest,
  RideFigures,
  rolling,
  routeOutlook,
  Steady,
  wbalStep,
  workoutOutlook,
} from '../src/rideFigures';
import { normalizedPower } from '../src/rideSummary';
import { loadSettings } from '../src/settings';
import type { Ride, Sample } from '../src/types';
import type { Step } from '../src/workout';

const sample = (i: number, over: Partial<Sample> = {}): Sample => ({
  t: (i + 1) * 1000,
  distance: (i + 1) * 5,
  gear: 12,
  gradient: 0,
  ...over,
});

const ride = (samples: Sample[], over: Partial<Ride> = {}): Ride => ({
  id: 'r',
  startedAt: 0,
  samples,
  events: [{ t: 0, type: 'start' }],
  status: 'running',
  ...over,
});

const model = { cp: 200, wprime: 20_000 };

const none: Available = {
  seen: new Set(),
  route: false,
  workout: false,
  ftp: false,
  cp: false,
  wprime: false,
};

describe('the field list (FR-21.7, FR-21.8, FR-21.13)', () => {
  beforeEach(() => localStorage.clear());

  it('has every field once, with the old seven first and switched on', () => {
    const d = defaultFields();
    expect(d.map((p) => p.id).sort()).toEqual(FIELDS.map((f) => f.id).sort());
    expect(d.slice(0, 7).map((p) => p.id)).toEqual([
      'power.now',
      'power.3s',
      'cadence.now',
      'hr.now',
      'speed.now',
      'distance',
      'time',
    ]);
    expect(d.filter((p) => p.on)).toHaveLength(14);
  });

  it('keeps the order of a stored list, drops the unknown, and appends the new switched off', () => {
    const list = normalizeFields([
      { id: 'time', on: true },
      { id: 'gone', on: true },
      { id: 'time', on: false },
      { id: 'power.now', on: false },
    ]);
    expect(list.slice(0, 2)).toEqual([
      { id: 'time', on: true },
      { id: 'power.now', on: true },
    ]);
    expect(list).toHaveLength(FIELDS.length);
    expect(list.slice(2).every((p) => !p.on)).toBe(true);
  });

  it('loads settings from before the fields', () => {
    localStorage.setItem('trainer-app.settings', JSON.stringify({ riderMass: 80 }));
    const s = loadSettings();
    expect(s.fields).toEqual(defaultFields());
    expect(s.fieldSize).toBe('medium');
    expect(s.hideEmptyFields).toBe(true);
    expect(s.riderMass).toBe(80);
  });

  it('hides what has no data, but never power, and route fields only off a route', () => {
    const list = defaultFields();
    expect(visibleFields(list, none, true)).toEqual(['power.now', 'time']);
    const some = { ...none, seen: new Set(['power', 'cadence', 'speed'] as const) };
    const shown = visibleFields(list, some, true);
    expect(shown).toContain('cadence.ride');
    expect(shown).not.toContain('hr.now');
    expect(shown).not.toContain('wbal');
    const all = visibleFields(list, none, false);
    expect(all).toContain('hr.now');
    expect(all).toContain('wbal');
    expect(all).not.toContain('vam.60s');
    expect(visibleFields(list, { ...none, route: true }, true)).toContain('vam.60s');
  });
});

describe('the layout (FR-21.9, FR-21.10)', () => {
  const metrics = tileMetrics('medium', false);
  const count = (w: number, h: number, n = 30) => layoutFields({ w, h, n, metrics }).count;

  it('fits more on a larger screen', () => {
    expect(count(1000, 690)).toBeGreaterThanOrEqual(14);
    expect(count(540, 260)).toBeLessThan(count(1000, 690));
  });

  it('puts every field that fits into a row', () => {
    for (const [w, h, n] of [
      [1000, 690, 7],
      [1000, 690, 30],
      [390, 420, 12],
      [200, 100, 5],
    ] as const) {
      const l = layoutFields({ w, h, n, metrics });
      expect(1 + l.rows.reduce((a, b) => a + b, 0)).toBe(l.count);
    }
  });

  it('grows the values with fewer fields, but not without end', () => {
    expect(layoutFields({ w: 1600, h: 1200, n: 3, metrics }).value).toBe(metrics.value * 1.5);
    expect(layoutFields({ w: 1000, h: 690, n: 30, metrics }).value).toBeLessThan(
      metrics.value * 1.5,
    );
  });

  it('is one column wide beside a route', () => {
    const l = layoutFields({ w: 220, h: 700, n: 20, metrics, oneColumn: true, subs: false });
    expect(l.rows.every((r) => r === 1)).toBe(true);
    expect(l.big).toBeLessThanOrEqual(220 / 3);
  });

  it('keeps the power tile even when it comes last', () => {
    expect(takeFields(['a', 'b', 'c'], 2, 'c')).toEqual(['a', 'c']);
    expect(takeFields(['a', 'b', 'c'], 2, 'a')).toEqual(['a', 'b']);
  });
});

describe('sums over a ride (FR-21.2 to FR-21.6, FR-21.16)', () => {
  it('counts work, and leaves zeros out of the average cadence', () => {
    const r = ride([
      sample(0, { power: 100, cadence: 90 }),
      sample(1, { power: 0, cadence: 0 }),
      sample(2, { power: 200, cadence: 80 }),
    ]);
    const f = new RideFigures().update(r, undefined);
    expect(f.work).toBe(300);
    expect(f.power.avg).toBe(100);
    expect(f.cadence.avg).toBe(85);
    expect(totals(r).cadence.avg).toBe(85);
    expect(f.powerSince(1)).toBe(100);
  });

  it('agrees with the normalized power of the summaries', () => {
    const samples = Array.from({ length: 200 }, (_, i) =>
      sample(i, { power: i % 20 < 10 ? 300 : 100 }),
    );
    const f = new RideFigures().update(ride(samples.slice(0, 50)), undefined);
    f.update(ride(samples), undefined);
    expect(f.normalized).toBeCloseTo(normalizedPower(samples)!, 6);
    expect(
      new RideFigures().update(ride(samples.slice(0, 29)), undefined).normalized,
    ).toBeUndefined();
  });

  it('climbs only upwards, and not over a skip', () => {
    const altitude = [100, 101, 102, 101, 101, 151, 152];
    const r = ride(
      altitude.map((a, i) => sample(i, { altitude: a })),
      {
        route: {
          file: {} as never,
          difficulty: 100,
          gaps: [{ from: 0, to: 0, at: 5, rise: 49 }],
        },
      },
    );
    const f = new RideFigures().update(r, undefined);
    expect(f.climbed).toBeCloseTo(4);
    expect(f.climbingSeconds).toBe(4);
    expect(f.vamRide).toBeCloseTo(3600);
    expect(f.vam60).toBeUndefined();
  });

  it('gives VAM over the last minute after 15 s', () => {
    const r = ride(Array.from({ length: 90 }, (_, i) => sample(i, { altitude: i * 0.2 })));
    expect(new RideFigures().update(r, undefined).vam60).toBeCloseTo(720);
  });

  it('drains W′ above CP, refills below it, and recovers in a pause', () => {
    expect(wbalStep(20_000, 300, 200, 20_000)).toBe(19_900);
    expect(wbalStep(10_000, 100, 200, 20_000)).toBe(10_050);
    expect(wbalStep(10_000, undefined, 200, 20_000)).toBe(10_000);
    const before = Array.from({ length: 100 }, (_, i) => sample(i, { power: 300 }));
    const after = { ...sample(100, { power: 200 }), t: 161_000 };
    const r = ride([...before, after], {
      events: [
        { t: 0, type: 'start' },
        { t: 100_000, type: 'stop' },
        { t: 160_000, type: 'start' },
      ],
    });
    const f = new RideFigures().update(r, model);
    expect(f.balance).toBeCloseTo(rest(10_000, 60, 200, 20_000));
    expect(f.aboveCp).toBe(10_000);
    expect(f.balanceAfter(0)).toBeCloseTo(f.balance!);
  });

  it('can go below zero, and starts again with a new CP', () => {
    const r = ride(Array.from({ length: 300 }, (_, i) => sample(i, { power: 300 })));
    const f = new RideFigures().update(r, model);
    expect(f.balance).toBe(-10_000);
    f.update(r, { cp: 300, wprime: 20_000 });
    expect(f.balance).toBe(20_000);
  });

  it('turns work into energy', () => {
    expect(kcal(1000)).toBeCloseTo(996, 0);
  });
});

describe('rolling averages (FR-21.2)', () => {
  const points: HistoryPoint[] = Array.from({ length: 20 }, (_, i) => ({
    t: (i + 1) * 1000,
    power: i < 10 ? 100 : 200,
    cadence: i % 2 ? 0 : 90,
  }));

  it('averages the last seconds, with half of them present', () => {
    expect(rolling(points, 20_000, 'power', 15)).toBeCloseTo((5 * 100 + 10 * 200) / 15);
    expect(rolling(points, 20_000, 'power', 60)).toBeUndefined();
    expect(rolling(points, 20_000, 'heartRate', 15)).toBeUndefined();
    expect(rolling(points, 20_000, 'cadence', 15)).toBe(90);
  });
});

describe('will W′ last (FR-21.17)', () => {
  const at = { ...model, balance: 20_000, speed: 10 };

  it('follows the recent power to the end of a route', () => {
    expect(routeOutlook({ ...at, power: 200, metresLeft: 10_000 }).level).toBe('none');
    expect(routeOutlook({ ...at, power: 300, metresLeft: 1000 }).level).toBe('none');
    expect(routeOutlook({ ...at, power: 300, metresLeft: 1800 })).toEqual({
      level: 'tight',
      line: 'tight at the finish',
    });
    expect(routeOutlook({ ...at, power: 300, metresLeft: 3200 })).toEqual({
      level: 'empty',
      line: 'empty 1.2 km early',
    });
  });

  const step = (index: number, seconds: number, watts?: number): Step => ({
    index,
    start: 0,
    seconds,
    watts,
    kind: watts === undefined ? 'free' : 'steady',
    control: 'erg',
    name: 'step',
  });
  const work = { ...model, balance: 20_000, index: 0, secondsIn: 0, nudge: 0 };

  it('follows the planned power of a workout', () => {
    expect(workoutOutlook({ ...work, steps: [step(0, 100, 300)] }).level).toBe('none');
    expect(workoutOutlook({ ...work, steps: [step(0, 180, 300)] })).toEqual({
      level: 'tight',
      line: 'tight at the finish',
    });
    expect(workoutOutlook({ ...work, steps: [step(0, 60, 100), step(1, 300, 300)] })).toEqual({
      level: 'empty',
      line: 'empty in step 2',
    });
    // 5 W more on the current step only
    expect(workoutOutlook({ ...work, nudge: 5, steps: [step(0, 195, 300)] }).level).toBe('empty');
    expect(workoutOutlook({ ...work, steps: [step(0, 999, 300), step(1, 60)] }).level).toBe('none');
  });

  it('gives a free ride only the time left, without a color', () => {
    expect(freeOutlook(20_000, 200, 280)).toEqual({ level: 'none', line: 'empty in 4:10' });
    expect(freeOutlook(-5, 200, 280).line).toBe('empty');
    expect(freeOutlook(20_000, 200, 200).line).toBeUndefined();
  });

  it('changes color only after the new state holds', () => {
    const s = new Steady();
    const red = { level: 'empty' as const, line: 'empty 1.2 km early' };
    expect(s.next(red, 0).level).toBe('none');
    expect(s.next(red, HOLD_MS - 1).level).toBe('none');
    expect(s.next(red, HOLD_MS).level).toBe('empty');
    expect(s.next({ level: 'none' }, HOLD_MS + 1).level).toBe('empty');
    expect(s.next(red, HOLD_MS + 2).level).toBe('empty');
  });
});
