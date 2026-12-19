import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockTrainer } from '../src/ble/mock';
import {
  MAX_STEP_PCT,
  MIN_STEP_PCT,
  predictedPower,
  stepDelta,
  summariseStep,
  summarise,
  toCsv,
} from '../src/calibration';
import { Controller } from '../src/controller';
import { MemoryStore } from '../src/storage';
import { DEFAULT_SETTINGS } from '../src/types';

describe('calibration maths', () => {
  it('averages readings and ignores missing ones', () => {
    const s = summariseStep([
      { power: 100, cadence: 90 },
      { power: 200, cadence: 90 },
      { power: 0, cadence: 0 }, // freewheeling
      { power: 300 }, // no cadence reading
    ]);
    expect(s).toMatchObject({ power: 150, cadence: 90, samples: 2 });
    expect(summariseStep([]).power).toBeUndefined();
  });

  it('flags steps outside 5-20%', () => {
    expect(stepDelta(100, 112)).toMatchObject({ stepOk: true });
    expect(stepDelta(100, 103).stepOk).toBe(false);
    expect(stepDelta(100, 130).stepOk).toBe(false);
    expect(stepDelta(undefined, 100)).toEqual({});
    expect(MIN_STEP_PCT).toBe(5);
    expect(MAX_STEP_PCT).toBe(20);
  });

  it('predicts power from the simulation the way the trainer applies it', () => {
    // k = 1 (28/14 = gear 12), m = M: power = (M g crr + cw v^2) v at 0 %
    const settings = { ...DEFAULT_SETTINGS, chainring: 28, cog: 14, riderMass: 65, bikeMass: 10 };
    const v = 5;
    const expected = (75 * 9.80665 * 0.004 + 0.192 * v * v) * v;
    expect(predictedPower(settings, 12, v, { minPct: -10, maxPct: 20 })).toBeCloseTo(expected, 3);
  });

  it('summarises a run', () => {
    const base = { ratio: 1, k: 1, samples: 5, cadenceOk: true, valid: true, limited: false };
    const sum = summarise([
      { ...base, gear: 1, power: 100 },
      { ...base, gear: 2, power: 110, deltaPct: 10, stepOk: true, vsPredicted: 1 },
      { ...base, gear: 3, power: 112, deltaPct: 2, stepOk: false, vsPredicted: 0.9 },
    ]);
    expect(sum).toMatchObject({ steps: 3, withDelta: 2, inRange: 1, rising: true });
  });
});

