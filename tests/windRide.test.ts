import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockTrainer } from '../src/ble/mock';
import { Controller } from '../src/controller';
import { bodyOf, ride } from '../src/physics';
import { headwindAt, routeFromFile, type Route, type Wind } from '../src/route';
import { makeEstimator, routeFacts, timeParams } from '../src/routeFacts';
import { MemoryStore } from '../src/storage';
import { summarizeRide } from '../src/rideSummary';
import { DEFAULT_SETTINGS, type Settings } from '../src/types';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-23T10:00:00Z'));
  localStorage.clear();
});
afterEach(() => vi.useRealTimers());

const M_PER_DEG = (Math.PI / 180) * 6_371_008.8;

/** A road due north; `slope(d)` is the gradient as a fraction */
function road(length: number, slope: (d: number) => number, wind?: Wind): Route {
  const elevation = [500];
  for (let d = 25; d <= length; d += 25) elevation.push(elevation.at(-1)! + 25 * slope(d - 12.5));
  const r = routeFromFile({
    format: 'trainer-app-route',
    version: 1,
    name: 'Road',
    step: 25,
    elevation,
    lat: elevation.map((_, i) => 47 + (i * 25) / M_PER_DEG),
    lon: elevation.map(() => 8),
    ...(wind ? { wind } : {}),
  });
  if (!r.ok) throw new Error(r.error);
  return r.value.route;
}

/** Holds a power whatever the resistance, so that rides compare */
class SteadyTrainer extends MockTrainer {
  watts = 200;
  override get power(): number {
    return this.watts;
  }
}

async function rig(trainer: MockTrainer = new SteadyTrainer(), settings: Partial<Settings> = {}) {
  const c = new Controller({
    settings: { ...DEFAULT_SETTINGS, ...settings },
    store: new MemoryStore(),
    createTrainer: async () => trainer,
    createStrap: async () => {
      throw new Error('no strap');
    },
  });
  await c.connect('trainer');
  await vi.advanceTimersByTimeAsync(1100);
  return c;
}
const run = (s: number) => vi.advanceTimersByTimeAsync(s * 1000);

/** Ride the route in a gear and give the seconds it took */
async function timeOf(c: Controller, route: Route, gear = 12): Promise<number> {
  c.selectRoute(route);
  c.toggleRecording();
  for (let i = 12; i < gear; i++) c.shift(1);
  for (let i = 12; i > gear; i--) c.shift(-1);
  while (!c.routeComplete) await run(1);
  const seconds = c.recorder.timerSeconds;
  await c.stop();
  c.dispose();
  return seconds;
}

/** The model alone, in one-second updates */
function modelSeconds(route: Route, watts: number): number {
  const body = bodyOf(DEFAULT_SETTINGS);
  let v = 0;
  let d = 0;
  let s = 0;
  while (d < route.length) {
    const i = Math.min(route.gradient.length - 1, Math.floor(d / route.step));
    const m = ride(body, v, watts, route.gradient[i]! / 100, headwindAt(route, d), 1);
    v = m.speed;
    d += m.distance;
    s++;
  }
  return s;
}

const climb = () => road(1500, () => 0.06);

