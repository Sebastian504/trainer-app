import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockTrainer, type MockTrainerOptions } from '../src/ble/mock';
import { Controller } from '../src/controller';
import { MemoryStore } from '../src/storage';
import { effectiveRange, TrainerProfiles } from '../src/trainerProfile';
import {
  fitMass,
  gradientResult,
  gradientSteps,
  MASS_STEPS,
  type MassReading,
} from '../src/trainerTest';
import { DEFAULT_SETTINGS } from '../src/types';

const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  };
};

/** A repeatable random source, so that noisy tests do not come and go */
function seeded(seed = 1) {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647;
}

/** Perfect readings at 5 m/s from a trainer of this mass */
function readings(mass: number, change?: (r: MassReading, n: number) => MassReading) {
  return MASS_STEPS.flatMap((pct, step) =>
    Array.from({ length: 20 }, (_, i) => {
      const r = { step, speed: 5, power: mass * 9.80665 * (pct / 100 + 0.004) * 5 };
      return change ? change(r, step * 20 + i) : r;
    }),
  );
}

describe('TrainerProfiles', () => {
  it('gives the old setting to the first profile only', () => {
    const storage = memory();
    new TrainerProfiles(storage, 82);
    // kept over a restart before a trainer connects
    const store = new TrainerProfiles(storage, 75);
    expect(store.connect('A').profile.trainerMass).toBe(82);
    expect(store.connect('B').profile.trainerMass).toBe(75);
    expect(store.connect('A').isNew).toBe(false);
  });

  it('deletes a profile', () => {
    const store = new TrainerProfiles(memory());
    store.connect('A', { model: 'RCR' });
    expect(store.get('A')?.model).toBe('RCR');
    store.delete('A');
    expect(store.get('A')).toBeUndefined();
    expect(store.connect('A').isNew).toBe(true);
  });

  it('limits to a measured maximum, and never lowers it for "at least"', () => {
    const range = { minPct: 0, maxPct: 20 };
    const of = (pct: number, atLeast?: boolean) =>
      effectiveRange(range, { trainerMass: 75, maxGradient: { pct, atLeast } }).maxPct;
    expect(effectiveRange(range, undefined)).toEqual(range);
    expect(of(12)).toBe(12);
    expect(of(24)).toBe(24);
    expect(of(8, true)).toBe(20);
    expect(of(22, true)).toBe(22);
  });
});

describe('fitMass', () => {
  const refusal = (r: MassReading[]) => {
    const result = fitMass(r);
    return result.ok ? `mass ${result.mass}` : result.reason;
  };

  it('finds the mass', () => {
    expect(fitMass(readings(75))).toMatchObject({ ok: true, mass: 75 });
  });
  it('refuses too few readings', () => {
    expect(refusal(readings(75).filter((r) => r.step !== 3))).toMatch(/not enough/);
  });
  it('refuses an unsteady speed', () => {
    const r = readings(75, (x, n) => ({ ...x, speed: n % 2 ? 4 : 6 }));
    expect(refusal(r)).toMatch(/speed varied/);
  });
  it('refuses a poor fit', () => {
    const random = seeded();
    const r = readings(75, (x) => ({ ...x, power: x.power + (random() - 0.5) * 120 }));
    expect(refusal(r)).toMatch(/straight line/);
  });
  it('refuses when up and down disagree', () => {
    const r = readings(75, (x) => (x.step > 3 ? { ...x, power: x.power * 0.8 + 25 } : x));
    expect(refusal(r)).toMatch(/disagree/);
  });
  it('refuses a mass out of range', () => {
    expect(refusal(readings(20))).toMatch(/outside 30 to 150/);
    expect(refusal(readings(190))).toMatch(/outside 30 to 150/);
  });
});

describe('gradientResult', () => {
  const steps = gradientSteps(20);
  const measured = (n: number, max = Infinity) =>
    steps.slice(0, n).map((pct) => ({ pct, force: 75 * 9.80665 * (Math.min(pct, max) / 100) }));

  it('goes to the reported maximum plus 4 %', () => {
    expect(steps.at(-1)).toBe(24);
    expect(gradientSteps(27).at(-1)).toBe(31);
    expect(gradientResult(measured(steps.length), steps, 75)).toEqual({
      done: true,
      result: { pct: 24 },
    });
  });
  it('ends when the force stops rising', () => {
    expect(gradientResult(measured(7, 12), steps, 75).done).toBe(false);
    expect(gradientResult(measured(8, 12), steps, 75)).toEqual({
      done: true,
      result: { pct: 12 },
    });
  });
  it('says "at least" when the rider stops first', () => {
    expect(gradientResult(measured(4), steps, 75, 'rider').result).toEqual({
      pct: 6,
      atLeast: true,
    });
    expect(gradientResult(measured(1), steps, 75, 'rider').result).toBeUndefined();
  });
});