describe('calibration ride with the mock trainer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-19T10:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  async function rig() {
    const trainer = new MockTrainer({ cadence: 90 });
    const c = new Controller({
      settings: { ...DEFAULT_SETTINGS },
      store: new MemoryStore(),
      createTrainer: async () => trainer,
      createStrap: async () => {
        throw new Error('no strap');
      },
    });
    await c.connect('trainer');
    await vi.advanceTimersByTimeAsync(2000);
    return { c, trainer };
  }

  it('steps through all 24 gears, locks shifting, and restores gear and gradient', async () => {
    const { c } = await rig();
    c.state.gear = 15;
    c.changeGradient(4); // +2 %
    c.startCalibration();
    expect(c.calibration!.running).toBe(true);
    c.shift(1);
    expect(c.state.gear).toBe(1); // locked: calibration set gear 1
    expect(c.state.gradient).toBe(0);

    await vi.advanceTimersByTimeAsync(24 * 25 * 1000 + 31_000);
    const cal = c.calibration!;
    expect(cal.status).toBe('done');
    expect(cal.results).toHaveLength(24);
    expect(c.state.gear).toBe(15);
    expect(c.state.gradient).toBeCloseTo(0.02, 10);

    const powers = cal.results.map((r) => r.power!);
    expect(powers.every((p) => p > 0)).toBe(true);
    // at 0 % the low gears need only a few watts, so whole-watt rounding can tie there
    powers.slice(1).forEach((p, i) => expect(p).toBeGreaterThanOrEqual(powers[i]!));
    powers.slice(10).forEach((p, i) => expect(p).toBeGreaterThan(powers[9 + i]!));
    // the mock applies the model exactly, so measured/model is close to 1
    for (const r of cal.results) {
      expect(r.cadenceOk).toBe(true);
      // c_w is sent in 0.01 kg/m steps, so the lowest gears (a few watts) can be off by ~15 %
      const tol = r.gear >= 6 ? 0.1 : 0.25;
      expect(Math.abs(r.vsPredicted! - 1)).toBeLessThan(tol);
    }
  });

  it('shows measured/model far below 1 in high gears when the trainer ignores c_w', async () => {
    const { c, trainer } = await rig();
    trainer.honourCrrAndCw = false;
    c.startCalibration();
    await vi.advanceTimersByTimeAsync(24 * 25 * 1000 + 31_000);
    const last = c.calibration!.results.at(-1)!;
    expect(last.vsPredicted).toBeLessThan(0.3);
  });

  it('cancel restores gear and gradient', async () => {
    const { c } = await rig();
    c.state.gear = 9;
    c.startCalibration();
    await vi.advanceTimersByTimeAsync(80_000);
    c.calibration!.cancel();
    expect(c.calibration!.status).toBe('cancelled');
    expect(c.state.gear).toBe(9);
    expect(c.calibration!.results.length).toBe(2); // 30 s lead-in, then two 25 s steps
  });

  it('ignores freewheeling steps and gives them no delta; normalises small cadence drift', async () => {
    const { c, trainer } = await rig();
    c.startCalibration();
    await vi.advanceTimersByTimeAsync(30_000 + 25_000 * 2); // lead-in, gears 1 and 2
    trainer.cadence = 0; // freewheel through gear 3
    await vi.advanceTimersByTimeAsync(25_000);
    trainer.cadence = 93; // a bit fast in gear 4
    await vi.advanceTimersByTimeAsync(25_000);
    trainer.cadence = 90;
    await vi.advanceTimersByTimeAsync(25_000 * 2);
    const r = c.calibration!.results;
    expect(r[2]).toMatchObject({ valid: false, samples: 0 });
    expect(r[2]!.deltaPct).toBeUndefined();
    expect(r[3]!.valid).toBe(true);
    expect(r[3]!.deltaPct).toBeUndefined(); // previous step was invalid
    expect(r[3]!.powerNorm!).toBeLessThan(r[3]!.power!); // 93 rpm scaled back to 90
    expect(r[4]!.deltaPct).toBeDefined();
    c.calibration!.cancel();
  });

  it('spins up for 30 s in gear 1 before anything is measured', async () => {
    const { c } = await rig();
    c.startCalibration();
    await vi.advanceTimersByTimeAsync(29_000);
    expect(c.calibration!.leadIn).toBeGreaterThan(0);
    expect(c.calibration!.results).toHaveLength(0);
    expect(c.state.gear).toBe(1);
    await vi.advanceTimersByTimeAsync(2_000 + 25_000);
    expect(c.calibration!.results).toHaveLength(1);
    c.calibration!.cancel();
  });

  it('can ride at a chosen gradient, and the model follows it', async () => {
    const { c } = await rig();
    c.state.gradient = 0.01;
    c.calibrationGradient = 0.03;
    c.startCalibration();
    expect(c.state.gradient).toBeCloseTo(0.03, 10);
    expect(c.calibration!.gradient).toBeCloseTo(0.03, 10);
    await vi.advanceTimersByTimeAsync(24 * 25 * 1000 + 31_000);
    const cal = c.calibration!;
    expect(cal.status).toBe('done');
    // the mock applies the model exactly, so it still matches at every valid gear
    for (const r of cal.results.filter((x) => x.gear >= 6)) {
      expect(Math.abs(r.vsPredicted! - 1)).toBeLessThan(0.1);
    }
    expect(c.state.gradient).toBeCloseTo(0.01, 10); // restored
    expect(toCsv(cal.results, c.settings, cal.gradient).split('\n')[0]).toMatch(/gradient=3.0%/);
    // more power than the flat ride in the lowest gear
    expect(cal.results[0]!.power!).toBeGreaterThan(30);
  });

  it('refuses to start without a trainer', () => {
    const c = new Controller({
      settings: { ...DEFAULT_SETTINGS },
      store: new MemoryStore(),
      createTrainer: async () => new MockTrainer(),
      createStrap: async () => {
        throw new Error('x');
      },
    });
    c.startCalibration();
    expect(c.error).toMatch(/Connect the trainer/);
    expect(c.calibration).toBeUndefined();
  });

  it('writes a CSV with a settings line and one row per gear', async () => {
    const { c } = await rig();
    c.startCalibration();
    await vi.advanceTimersByTimeAsync(24 * 25 * 1000 + 31_000);
    const lines = toCsv(c.calibration!.results, c.settings).trim().split('\n');
    expect(lines[0]).toMatch(/^# calibration .* mode=A gradient=0.0% trainerMass=75/);
    expect(lines[1]).toMatch(/^gear,ratio,k,power_w/);
    expect(lines).toHaveLength(2 + 24);
    expect(lines[2]!.split(',')).toHaveLength(12);
  });
});
