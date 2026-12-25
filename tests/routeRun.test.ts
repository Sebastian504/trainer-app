import { Decoder, Stream } from '@garmin/fitsdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockTrainer } from '../src/ble/mock';
import { Controller } from '../src/controller';
import { buildFit, climbOf } from '../src/fit';
import { ascentRidden } from '../src/rideSummary';
import { routeFromFile, type Route } from '../src/route';
import { MemoryStore } from '../src/storage';
import { DEFAULT_SETTINGS } from '../src/types';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-19T10:00:00Z'));
  localStorage.clear();
});
afterEach(() => vi.useRealTimers());

const M_PER_DEG = (Math.PI / 180) * 6_371_008.8;

/** 1 km north: 500 m at 4 %, then 500 m at 8 % */
function makeRoute(): Route {
  const n = 40;
  const elevation = [1000];
  for (let i = 1; i <= n; i++) {
    elevation.push((elevation[i - 1] as number) + 25 * (i <= 20 ? 0.04 : 0.08));
  }
  const r = routeFromFile({
    format: 'trainer-app-route',
    version: 1,
    name: 'Test climb',
    step: 25,
    elevation: elevation.map((e) => Math.round(e * 10) / 10),
    lat: elevation.map((_, i) => Math.round((47 + (i * 25) / M_PER_DEG) * 1e5) / 1e5),
    lon: elevation.map(() => 8),
  });
  if (!r.ok) throw new Error(r.error);
  return r.value.route;
}

/** 300 m at +4 %, 300 m at −5 %, 400 m at +6 % */
function makeRollingRoute(): Route {
  const slopes = [...Array(12).fill(0.04), ...Array(12).fill(-0.05), ...Array(16).fill(0.06)];
  const elevation = [1000];
  for (const g of slopes) elevation.push((elevation.at(-1) as number) + 25 * g);
  const r = routeFromFile({
    format: 'trainer-app-route',
    version: 1,
    name: 'Rolling',
    step: 25,
    elevation: elevation.map((e) => Math.round(e * 10) / 10),
    lat: elevation.map((_, i) => Math.round((47 + (i * 25) / M_PER_DEG) * 1e5) / 1e5),
    lon: elevation.map(() => 8),
  });
  if (!r.ok) throw new Error(r.error);
  return r.value.route;
}

async function rig(
  store = new MemoryStore(),
  trainer = new MockTrainer({ cadence: 90, inclinationRange: { minPct: -10, maxPct: 20 } }),
) {
  const c = new Controller({
    settings: { ...DEFAULT_SETTINGS },
    store,
    createTrainer: async () => trainer,
    createStrap: async () => {
      throw new Error('no strap');
    },
  });
  await c.connect('trainer');
  await vi.advanceTimersByTimeAsync(300);
  return { c, trainer, store };
}
const run = (s: number) => vi.advanceTimersByTimeAsync(s * 1000);
/** Ride until the distance reaches d metres */
async function ride(c: Controller, d: number, maxS = 600) {
  for (let i = 0; i < maxS && c.state.distance < d; i++) await run(1);
}

