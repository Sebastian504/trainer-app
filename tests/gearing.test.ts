import { describe, expect, it } from 'vitest';
import { DEFAULT_GEAR_TABLE, encodeSimulation, simulationParams, clampGear } from '../src/gearing';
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
  it('encodes to FTMS units', () => {
    expect(encodeSimulation({ windSpeed: 0, gradientPct: 5.5, crr: 0.004, cw: 0.19 })).toEqual({
      windSpeed: 0,
      gradient: 550,
      crr: 40,
      cw: 19,
    });
  });
});
