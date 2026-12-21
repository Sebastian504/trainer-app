import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockTrainer } from '../src/ble/mock';
import { Controller } from '../src/controller';
import { simulationParams } from '../src/gearing';
import { buildProfile } from '../src/profile';
import { samplesCsv, summarizeRide } from '../src/rideSummary';
import { loadSettings } from '../src/settings';
import { RideState } from '../src/state';
import { MemoryStore } from '../src/storage';
import { DEFAULT_SETTINGS, type Ride, type Settings } from '../src/types';

const range = { minPct: -10, maxPct: 20 };
const physical: Settings = { ...DEFAULT_SETTINGS, gearing: 'physical' };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-21T10:00:00Z'));
});
afterEach(() => vi.useRealTimers());

async function rig(settings: Settings = physical) {
  const trainer = new MockTrainer();
  const c = new Controller({
    settings: { ...settings },
    store: new MemoryStore(),
    createTrainer: async () => trainer,
    createStrap: async () => {
      throw new Error('no strap');
    },
  });
  await c.connect('trainer');
  await vi.advanceTimersByTimeAsync(0);
  return { c, trainer };
}

describe('physical gears: simulation', () => {
  it('mode A sends the road with k = 1, whatever the gear and the chainring', () => {
    const settings: Settings = { ...physical, riderMass: 65, bikeMass: 10, trainerMass: 75 };
    for (const gear of [1, 12, 24]) {
      const r = simulationParams({
        settings: { ...settings, chainring: 53, cog: 11 },
        gear,
        baseGradient: 0.05,
        range,
      });
      // m = M, so the slope is the road gradient
      expect(r.params.gradientPct).toBeCloseTo(5, 6);
      expect(r.params.cw).toBeCloseTo(0.5 * 1.2 * settings.cda, 6);
    }
  });

  it('keeps the mass correction', () => {
    const settings: Settings = { ...physical, riderMass: 90, bikeMass: 10, trainerMass: 75 };
    const r = simulationParams({ settings, gear: 12, baseGradient: 0.05, range });
    const expected = ((100 / 75) * (0.05 + settings.crr) - settings.crr) * 100;
    expect(r.params.gradientPct).toBeCloseTo(expected, 6);
  });

  it('mode B folds the drag into the gradient with k = 1', () => {
    const settings: Settings = { ...physical, gearingMode: 'B', riderMass: 65, bikeMass: 10 };
    const r = simulationParams({ settings, gear: 3, baseGradient: 0, realSpeedMps: 10, range });
    const cw = 0.5 * 1.2 * settings.cda;
    expect(r.params.cw).toBe(0);
    expect(r.params.gradientPct).toBeCloseTo(((cw * 100) / (75 * 9.80665)) * 100, 6);
  });

  it('virtual speed is the trainer speed', () => {
    const st = new RideState(physical);
    st.updateBike({ speedMps: 7 });
    expect(st.k).toBe(1);
    expect(st.snapshot().speed).toBe(7);
  });
});

describe('physical gears: settings', () => {
  it('saved settings without the field read as virtual', () => {
    localStorage.setItem('trainer-app.settings', JSON.stringify({ chainring: 50 }));
    expect(loadSettings().gearing).toBe('virtual');
    localStorage.setItem('trainer-app.settings', JSON.stringify({ gearing: 'nonsense' }));
    expect(loadSettings().gearing).toBe('virtual');
    localStorage.setItem('trainer-app.settings', JSON.stringify({ gearing: 'physical' }));
    expect(loadSettings().gearing).toBe('physical');
    localStorage.clear();
  });
});

describe('physical gears: controller', () => {
  it('ignores shifts and the calibration ride', async () => {
    const { c } = await rig();
    const gear = c.state.gear;
    c.shift(1);
    c.shift(-1);
    expect(c.state.gear).toBe(gear);
    c.startCalibration();
    expect(c.calibration).toBeUndefined();
    c.dispose();
  });

  it('sends k = 1 to the trainer', async () => {
    const { c, trainer } = await rig({ ...physical, riderMass: 65, bikeMass: 10 });
    c.changeGradient(5);
    await vi.advanceTimersByTimeAsync(500);
    expect(trainer.lastSim?.gradient).toBe(Math.round(c.state.gradient * 100 * 100));
    c.dispose();
  });

  it('keeps the gearing during a ride', async () => {
    const { c } = await rig();
    c.toggleRecording();
    c.updateSettings({ ...c.settings, gearing: 'virtual' });
    expect(c.settings.gearing).toBe('physical');
    c.toggleRecording(); // pause
    c.updateSettings({ ...c.settings, gearing: 'virtual' });
    expect(c.settings.gearing).toBe('physical');
    await c.stop();
    c.updateSettings({ ...c.settings, gearing: 'virtual' });
    expect(c.settings.gearing).toBe('virtual');
    c.dispose();
  });

  it('marks the ride as physical', async () => {
    const { c } = await rig();
    c.toggleRecording();
    expect(c.recorder.ride?.gearing).toBe('physical');
    c.dispose();
    const v = await rig({ ...DEFAULT_SETTINGS });
    v.c.toggleRecording();
    expect(v.c.recorder.ride?.gearing).toBeUndefined();
    v.c.dispose();
  });
});

describe('physical gears: files', () => {
  const T0 = Date.UTC(2026, 11, 21, 10);
  const ride = (extra: Partial<Ride> = {}): Ride => ({
    id: 'r',
    startedAt: T0,
    samples: [
      { t: T0, power: 200, cadence: 90, speed: 8, distance: 8, gear: 12, gradient: 0.02 },
      { t: T0 + 1000, power: 200, cadence: 90, speed: 8, distance: 16, gear: 12, gradient: 0.02 },
    ],
    events: [
      { t: T0, type: 'start' },
      { t: T0 + 2000, type: 'stop' },
    ],
    status: 'stopped',
    endedAt: T0 + 2000,
    ...extra,
  });

  it('the CSV has no gear column', () => {
    const phys = samplesCsv(ride({ gearing: 'physical' })).split('\n');
    expect(phys[0]).not.toContain('gear');
    expect(phys[0]!.split(',')).toHaveLength(phys[1]!.split(',').length);
    expect(samplesCsv(ride()).split('\n')[0]).toContain('gear');
  });

  it('the summary names the gearing and leaves out the virtual bike', () => {
    const p = summarizeRide(ride({ gearing: 'physical' }), physical).setup;
    expect(p.gearing).toBe('physical');
    expect(p).not.toHaveProperty('chainringTeeth');
    expect(p).not.toHaveProperty('gearPreset');
    const v = summarizeRide(ride(), DEFAULT_SETTINGS).setup;
    expect(v).toMatchObject({ gearing: 'virtual', chainringTeeth: 34, cogTeeth: 14 });
  });

  it('the profile export carries the gearing', () => {
    const profile = { efforts: [] } as unknown as Parameters<typeof buildProfile>[1];
    expect(buildProfile(physical, profile)).toMatchObject({ gearing: 'physical' });
    expect(buildProfile(physical, profile)).not.toHaveProperty('chainringTeeth');
    expect(buildProfile(DEFAULT_SETTINGS, profile)).toMatchObject({
      gearing: 'virtual',
      chainringTeeth: 34,
    });
  });
});
