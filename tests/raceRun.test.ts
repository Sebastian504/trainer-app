import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockTrainer } from '../src/ble/mock';
import { Controller } from '../src/controller';
import { bodyOf, ride } from '../src/physics';
import { courseOf } from '../src/race';
import { MemoryRaceStore } from '../src/raceStore';
import { summarizeRide } from '../src/rideSummary';
import { routeFromFile, type Route } from '../src/route';
import { MemoryStore } from '../src/storage';
import { DEFAULT_SETTINGS } from '../src/types';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-23T10:00:00Z'));
  localStorage.clear();
});
afterEach(() => vi.useRealTimers());

const M_PER_DEG = (Math.PI / 180) * 6_371_008.8;

/** 1.5 km due north at 2 % */
function road(): Route {
  const elevation = Array.from({ length: 61 }, (_, i) => 500 + i * 0.5);
  const r = routeFromFile({
    format: 'trainer-app-route',
    version: 1,
    name: 'Road',
    step: 25,
    elevation,
    lat: elevation.map((_, i) => 47 + (i * 25) / M_PER_DEG),
    lon: elevation.map(() => 8),
  });
  if (!r.ok) throw new Error(r.error);
  return r.value.route;
}

class SteadyTrainer extends MockTrainer {
  watts = 200;
  override get power(): number {
    return this.watts;
  }
}

async function rig(store = new MemoryStore(), races = new MemoryRaceStore()) {
  const trainer = new SteadyTrainer();
  const c = new Controller({
    settings: { ...DEFAULT_SETTINGS },
    store,
    races,
    createTrainer: async () => trainer,
    createStrap: async () => {
      throw new Error('no strap');
    },
  });
  await c.connect('trainer');
  await vi.advanceTimersByTimeAsync(1100);
  return { c, trainer, store, races };
}
const run = (s: number) => vi.advanceTimersByTimeAsync(s * 1000);

async function finish(c: Controller) {
  while (!c.routeComplete) await run(1);
}

/** Seconds the model takes from rest, with the last step interpolated */
function modelTime(watts: number): number {
  let v = 0;
  let d = 0;
  for (let s = 0; ; s++) {
    const m = ride(bodyOf(DEFAULT_SETTINGS), v, watts, 0.02, 0, 1);
    if (d + m.distance >= 1500) return s + (1500 - d) / m.distance;
    v = m.speed;
    d += m.distance;
  }
}

async function oneRide(c: Controller) {
  c.selectRoute(road());
  c.toggleRecording();
  await finish(c);
  return (await c.stop())!;
}

describe('route races against the mock trainer', () => {
  it('saves the time at the finish, and the next ride races it', async () => {
    const { c, trainer, races } = await rig();
    const first = await oneRide(c);
    const [e] = races.entries;
    expect(e!.seconds).toBeCloseTo(modelTime(200), 0);
    expect(e).toMatchObject({
      id: first.id,
      power: 200,
      trainers: ['Mock trainer'],
      riderMass: 75,
    });
    expect(e!.trace.length).toBe(Math.floor(e!.seconds) + 1);

    trainer.watts = 260;
    c.selectRoute(road());
    c.toggleRecording();
    await run(30);
    expect(c.ghostNow!.position).toBeGreaterThan(0);
    expect(c.ghostNow!.gap).toBeLessThan(0);
    expect(c.state.distance).toBeGreaterThan(c.ghostNow!.position);
    await finish(c);
    expect(c.ghostNow!.gap).toBeLessThan(-10);
    // the ghost is still the time it was at Start, and waits at the end once there
    await run(120);
    expect(c.ghostNow!.position).toBe(1500);
    const second = (await c.stop())!;
    expect(second.route!.race!.rank).toBe(1);
    expect(races.entries).toHaveLength(2);
    expect(summarizeRide(second, c.settings).route!.race).toEqual({
      counted: true,
      timeSeconds: second.route!.race!.seconds,
      rank: 1,
    });
    c.dispose();
  });

  it('counts a pause of 60 s', async () => {
    const { c, races } = await rig();
    c.selectRoute(road());
    c.toggleRecording();
    await run(20);
    c.toggleRecording();
    await run(60);
    c.toggleRecording();
    await finish(c);
    await c.stop();
    // the pause, and picking up speed again from rest
    expect(races.entries[0]!.seconds).toBeGreaterThan(modelTime(200) + 60);
    expect(races.entries[0]!.seconds).toBeLessThan(modelTime(200) + 80);
    c.dispose();
  });

  it('does not enter a ride that was eased, skipped, or stopped early, and says why', async () => {
    const { c, races } = await rig();
    c.selectRoute(road());
    c.toggleRecording();
    await run(5);
    c.changeDifficulty(-1);
    c.changeDifficulty(1);
    await finish(c);
    const eased = (await c.stop())!;
    expect(summarizeRide(eased, c.settings).route!.race).toMatchObject({
      counted: false,
      reason: 'The difficulty was below 100 %.',
    });

    c.selectRoute(road());
    c.toggleRecording();
    await run(5);
    const early = (await c.stop())!;
    expect(summarizeRide(early, c.settings).route!.race).toMatchObject({
      reason: 'The end of the route was not reached.',
    });
    expect(races.entries).toHaveLength(0);
    c.dispose();
  });

  it('keeps the clock, the trace, and the ghost over a reload', async () => {
    const { c, store, races } = await rig();
    await oneRide(c);
    c.selectRoute(road());
    c.toggleRecording();
    await run(30);
    const before = c.recorder.ride!.route!.race!;
    await c.recorder.flush();
    const saved = (await store.loadInProgress())!;
    c.dispose();

    await run(40); // away
    store.inProgress = saved; // the closed page wrote nothing more
    const b = await rig(store, races);
    b.c.resumeRecovered();
    await run(2);
    const after = b.c.recorder.ride!.route!.race!;
    expect(after.startedAt).toBe(before.startedAt);
    expect(after.ghost).toBe(races.entries[0]!.id);
    expect(after.trace.length).toBeGreaterThan(70);
    expect(b.c.ghostNow!.gap).toBeGreaterThan(30);
    await finish(b.c);
    await b.c.stop();
    expect(races.entries[1]!.seconds).toBeGreaterThan(modelTime(200) + 40);
    b.c.dispose();
  });

  it('has no ghost when it is off or the ride no longer counts', async () => {
    const { c } = await rig();
    await oneRide(c);
    c.selectRoute(road());
    c.toggleRecording();
    await run(5);
    expect(c.ghostNow).toBeDefined();
    c.updateSettings({ ...c.settings, ghost: false });
    expect(c.ghostNow).toBeUndefined();
    expect(c.ghostLeft).toBeUndefined();
    c.updateSettings({ ...c.settings, ghost: true });
    c.skip();
    c.changeDifficulty(-1);
    expect(c.ghostNow).toBeUndefined();
    expect(c.ghostLeft).toMatch(/difficulty/);
    await c.stop();
    c.dispose();
  });

  it('reports a failure to save without disturbing the ride', async () => {
    const races = new MemoryRaceStore();
    races.add = () => Promise.reject(new Error('full'));
    const { c } = await rig(new MemoryStore(), races);
    c.selectRoute(road());
    c.toggleRecording();
    await finish(c);
    await run(5);
    expect(c.error).toMatch(/route time could not be saved: full/);
    expect(c.recorder.status).toBe('running');
    expect(c.recorder.ride!.route!.race!.course).toBe(courseOf(road()));
    await c.stop();
    c.dispose();
  });
});