describe('a route against the mock trainer', () => {
  it('sets the gradient from the profile as the distance grows', async () => {
    const { c } = await rig();
    const route = makeRoute();
    c.selectRoute(route);
    c.toggleRecording();
    await run(2);
    expect(c.state.gradient).toBeCloseTo(0.04, 3);
    const before = c.state.distance;
    await ride(c, 700);
    expect(c.state.distance).toBeGreaterThan(before);
    expect(c.state.gradient).toBeCloseTo(0.08, 2);
    // samples carry altitude and position
    const s = c.recorder.ride!.samples.at(-1)!;
    expect(s.altitude).toBeGreaterThan(1000);
    expect(s.lat).toBeGreaterThan(47);
    expect(s.lon).toBe(8);
    expect(c.recorder.ride!.route?.file.name).toBe('Test climb');
    c.dispose();
  });

  it('sends the scaled gradient to the trainer, at most 4 times a second', async () => {
    const { c, trainer } = await rig();
    c.state.gear = 12;
    c.selectRoute(makeRoute());
    c.toggleRecording();
    await run(3);
    const full = trainer.lastSim.gradient;
    expect(full).toBeGreaterThan(0);
    c.changeGradient(-10); // difficulty 100 → 50
    expect(c.difficulty).toBe(50);
    await run(2);
    expect(c.state.gradient).toBeCloseTo(0.02, 3);
    expect(trainer.lastSim.gradient).toBeLessThan(full);
    expect(trainer.commandLog.length).toBeLessThan(4 * 5 + 5);
    c.dispose();
  });

  it('turns the gradient keys into difficulty keys, within 10 to 100', async () => {
    const { c } = await rig();
    c.selectRoute(makeRoute());
    expect(c.difficulty).toBe(100);
    c.changeGradient(1);
    expect(c.difficulty).toBe(100);
    c.changeGradient(-1);
    expect(c.difficulty).toBe(95);
    c.changeGradient(-100);
    expect(c.difficulty).toBe(10);
    expect(JSON.parse(localStorage.getItem('trainer-app.difficulty')!)).toBe(10);
    expect(c.state.gradient).toBe(0); // the keys never touched the gradient
    c.dispose();
  });

  it('limits the gradient to the trainer range and shows it', async () => {
    const trainer = new MockTrainer({ cadence: 90, inclinationRange: { minPct: -1, maxPct: 2 } });
    const { c } = await rig(new MemoryStore(), trainer);
    c.selectRoute(makeRoute());
    c.toggleRecording();
    await run(3);
    expect(trainer.lastSim.gradient).toBeLessThanOrEqual(200);
    expect(c.limited).toBe(true);
    c.dispose();
  });

  it('stops the marker while paused', async () => {
    const { c } = await rig();
    c.selectRoute(makeRoute());
    c.toggleRecording();
    await run(5);
    c.toggleRecording();
    const d = c.state.distance;
    await run(60);
    expect(c.state.distance).toBe(d);
    c.dispose();
  });

  it('completes at the end: 0 %, gradient keys work again, recording goes on', async () => {
    const { c } = await rig();
    const route = makeRoute();
    c.selectRoute(route);
    c.toggleRecording();
    await ride(c, route.length + 1);
    await run(2);
    expect(c.routeComplete).toBe(true);
    expect(c.routeMessage).toBe(true);
    expect(c.state.gradient).toBe(0);
    c.changeGradient(2);
    expect(c.state.gradient).toBeCloseTo(0.01, 5);
    expect(c.difficulty).toBe(100);
    await run(3);
    expect(c.state.gradient).toBeCloseTo(0.01, 5); // the route no longer steers
    expect(c.recorder.status).toBe('running');
    const s = c.recorder.ride!.samples.at(-1)!;
    expect(s.altitude).toBeCloseTo(route.elevation.at(-1)!, 5);
    c.dispose();
  });

  it('is one choice with a workout, and cannot change during a ride', async () => {
    const { c } = await rig();
    const route = makeRoute();
    c.selectRoute(route);
    c.selectWorkout(undefined);
    expect(c.route).toBeUndefined();
    c.selectRoute(route);
    c.toggleRecording();
    c.selectRoute(undefined);
    expect(c.route).toBe(route);
    await run(1);
    c.skip(); // not offered: nothing happens
    expect(c.recorder.ride?.workout).toBeUndefined();
    c.dispose();
  });

  it('keeps the gradient unchanged for a free ride', async () => {
    const { c } = await rig();
    c.toggleRecording();
    await run(3);
    c.changeGradient(2);
    expect(c.state.gradient).toBeCloseTo(0.01, 5);
    expect(c.recorder.ride!.samples.at(-1)!.altitude).toBeUndefined();
    c.dispose();
  });

  it('sends the current gradient again after a dropped connection', async () => {
    const { c, trainer } = await rig();
    c.selectRoute(makeRoute());
    c.toggleRecording();
    await run(3);
    const n = trainer.commandLog.length;
    trainer.dropConnection();
    await run(10); // the app reconnects on its own
    expect(c.status.trainer).toBe('connected');
    expect(trainer.commandLog.length).toBeGreaterThan(n);
    expect(trainer.lastSim.gradient).toBeGreaterThan(0);
    c.dispose();
  });

  it('recovers the route, difficulty and gradient after a reload', async () => {
    const store = new MemoryStore();
    const a = await rig(store);
    a.c.selectRoute(makeRoute());
    a.c.toggleRecording();
    a.c.changeGradient(-4); // 80 %
    await ride(a.c, 600);
    await a.c.recorder.flush();
    a.c.dispose();
    localStorage.clear();

    const trainer = new MockTrainer({ cadence: 90 });
    const b = await rig(store, trainer);
    await vi.advanceTimersByTimeAsync(0);
    expect(b.c.recovered?.route?.difficulty).toBe(80);
    b.c.resumeRecovered();
    await run(1);
    expect(b.c.route?.name).toBe('Test climb');
    expect(b.c.difficulty).toBe(80);
    expect(b.c.state.distance).toBeGreaterThan(400); // from the last save, at most 10 s old
    expect(b.c.state.gradient).toBeCloseTo(0.08 * 0.8, 2);
    expect(trainer.lastSim.gradient).toBeGreaterThan(0);
    b.c.dispose();
  });

  it('exports altitude, position, ascent and descent in one lap', async () => {
    const { c } = await rig();
    const route = makeRoute();
    c.selectRoute(route);
    c.toggleRecording();
    await ride(c, route.length + 1);
    await run(3);
    const r = (await c.stop())!;
    const { messages, errors } = new Decoder(Stream.fromByteArray(Array.from(buildFit(r)))).read();
    expect(errors).toEqual([]);
    const recs = messages.recordMesgs!;
    const last = recs.at(-1)!;
    expect(last.enhancedAltitude).toBeCloseTo(route.elevation.at(-1)!, 0);
    expect(last.positionLat).toBeCloseTo(((47 + route.length / M_PER_DEG) * 2 ** 31) / 180, -2);
    expect(last.positionLong).toBe(Math.round((8 * 2 ** 31) / 180));
    expect(messages.lapMesgs).toHaveLength(1);
    expect(messages.lapMesgs![0]!.totalAscent).toBeGreaterThan(55);
    expect(messages.sessionMesgs![0]!.totalAscent).toBe(messages.lapMesgs![0]!.totalAscent);
    expect(messages.sessionMesgs![0]!.totalDescent).toBe(0);
    c.dispose();
  });

  describe('skipping to the next gradient change', () => {
    it('jumps the route position over a descent and records no gap', async () => {
      const { c } = await rig();
      const route = makeRollingRoute();
      c.selectRoute(route);
      c.toggleRecording();
      await ride(c, 350); // in the descent
      expect(route.gradient[Math.floor(c.routePosition / 25)]).toBeLessThan(0);
      expect(c.canSkipRoute).toBe(true);
      const ridden = c.state.distance;
      c.skip();
      expect(c.routePosition).toBe(600);
      const gaps = c.recorder.ride!.route!.gaps!;
      expect(gaps).toHaveLength(1);
      expect(gaps[0]!.to).toBe(600);
      expect(c.state.distance).toBe(ridden); // what was ridden is not changed
      await run(2);
      expect(c.state.gradient).toBeCloseTo(0.06, 2); // the climb after the gap
      // altitude follows the route, the distance has no jump
      const samples = c.recorder.ride!.samples;
      const last = samples.at(-1)!;
      expect(last.altitude).toBeGreaterThan(1000 + 300 * 0.04 - 300 * 0.05);
      for (let i = 1; i < samples.length; i++) {
        expect(samples[i]!.distance - samples[i - 1]!.distance).toBeLessThan(30);
      }
      c.dispose();
    });

    it('skips up a climb without counting it as climbed', async () => {
      const { c } = await rig();
      c.selectRoute(makeRoute());
      c.toggleRecording();
      await ride(c, 100); // on the 4 % half
      c.skip();
      expect(c.routePosition).toBe(500);
      await run(5);
      const r = c.recorder.ride!;
      const [gap] = r.route!.gaps!;
      expect(gap!.rise).toBeCloseTo(20 - gap!.from * 0.04, 0);
      const altitudes = r.samples.map((x) => x.altitude!);
      const climbed = altitudes.at(-1)! - altitudes[0]!;
      expect(ascentRidden(r)).toBeCloseTo(climbed - gap!.rise, 5);
      expect(climbOf(r.samples, r.route!.gaps)!.descent).toBe(0);
      c.dispose();
    });

    it('does nothing in the last section', async () => {
      const { c } = await rig();
      c.selectRoute(makeRollingRoute());
      c.toggleRecording();
      await ride(c, 700); // on the last climb
      expect(c.canSkipRoute).toBe(false);
      c.skip();
      expect(c.routePosition).toBe(c.state.distance);
      expect(c.recorder.ride!.route!.gaps).toBeUndefined();
      c.dispose();
    });

    it('finishes the route by position and survives a reload', async () => {
      const store = new MemoryStore();
      const a = await rig(store);
      const route = makeRollingRoute();
      a.c.selectRoute(route);
      a.c.toggleRecording();
      await ride(a.c, 350);
      a.c.skip();
      await run(11);
      await a.c.recorder.flush();
      const pos = a.c.routePosition;
      expect(pos).toBeGreaterThan(600);
      a.c.dispose();
      localStorage.clear();

      const b = await rig(store, new MockTrainer({ cadence: 90 }));
      await vi.advanceTimersByTimeAsync(0);
      expect(b.c.recovered?.route?.skipped).toBeGreaterThan(200);
      b.c.resumeRecovered();
      await run(1);
      expect(b.c.routePosition).toBeGreaterThanOrEqual(600);
      // the position, not the ridden distance, decides when the route is over
      for (let i = 0; i < 400 && !b.c.routeComplete; i++) await run(1);
      expect(b.c.routeComplete).toBe(true);
      expect(b.c.state.distance).toBeLessThan(route.length - 200);
      b.c.dispose();
    });
  });
});

