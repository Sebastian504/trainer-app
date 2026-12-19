import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockStrap, MockTrainer } from '../src/ble/mock';
import { encodeSimulation, simulationParams } from '../src/gearing';
import { Recorder } from '../src/recorder';
import { RideState } from '../src/state';
import { IdbStore, MemoryStore } from '../src/storage';
import { DEFAULT_SETTINGS } from '../src/types';

const settings = { ...DEFAULT_SETTINGS };
const sec = (n: number) => vi.advanceTimersByTime(n * 1000);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-19T10:00:00Z'));
});
afterEach(() => vi.useRealTimers());

function rig(opts: { strap?: boolean; store?: MemoryStore } = {}) {
  const state = new RideState(settings);
  const store = opts.store ?? new MemoryStore();
  const rec = new Recorder(state, store, () => settings);
  const trainer = new MockTrainer({ realRatio: 34 / 14 });
  trainer.onData((d) => state.updateBike(d));
  const strap = opts.strap ? new MockStrap({ bpm: 140 }) : undefined;
  strap?.onData((b) => state.updateHeartRate(b));
  const shift = (gear: number) => {
    state.gear = gear;
    const { params } = simulationParams({
      settings,
      gear,
      baseGradient: state.gradient,
      range: trainer.inclinationRange,
    });
    trainer.setSimulation(encodeSimulation(params));
  };
  return { state, store, rec, trainer, strap, shift };
}

describe('Recorder with the mock trainer', () => {
  it('records one sample per second with no gaps', async () => {
    const { rec, trainer, shift } = rig();
    await trainer.connect();
    shift(12);
    rec.start();
    sec(60);
    const s = rec.ride!.samples;
    expect(s).toHaveLength(60);
    for (let i = 1; i < s.length; i++) expect(s[i]!.t - s[i - 1]!.t).toBe(1000);
    expect(s.at(-1)!.power).toBeGreaterThan(0);
    expect(s.at(-1)!.gear).toBe(12);
  });

  it('virtual distance matches the acceptance criterion (gear 12, 90 rpm ≈ 22.7 km/h)', async () => {
    const { rec, trainer, shift, state } = rig();
    await trainer.connect();
    shift(12);
    rec.start();
    sec(100);
    const kmh = state.snapshot().speed! * 3.6;
    // virtual speed = 90 rpm x 2.00 x 2.105 m
    expect(kmh).toBeCloseTo(((90 * 2.0 * 2.105) / 1000) * 60, 0);
    expect(state.distance).toBeGreaterThan(0);
  });

  it('leaves heart rate empty without a strap and fills it with one', async () => {
    const a = rig();
    await a.trainer.connect();
    a.rec.start();
    sec(5);
    expect(a.rec.ride!.samples.every((s) => s.heartRate === undefined)).toBe(true);
    expect(a.state.heartRate.avg).toBeUndefined();

    const b = rig({ strap: true });
    await b.trainer.connect();
    await b.strap!.connect();
    b.rec.start();
    sec(5);
    expect(b.rec.ride!.samples.at(-1)!.heartRate).toBe(140);
  });

  it('leaves samples empty while the trainer is gone, and recording continues', async () => {
    const { rec, trainer } = rig();
    await trainer.connect();
    rec.start();
    sec(10);
    trainer.dropConnection();
    sec(10);
    const s = rec.ride!.samples;
    expect(s).toHaveLength(20);
    expect(s.at(-1)!.power).toBeUndefined();
    await trainer.connect();
    sec(5);
    expect(rec.ride!.samples.at(-1)!.power).toBeGreaterThan(0);
  });

  it('auto-pauses after 5 s of zero power and cadence, then resumes', async () => {
    const { rec, trainer } = rig();
    await trainer.connect();
    rec.start();
    sec(10);
    trainer.cadence = 0;
    sec(10);
    expect(rec.status).toBe('paused');
    expect(rec.autoPaused).toBe(true);
    const n = rec.ride!.samples.length;
    sec(5);
    expect(rec.ride!.samples).toHaveLength(n);
    trainer.cadence = 90;
    sec(3);
    expect(rec.status).toBe('running');
    expect(rec.ride!.events.map((e) => e.type)).toEqual(['start', 'stop', 'start']);
  });

  it('manual pause is not undone by pedalling', async () => {
    const { rec, trainer } = rig();
    await trainer.connect();
    rec.start();
    sec(5);
    rec.pause();
    sec(10);
    expect(rec.status).toBe('paused');
    rec.resume();
    expect(rec.status).toBe('running');
  });

  it('stop moves the ride to history and clears the in-progress copy', async () => {
    const { rec, trainer, store } = rig();
    await trainer.connect();
    rec.start();
    sec(30);
    const ride = await rec.stop();
    expect(ride!.events.at(-1)!.type).toBe('stop');
    expect(await store.loadInProgress()).toBeUndefined();
    expect(await store.listHistory()).toHaveLength(1);
  });
});

describe('recovery', () => {
  it('loses at most 10 s after a reload and continues as one ride', async () => {
    const store = new MemoryStore();
    const first = rig({ store });
    await first.trainer.connect();
    first.rec.start();
    sec(25);
    await first.rec.flush();
    first.trainer.disconnect(); // "tab closed": nothing more is saved

    const saved = (await store.loadInProgress())!;
    const savedCount = saved.samples.length;
    expect(saved.samples.length).toBeGreaterThanOrEqual(15);
    expect(saved.samples.length).toBeLessThanOrEqual(25);

    sec(30); // time away
    const second = rig({ store });
    await second.trainer.connect();
    second.rec.resumeRecovered(saved);
    sec(10);
    const ride = (await second.rec.stop())!;
    expect(ride.id).toBe(saved.id);
    expect(ride.events.map((e) => e.type)).toEqual(['start', 'stop', 'start', 'stop']);
    expect(ride.samples.length).toBe(savedCount + 10);
    const lastOld = ride.samples[savedCount - 1]!.distance;
    expect(ride.samples[savedCount]!.distance).toBeGreaterThanOrEqual(lastOld);
  });
});

describe('IdbStore', () => {
  it('round-trips and keeps only the last 10 rides', async () => {
    vi.useRealTimers();
    const store = new IdbStore();
    for (let i = 0; i < 12; i++) {
      await store.addToHistory({
        id: `r${i}`,
        startedAt: i,
        samples: [],
        events: [],
        status: 'stopped',
      });
    }
    const list = await store.listHistory();
    expect(list).toHaveLength(10);
    expect(list[0]!.id).toBe('r11');
    await store.saveInProgress({ ...list[0]!, status: 'running' });
    expect((await store.loadInProgress())!.status).toBe('running');
    await store.clearInProgress();
    expect(await store.loadInProgress()).toBeUndefined();
  });
});
