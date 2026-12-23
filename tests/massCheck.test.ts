import { describe, expect, it } from 'vitest';
import { MassCheck, massWayOff, WINDOW_S } from '../src/massCheck';
import { cwOf, G } from '../src/gearing';

const settings = { cda: 0.32, crr: 0.004 };
/** Steady riding of `mass` kg at `speed` on `gradient` */
function ridden(mass: number, speed: number, gradient: number, seconds = WINDOW_S) {
  const power = mass * G * (gradient + settings.crr) * speed + cwOf(settings.cda) * speed ** 3;
  const check = new MassCheck();
  for (let i = 0; i < seconds; i++) check.add({ power, speed, gradient });
  return check.estimate(settings);
}

describe('mass check', () => {
  it('gets the mass back from a steady climb', () => {
    expect(ridden(85, 2.8, 0.08)).toBeCloseTo(85, 6);
  });
  it('says nothing before a full window, or on flat roads', () => {
    expect(ridden(85, 2.8, 0.08, WINDOW_S - 1)).toBeUndefined();
    expect(ridden(85, 8, 0.01)).toBeUndefined();
  });
  it('finds the Gotthard ride way off: 193 W at 23 km/h on 8 %', () => {
    const check = new MassCheck();
    for (let i = 0; i < WINDOW_S; i++) check.add({ power: 193, speed: 6.4, gradient: 0.08 });
    const m = check.estimate(settings) as number;
    expect(m).toBeLessThan(40);
    expect(massWayOff(m, 85)).toBe(true);
    expect(massWayOff(80, 85)).toBe(false);
  });
});