describe('checks on the resistance during a ride', () => {
  async function climb(maxPct: number) {
    const trainer = new MockTrainer({ cadence: 90, inclinationRange: { minPct: -10, maxPct } });
    const { c } = await rig(new MemoryStore(), trainer);
    c.toggleRecording();
    c.state.gradient = 0.08;
    c.changeGradient(1);
    await run(90);
    return c;
  }

  it('warns and logs when the trainer is held far below the road', async () => {
    const c = await climb(2.7);
    expect(c.massWarning?.text).toMatch(/your settings say 85 kg/);
    expect(c.sessionLog.some((l) => /resistance limited: wanted .* sent 2\.7 %/.test(l))).toBe(
      true,
    );
    c.dispose();
  });

  it('stays quiet when the resistance fits', async () => {
    const c = await climb(27);
    expect(c.massWarning).toBeUndefined();
    expect(c.sessionLog.some((l) => l.includes('resistance limited'))).toBe(false);
    c.dispose();
  });
});

describe('a route ridden easier than it is', () => {
  const marks = (bytes: Uint8Array) => {
    const { messages } = new Decoder(Stream.fromByteArray(bytes)).read();
    const records = messages.recordMesgs!;
    return {
      subSports: [...messages.sessionMesgs!, ...messages.lapMesgs!].map((m) => m.subSport),
      positions: records.filter((r) => r.positionLat != null || r.positionLong != null).length,
      altitudes: records.filter((r) => r.enhancedAltitude != null).length,
      records: records.length,
    };
  };
  const virtual = ['virtualActivity', 'virtualActivity'];

  it('has no positions, also when the difficulty was set back', async () => {
    const { c } = await rig();
    c.selectRoute(makeRoute());
    c.toggleRecording();
    await run(3);
    const full = marks(buildFit(c.recorder.ride!));
    expect(full.subSports).toEqual(virtual);
    expect(full.positions).toBe(full.records);
    c.changeDifficulty(-2);
    await run(3);
    c.changeDifficulty(2);
    await run(3);
    const done = (await c.stop())!;
    expect(done.route!.difficulty).toBe(100);
    const file = marks(buildFit(done));
    expect(file.subSports).toEqual(virtual);
    expect(file.positions).toBe(0);
    expect(file.altitudes).toBe(file.records);
  });

  it('has no positions after a skip', async () => {
    const { c } = await rig();
    c.selectRoute(makeRoute());
    c.toggleRecording();
    await run(3);
    c.skip();
    await run(3);
    const done = (await c.stop())!;
    expect(done.route!.skipped).toBeGreaterThan(0);
    const file = marks(buildFit(done));
    expect(file.subSports).toEqual(virtual);
    expect(file.positions).toBe(0);
    expect(file.altitudes).toBe(file.records);
  });
});