describe('the trainer test ride', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-23T10:00:00Z'));
    vi.stubGlobal('localStorage', memory());
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  // about 18 km/h at the mock's ratio
  const CADENCE = 59;

  async function rig(options: MockTrainerOptions = {}, trainers = new TrainerProfiles(memory())) {
    let trainer = new MockTrainer({ cadence: CADENCE, random: seeded(), ...options });
    const store = new MemoryStore();
    const c = new Controller({
      settings: { ...DEFAULT_SETTINGS },
      store,
      trainers,
      createTrainer: async () => trainer,
      createStrap: async () => {
        throw new Error('no strap');
      },
    });
    await c.connect('trainer');
    await vi.advanceTimersByTimeAsync(2000);
    return {
      c,
      store,
      trainer,
      trainers,
      swap: async (next: MockTrainer) => {
        c.disconnect('trainer');
        trainer = next;
        await c.connect('trainer');
      },
    };
  }
  const run = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);
  const PART_1_S = 20 + 7 * 30 + 1;

  for (const mass of [60, 75, 95]) {
    for (const noise of [0, 0.05]) {
      it(`finds ${mass} kg within 3 % with ${noise * 100} % noise`, async () => {
        const { c, store } = await rig({ trainerMass: mass, noise });
        expect(c.startTrainerTest('mass')).toBe(true);
        await run(PART_1_S);
        const result = c.trainerTest?.mass;
        expect(result?.ok).toBe(true);
        if (result?.ok) expect(Math.abs(result.mass / mass - 1)).toBeLessThan(0.03);
        c.saveTrainerTest();
        expect(c.settings.trainerMass).toBe(result?.ok && result.mass);
        expect(c.trainerProfile?.testedAt).toBeDefined();
        expect(await store.listHistory()).toEqual([]);
        expect(await store.loadInProgress()).toBeUndefined();
        c.dispose();
      });
    }
  }

  it('sends only its own gradients, and the app’s again afterwards', async () => {
    const { c, trainer } = await rig();
    c.startTrainerTest('mass');
    const from = trainer.commandLog.length - 1;
    await run(PART_1_S - 2);
    const sent = trainer.commandLog.slice(from).map((s) => s.gradient);
    expect(new Set(sent)).toEqual(new Set([100, 200, 300, 400]));
    c.toggleRecording();
    expect(c.recorder.status).toBe('idle');
    await run(5);
    expect(trainer.lastSim.gradient).toBeLessThan(100);
    c.dispose();
  });

  it('changes nothing when stopped, refused, or disconnected', async () => {
    const { c, trainer, trainers } = await rig();
    const before = trainers.get('Mock trainer');
    c.startTrainerTest('mass');
    await run(60);
    c.trainerTest?.stop();
    expect(c.trainerTest?.phase).toBe('cancelled');
    c.saveTrainerTest();
    trainer.cadence = 0;
    c.startTrainerTest('mass');
    await run(PART_1_S);
    expect(c.trainerTest?.mass?.ok).toBe(false);
    c.saveTrainerTest();
    c.startTrainerTest('mass');
    trainer.dropConnection();
    expect(c.trainerTest?.phase).toBe('cancelled');
    expect(trainers.get('Mock trainer')).toEqual(before);
    c.dispose();
  });

  it('saves only what the test measured', async () => {
    const { c } = await rig();
    c.setTrainerMass(82);
    c.startTrainerTest('gradient');
    await run(3 * 20);
    c.trainerTest?.stop();
    c.saveTrainerTest();
    expect(c.trainerProfile).toMatchObject({
      trainerMass: 82,
      maxGradient: { pct: 4, atLeast: true },
    });
    expect(c.testLog.join('\n')).toContain('Highest gradient test (Mock trainer): at least 4 %');
    c.startTrainerTest('mass');
    c.trainerTest?.stop();
    expect(c.testLog.at(-1)).toContain('Trainer mass test (Mock trainer): stopped, no result');
    c.startCalibration();
    c.calibration?.cancel();
    expect(c.testLog.at(-1)).toContain('Calibration ride cancelled: 0 steps');
    c.dispose();
  });

  it('finds that a trainer reporting 20 % delivers 12 %', async () => {
    const { c, trainer } = await rig({ maxDeliveredPct: 12, noise: 0.05 });
    trainer.cadence = 40;
    c.startTrainerTest('gradient');
    await run(12 * 20);
    expect(c.trainerTest?.phase).toBe('done');
    const max = c.trainerTest?.maxGradient;
    expect(Math.abs((max?.pct ?? 0) - 12)).toBeLessThanOrEqual(2);
    expect(max?.atLeast).toBeUndefined();
    c.saveTrainerTest();
    expect(c.range.maxPct).toBe(max?.pct);
    // and the resistance is now limited there
    c.state.gear = 24;
    c.state.gradient = 0.15;
    await run(3);
    expect(c.limited).toBe(true);
    expect(trainer.lastSim.gradient).toBe((max?.pct ?? 0) * 100);
    c.dispose();
  });

  it('applies the profile of each trainer before the first command', async () => {
    const trainers = new TrainerProfiles(memory());
    trainers.update('B', { trainerMass: 90, maxGradient: { pct: 1 } });
    const { c, swap } = await rig({ name: 'A', deviceInfo: { model: 'D100' } }, trainers);
    expect(c.settings.trainerMass).toBe(75);
    expect(c.testOffer?.text).toContain('A');
    expect(trainers.get('A')?.model).toBe('D100');
    c.state.gradient = 0.08;
    const offer = c.testOffer;

    const b = new MockTrainer({ name: 'B' });
    await swap(b);
    expect(c.settings.trainerMass).toBe(90);
    expect(c.testOffer).toBe(offer);
    await run(1);
    expect(b.commandLog[0]?.gradient).toBe(100);

    b.dropConnection();
    b.commandLog.length = 0;
    trainers.update('B', { maxGradient: { pct: 2 } });
    await run(3);
    expect(b.commandLog[0]?.gradient).toBe(200);
    c.dispose();
  });

  it('keeps a typed mass in the profile, and forgets a deleted one', async () => {
    const { c, trainers } = await rig();
    c.setTrainerMass(81);
    // an older copy of the settings does not undo it
    c.updateSettings({ ...c.settings, trainerMass: 75 });
    expect(c.settings.trainerMass).toBe(81);
    expect(trainers.get('Mock trainer')?.trainerMass).toBe(81);
    c.deleteTrainerProfile();
    expect(trainers.get('Mock trainer')).toBeUndefined();
    expect(c.settings.trainerMass).toBe(75);
    c.dispose();
  });
});