describe('route speed from power', () => {
  it('takes the same time in every gear, with physical gears, and at a 2.7 % trainer', async () => {
    const reference = await timeOf(await rig(), climb());
    const others = [
      await timeOf(await rig(), climb(), 1),
      await timeOf(await rig(), climb(), 24),
      await timeOf(await rig(new SteadyTrainer(), { gearing: 'physical' }), climb()),
      await timeOf(
        await rig(new SteadyTrainer({ inclinationRange: { minPct: -10, maxPct: 2.7 } })),
        climb(),
      ),
    ];
    for (const t of others) expect(Math.abs(t - reference) / reference).toBeLessThan(0.01);
  });

  // half an hour of riding takes a while on the fake clock
  it('matches the model alone, and the estimate on a long route', { timeout: 60_000 }, async () => {
    const route = road(16_000, (d) => 0.02 + 0.02 * Math.sin(d / 700), { from: 0, speed: 3 });
    const t = await timeOf(await rig(), route);
    expect(t).toBeGreaterThan(30 * 60);
    const model = modelSeconds(route, 200);
    expect(Math.abs(t - model) / model).toBeLessThan(0.01);
    const p = { ...timeParams(DEFAULT_SETTINGS, 200, 'steady', 100)!, power: 200 };
    const estimate = makeEstimator(p)(routeFacts(route)).seconds;
    expect(Math.abs(t - estimate) / estimate).toBeLessThan(0.03);
  });

  it('records the modelled speed, stops without power, and starts at 0 after a pause', async () => {
    const trainer = new SteadyTrainer();
    const c = await rig(trainer);
    c.selectRoute(road(5000, () => 0));
    c.toggleRecording();
    await run(120);
    expect(c.state.snapshot().speed).toBeCloseTo(9.57, 1);
    expect(c.recorder.ride!.samples.at(-1)!.speed).toBeCloseTo(9.57, 1);
    c.toggleRecording(); // pause
    expect(c.state.snapshot().speed).toBe(0);
    c.toggleRecording();
    await run(1);
    expect(c.state.snapshot().speed).toBeLessThan(3);
    await run(10);
    trainer.dropConnection();
    trainer.refuseControl = true;
    await run(4);
    const d = c.state.distance;
    await run(10);
    expect(c.state.snapshot().speed).toBe(0);
    expect(c.state.distance).toBe(d);
    c.disconnect('trainer');
    c.dispose();
  });

  it('keeps the wind with the ride and its summary', async () => {
    const c = await rig();
    c.selectRoute(road(2000, () => 0, { from: 0, speed: 5 }));
    c.toggleRecording();
    await run(120);
    expect(c.headwind).toBeCloseTo(5, 2);
    expect(c.state.snapshot().speed).toBeCloseTo(6.73, 1);
    const done = (await c.stop())!;
    expect(done.route!.file.wind).toEqual({ from: 0, speed: 5 });
    expect(summarizeRide(done, c.settings).route!.wind).toEqual({ from: 0, speed: 5 });
    expect(c.headwind).toBe(0);
    c.dispose();
  });

  it('leaves free rides at the wheel speed', async () => {
    const trainer = new SteadyTrainer();
    const c = await rig(trainer);
    c.toggleRecording();
    await run(10);
    expect(c.state.snapshot().speed).toBeCloseTo(c.state.k * trainer.realSpeed, 2);
    c.dispose();
  });
});

describe('gradient follows the wheel speed (FR-24.6)', () => {
  it('within a second, also on a free ride', async () => {
    const trainer = new SteadyTrainer({ cadence: 60 });
    const c = await rig(trainer);
    c.toggleRecording();
    await run(3);
    const slow = trainer.lastSim.gradient;
    trainer.cadence = 100;
    await run(2.1);
    expect(trainer.lastSim.gradient).toBeGreaterThan(slow);
    expect(trainer.commandLog.every((x) => x.cw === 0 && x.windSpeed === 0)).toBe(true);
    c.dispose();
  });
});

describe('resistance check on a route', () => {
  async function climbFor(maxPct: number, wind?: Wind) {
    const c = await rig(new MockTrainer({ inclinationRange: { minPct: -10, maxPct } }));
    c.selectRoute(road(10_000, () => 0.08, wind));
    c.toggleRecording();
    await run(90);
    return c;
  }

  it('warns when the trainer holds back, from the gear speed', async () => {
    const c = await climbFor(2.7);
    expect(c.massWarning?.text).toMatch(/85 kg\. Your route time is not affected\./);
    c.dispose();
  });

  it.each([undefined, { from: 0, speed: 5 }, { from: 180, speed: 5 }])(
    'stays quiet when the resistance fits, wind %o',
    async (wind) => {
      const c = await climbFor(27, wind);
      expect(c.massWarning).toBeUndefined();
      c.dispose();
    },
  );
});
