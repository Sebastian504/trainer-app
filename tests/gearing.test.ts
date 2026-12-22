import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GEAR_TABLE,
  GEAR_PRESETS,
  clampGear,
  encodeSimulation,
  gearTable,
  isGearPreset,
  presetRange,
  simulationParams,
} from '../src/gearing';
import { RideState } from '../src/state';
import { DEFAULT_SETTINGS } from '../src/types';

const range = { minPct: -10, maxPct: 20 };

describe('gearing', () => {
  it('has 24 gears', () => expect(DEFAULT_GEAR_TABLE).toHaveLength(24));
  it('clamps gear index', () => {
    expect(clampGear(0)).toBe(1);
    expect(clampGear(99)).toBe(24);
  });
  it('mode A: k=1, m=M reduces to the base gradient', () => {
    const settings = { ...DEFAULT_SETTINGS, chainring: 28, cog: 14, riderMass: 65, bikeMass: 10 };
    // gear 12 ratio 2.00 == real ratio 2.00 -> k = 1, m = M = 75
    const r = simulationParams({ settings, gear: 12, baseGradient: 0.05, range });
    expect(r.params.gradientPct).toBeCloseTo(5, 6);
    expect(r.params.cw).toBeCloseTo(0.5 * 1.2 * 0.32, 6);
    expect(r.limited).toBe(false);
  });
  it('limits to the inclination range', () => {
    const r = simulationParams({ settings: DEFAULT_SETTINGS, gear: 24, baseGradient: 0.15, range });
    expect(r.params.gradientPct).toBe(20);
    expect(r.limited).toBe(true);
  });
  it('sends descents even if the range starts at 0 %, down to -10 %', () => {
    const at = (baseGradient: number) =>
      simulationParams({
        settings: { ...DEFAULT_SETTINGS, gearing: 'physical' },
        gear: 12,
        baseGradient,
        range: { minPct: 0, maxPct: 27 },
      });
    expect(at(-0.05).params.gradientPct).toBeLessThan(-5);
    expect(at(-0.05).limited).toBe(false);
    expect(at(-0.15).params.gradientPct).toBe(-10);
    expect(at(-0.15).limited).toBe(true);
  });
  it('encodes to FTMS units', () => {
    expect(encodeSimulation({ windSpeed: 0, gradientPct: 5.5, crr: 0.004, cw: 0.19 })).toEqual({
      windSpeed: 0,
      gradient: 550,
      crr: 40,
      cw: 19,
    });
  });
});

describe('gear presets', () => {
  it('offers the default and nine ring and cassette combinations', () => {
    expect(GEAR_PRESETS).toHaveLength(10);
    expect(GEAR_PRESETS).toContain('50/34 11-34');
    expect(isGearPreset('50/34 11-34')).toBe(true);
    expect(isGearPreset('50/34 11-99')).toBe(false);
  });
  it('keeps the default table as it was', () => {
    expect(gearTable('default')).toBe(DEFAULT_GEAR_TABLE);
  });
  it('spans small ring on the big cog up to big ring on the small cog', () => {
    const r = presetRange('50/34 11-34');
    expect(r.low).toBeCloseTo(1.0, 6);
    expect(r.high).toBeCloseTo(50 / 11, 6);
    expect(presetRange('46/30 11-34').low).toBeCloseTo(30 / 34, 6);
    expect(presetRange('53/39 10-32').high).toBeCloseTo(5.3, 6);
  });
  it('builds 24 rising ratios with even steps for every preset', () => {
    for (const p of GEAR_PRESETS) {
      const t = gearTable(p);
      expect(t).toHaveLength(24);
      const { low, high } = presetRange(p);
      expect(t[0]).toBeCloseTo(low, 2);
      expect(t[23]).toBeCloseTo(high, 2);
      const steps = t.slice(1).map((v, i) => v / (t[i] as number));
      for (const x of steps) expect(x).toBeGreaterThan(1);
      expect(Math.max(...steps) - Math.min(...steps)).toBeLessThan(0.02);
    }
  });
  it('shows and sends the ratio of the chosen preset', () => {
    const settings = { ...DEFAULT_SETTINGS, gearPreset: '50/34 11-34' as const };
    const st = new RideState(settings);
    st.gear = 24;
    expect(st.ratio).toBeCloseTo(4.55, 2);
    const wide = simulationParams({ settings, gear: 24, baseGradient: 0.05, range });
    const dflt = simulationParams({
      settings: { ...settings, gearPreset: 'default' },
      gear: 24,
      baseGradient: 0.05,
      range,
    });
    expect(wide.params.gradientPct).toBeLessThan(dflt.params.gradientPct);
  });
});
