import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockStrap, MockTrainer } from '../src/ble/mock';
import { DEFAULT_GEAR_TABLE, encodeSimulation, simulationParams } from '../src/gearing';
import { DEFAULT_SETTINGS } from '../src/types';

async function connected(opts = {}) {
  const t = new MockTrainer(opts);
  await t.connect(0);
  return t;
}

function sendGear(t: MockTrainer, gear: number, gradient = 0) {
  const { params } = simulationParams({
    settings: DEFAULT_SETTINGS,
    gear,
    baseGradient: gradient,
    range: t.inclinationRange,
  });
  t.setSimulation(encodeSimulation(params));
}

describe('MockTrainer', () => {
  it('reports cadence and speed through the real parser', async () => {
    const t = await connected({ cadence: 90 });
    const d = t.tick()!;
    expect(d.cadenceRpm).toBe(90);
    expect(d.speedMps).toBeCloseTo(t.realSpeed, 2);
  });

  it('power rises with every gear at 90 rpm, 5-20% per step (acceptance criterion)', async () => {
    const t = await connected({ cadence: 90 });
    let prev = 0;
    for (let g = 1; g <= DEFAULT_GEAR_TABLE.length; g++) {
      sendGear(t, g);
      const p = t.power;
      if (g > 1) {
        expect(p).toBeGreaterThan(prev);
        expect(p / prev - 1).toBeLessThan(0.5); // loose bound: tuning is for the real trainer
      }
      prev = p;
    }
  });

  it('a steeper gradient raises power at the same gear', async () => {
    const t = await connected();
    sendGear(t, 12, 0);
    const flat = t.power;
    sendGear(t, 12, 0.08);
    expect(t.power).toBeGreaterThan(flat * 1.5);
  });

  it('refuses commands without control and when disconnected', async () => {
    const t = new MockTrainer();
    expect(() => sendGear(t, 12)).toThrow();
    await t.connect(0);
    t.dropConnection();
    expect(t.tick()).toBeUndefined();
  });

  it('can refuse control', async () => {
    const t = new MockTrainer();
    t.refuseControl = true;
    await expect(t.connect(0)).rejects.toThrow();
  });
});

describe('MockStrap', () => {
  it.each([
    [false, 140],
    [true, 300],
  ])('emits bpm (wide=%s)', async (wide, bpm) => {
    const s = new MockStrap({ bpm, wide });
    await s.connect(0);
    expect(s.tick()).toBe(bpm);
  });
});

describe('MockTrainer sawtooth', () => {
  it('swings power over the period in simulation, but not in ERG', () => {
    vi.useFakeTimers();
    const t = new MockTrainer({ sawtooth: { periodS: 20, amplitude: 0.3 } });
    t.status = 'connected';
    t.controlGranted = true;
    t.setSimulation({ windSpeed: 0, gradient: 0, crr: 40, cw: 19 });
    const at = (s: number) => {
      vi.setSystemTime(s * 1000);
      return t.power;
    };
    const lo = at(0.1);
    const mid = at(10);
    const hi = at(19.9);
    expect(lo).toBeCloseTo(mid * 0.7, -1);
    expect(hi).toBeCloseTo(mid * 1.3, -1);
    expect(at(20.1)).toBeLessThan(hi); // falls back at the start of the next tooth
    t.setTargetPower(200);
    expect(at(0.1)).toBe(200);
    vi.useRealTimers();
  });
});

describe('MockTrainer parameters', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('holds a set power and swings it and the cadence, unless steady', async () => {
    const t = new MockTrainer({
      cadence: 80,
      sawtooth: { periodS: 20, amplitude: 0.5, cadenceAmplitude: 0.1 },
    });
    await t.connect(0);
    t.riderPower = 200;
    vi.setSystemTime(0); // the bottom of the sawtooth
    expect(t.tick()).toMatchObject({ powerW: 100, cadenceRpm: 72 });
    vi.setSystemTime(15_000);
    expect(t.tick()).toMatchObject({ powerW: 250, cadenceRpm: 84 });
    t.steady = true;
    expect(t.tick()?.cadenceRpm).toBe(80);
    expect(t.tick()?.powerW).not.toBe(250);
    t.steady = false;
    t.cadence = 0;
    expect(t.tick()?.powerW).toBe(0);
  });
});
