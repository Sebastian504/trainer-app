import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockTrainer } from '../src/ble/mock';
import {
  Controller,
  MIN_TARGET_W,
  NUDGE_W,
  SOFT_RAMP_W_PER_S,
  SOFT_START_W,
} from '../src/controller';
import { MemoryStore } from '../src/storage';
import { DEFAULT_SETTINGS } from '../src/types';
import { parseWorkout, resolveWorkout } from '../src/workout';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-20T10:00:00Z'));
});
afterEach(() => vi.useRealTimers());

function resolved(json: unknown) {
  const d = parseWorkout(json);
  if (!d.ok) throw new Error(d.error);
  const r = resolveWorkout(d.value, {});
  if (!r.ok) throw new Error(r.error);
  return r.value;
}
const WORKOUT = {
  name: 'x',
  segments: [
    { type: 'steady', name: 'Warm-up', seconds: 60, watts: 150 },
    { type: 'max', name: 'Test', seconds: 30, ftpEstimate: true },
    { type: 'steady', name: 'Test step', seconds: 30, watts: 200, control: 'erg' },
  ],
};
const TEST_STEP = {
  name: 'y',
  segments: [
    {
      type: 'ramp',
      name: 'T',
      seconds: 120,
      from: 200,
      perMinute: 20,
      control: 'erg',
      ftpEstimate: true,
    },
  ],
};

async function rig(cadence: number, workout: unknown = WORKOUT) {
  const trainer = new MockTrainer({ cadence });
  const c = new Controller({
    settings: { ...DEFAULT_SETTINGS },
    store: new MemoryStore(),
    createTrainer: async () => trainer,
    createStrap: async () => {
      throw new Error('no strap');
    },
  });
  await c.connect('trainer');
  await vi.advanceTimersByTimeAsync(300);
  c.selectWorkout(resolved(workout));
  c.toggleRecording();
  return { c, trainer };
}
const run = (s: number) => vi.advanceTimersByTimeAsync(s * 1000);

describe('soft start of ERG', () => {
  it('holds a low power at a standstill and does not ramp up', async () => {
    const { c, trainer } = await rig(0);
    await run(10);
    expect(trainer.targetPower).toBe(SOFT_START_W);
    expect(c.softStarting).toBe(true);
    expect(c.currentTarget).toBe(150); // shown and recorded as planned
    c.dispose();
  });

  it('rises to the target once the rider pedals', async () => {
    const { c, trainer } = await rig(0);
    await run(3);
    trainer.cadence = 80;
    await run(5);
    const mid = trainer.targetPower!;
    expect(mid).toBeGreaterThan(SOFT_START_W);
    expect(mid).toBeLessThan(150);
    await run(15);
    expect(trainer.targetPower).toBe(150);
    expect(c.softStarting).toBe(false);
    expect(SOFT_RAMP_W_PER_S).toBeGreaterThan(0);
    c.dispose();
  });

  it('starts again after the rider stops pedalling', async () => {
    const { c, trainer } = await rig(90);
    await run(20);
    expect(trainer.targetPower).toBe(150);
    trainer.cadence = 0;
    await run(4);
    expect(trainer.targetPower).toBe(SOFT_START_W);
    trainer.cadence = 90;
    await run(20);
    expect(trainer.targetPower).toBe(150);
    c.dispose();
  });
});

describe('changing the target of an ERG step', () => {
  it('Harder and Easier move the target by 5 W, for that step only', async () => {
    const { c, trainer } = await rig(90);
    await run(20);
    expect(c.canNudge).toBe(true);
    c.shift(-1);
    c.shift(-1);
    expect(c.currentTarget).toBe(150 - 2 * NUDGE_W);
    await run(2);
    expect(trainer.targetPower).toBe(140);
    c.shift(1);
    await run(2);
    expect(trainer.targetPower).toBe(145);
    // the next step is ridden as planned
    c.skip();
    await run(1);
    expect(c.currentStep?.name).toBe('Test');
    c.skip();
    await run(15);
    expect(c.currentStep?.name).toBe('Test step');
    expect(c.nudgeWatts).toBe(0);
    expect(c.currentTarget).toBe(200);
    c.dispose();
  });

  it('never goes below the minimum target', async () => {
    const { c } = await rig(90);
    await run(2);
    for (let i = 0; i < 40; i++) c.shift(-1);
    expect(c.currentTarget).toBe(MIN_TARGET_W);
    c.dispose();
  });

  it('leaves a test step as planned', async () => {
    const { c, trainer } = await rig(90, TEST_STEP);
    await run(20);
    expect(c.ergActive).toBe(true);
    expect(c.canNudge).toBe(false);
    const before = c.currentTarget!;
    expect(before).toBeGreaterThanOrEqual(200);
    c.shift(-1);
    expect(c.currentTarget).toBeGreaterThanOrEqual(before);
    expect(trainer.targetPower).toBeGreaterThanOrEqual(200);
    c.dispose();
  });
});
