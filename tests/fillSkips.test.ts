import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockTrainer } from '../src/ble/mock';
import { Controller } from '../src/controller';
import { routeFromFile } from '../src/route';
import { MemoryStore } from '../src/storage';
import { DEFAULT_SETTINGS } from '../src/types';
import { parseWorkout, resolveWorkout } from '../src/workout';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-19T10:00:00Z'));
});
afterEach(() => vi.useRealTimers());

const run = (s: number) => vi.advanceTimersByTimeAsync(s * 1000);

async function rig(fillSkips: boolean) {
  const trainer = new MockTrainer({ cadence: 90, inclinationRange: { minPct: -10, maxPct: 20 } });
  const c = new Controller({
    settings: { ...DEFAULT_SETTINGS },
    store: new MemoryStore(),
    createTrainer: async () => trainer,
    createStrap: async () => {
      throw new Error('no strap');
    },
    fillSkips,
  });
  c.softStart = false;
  await c.connect('trainer');
  await run(0.3);
  return c;
}

const wo = () => {
  const d = parseWorkout({
    name: 'W',
    segments: [
      { type: 'steady', name: 'A', seconds: 600, watts: 150 },
      { type: 'steady', name: 'B', seconds: 300, watts: 220 },
    ],
  });
  if (!d.ok) throw new Error(d.error);
  const r = resolveWorkout(d.value, {});
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

describe('Skip with fillSkips (mock mode)', () => {
  it('records the rest of a workout step at its target', async () => {
    const c = await rig(true);
    c.selectWorkout(wo());
    c.toggleRecording();
    await run(5);
    const n = c.recorder.timerSeconds;
    c.skip();
    expect(c.recorder.timerSeconds).toBe(600);
    expect(c.currentStep?.name).toBe('B');
    const s = c.recorder.ride!.samples;
    expect(s[599]?.target).toBe(150);
    expect(s[n]?.power).toBe(150);
    expect(c.recorder.ride!.workout?.skips).toHaveLength(0);
    // the clock keeps going: time stays in order after the filled part
    await run(3);
    const t = c.recorder.ride!.samples.map((x) => x.t);
    expect(t.every((v, i) => i === 0 || v > (t[i - 1] as number))).toBe(true);
    c.skip();
    expect(c.workoutComplete).toBe(true);
    expect(c.recorder.timerSeconds).toBe(900);
    await c.toggleRecording();
    c.dispose();
  });

  it('without fillSkips the step is cut short, as before', async () => {
    const c = await rig(false);
    c.selectWorkout(wo());
    c.toggleRecording();
    await run(5);
    c.skip();
    expect(c.recorder.timerSeconds).toBeLessThan(10);
    expect(c.recorder.ride!.workout?.skips).toHaveLength(1);
    c.dispose();
  });

  it('records the ride up to the next gradient change', async () => {
    const c = await rig(true);
    const slopes = [...Array(12).fill(0.0), ...Array(16).fill(0.06)];
    const elevation = [1000];
    for (const g of slopes) elevation.push((elevation.at(-1) as number) + 25 * g);
    const M = (Math.PI / 180) * 6_371_008.8;
    const r = routeFromFile({
      format: 'trainer-app-route',
      version: 1,
      name: 'Flat then up',
      step: 25,
      elevation,
      lat: elevation.map((_, i) => Math.round((47 + (i * 25) / M) * 1e5) / 1e5),
      lon: elevation.map(() => 8),
    });
    if (!r.ok) throw new Error(r.error);
    c.selectRoute(r.value.route);
    c.toggleRecording();
    await run(4);
    expect(c.canSkipRoute).toBe(true);
    c.skip();
    const ride = c.recorder.ride!;
    expect(ride.route?.skipped ?? 0).toBe(0);
    expect(c.state.distance).toBeGreaterThanOrEqual(290);
    expect(ride.samples.at(-1)?.altitude).toBeDefined();
    expect(c.canSkipRoute).toBe(false);
    c.dispose();
  });
});
