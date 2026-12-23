import { describe, expect, it } from 'vitest';
import { bodyOf, ride, steadySpeed, TOP_SPEED_MPS, type Body } from '../src/physics';
import { DEFAULT_SETTINGS } from '../src/types';

// Expected values are computed independently of the code under test (FR-24, Tests)
const body: Body = bodyOf(DEFAULT_SETTINGS);
const G = 9.80665;

/** Ride for `seconds` in updates of `every` seconds */
function run(power: number, slope: number, w: number, seconds: number, every = 1, speed = 0) {
  let v = speed;
  let distance = 0;
  for (let t = 0; t < seconds - 1e-9; t += every) {
    const m = ride(body, v, power, slope, w, every);
    v = m.speed;
    distance += m.distance;
  }
  return { speed: v, distance };
}

const STEADY: [number, number, number, number][] = [
  [200, 0, 0, 9.57],
  [200, 0.08, 0, 2.8],
  [193, 0.08, 0, 2.7], // the Gotthard ride that showed 23 km/h
  [250, 0.05, 0, 5.02],
  [200, 0, 5, 6.73],
  [200, 0, -5, 12.94],
  [0, -0.05, 0, 14.13],
];

describe('steady speed', () => {
  it.each(STEADY)('%i W, gradient %f, headwind %f: %f m/s', (power, slope, w, expected) => {
    const v = run(power, slope, w, 600).speed;
    expect(Math.abs(v - expected) / expected).toBeLessThan(0.005);
    expect(Math.abs(steadySpeed(body, power, slope, w) - expected) / expected).toBeLessThan(0.005);
  });
});

describe('the model', () => {
  it('reaches 99 % of the steady speed from rest after about 61 s and 484 m', () => {
    let v = 0;
    let x = 0;
    let t = 0;
    while (v < 0.99 * 9.5666) {
      const m = ride(body, v, 200, 0, 0, 0.1);
      v = m.speed;
      x += m.distance;
      t += 0.1;
    }
    expect(Math.abs(t - 60.8) / 60.8).toBeLessThan(0.05);
    expect(Math.abs(x - 483.7) / 483.7).toBeLessThan(0.05);
  });

  /** The rider's work against kinetic energy, gravity, rolling, and air, over each window */
  function balance(windows: number, at: (t: number) => [number, number, number]) {
    const dt = 0.1;
    let v = 0;
    const out: { work: number; used: number }[] = [];
    for (let n = 0; n < windows; n++) {
      let work = 0;
      let used = -0.5 * 85 * v * v;
      for (let i = 0; i < 600; i++) {
        const [power, slope, w] = at(n * 60 + i * dt);
        const m = ride(body, v, power, slope, w, dt);
        const mid = (v + m.speed) / 2;
        work += power * dt;
        used += (85 * G * (slope + 0.004) + 0.192 * (mid + w) * Math.abs(mid + w)) * m.distance;
        v = m.speed;
      }
      out.push({ work, used: used + 0.5 * 85 * v * v });
    }
    return out;
  }

  it('keeps the energy balance with changing power, gradient, and wind', () => {
    const all = balance(10, (t) => [
      200 + 150 * Math.sin(t / 17),
      0.03 + 0.03 * Math.sin(t / 71),
      4 * Math.sin(t / 43),
    ]);
    const work = all.reduce((a, x) => a + x.work, 0);
    const used = all.reduce((a, x) => a + x.used, 0);
    expect(Math.abs(used - work) / work).toBeLessThan(0.005);
  });

  it('keeps it in every minute of a climb', () => {
    for (const { work, used } of balance(10, (t) => [220 + 80 * Math.sin(t / 9), 0.07, 2])) {
      expect(Math.abs(used - work) / work).toBeLessThan(0.005);
    }
  });

  it('does not depend on how often it is updated', () => {
    for (const slope of [0, 0.08, -0.05]) {
      const [a, b, c] = [0.25, 1, 3].map((every) => run(220, slope, 1, 120, every));
      for (const o of [b!, c!]) {
        expect(Math.abs(o.speed - a!.speed) / a!.speed).toBeLessThan(0.005);
        expect(Math.abs(o.distance - a!.distance) / a!.distance).toBeLessThan(0.005);
      }
    }
  });

  it('rolls from rest without power on a descent and with a strong tailwind', () => {
    expect(run(0, -0.05, 0, 10).speed).toBeGreaterThan(3);
    expect(run(0, 0, -10, 10).speed).toBeGreaterThan(0.5);
  });

  it('stays at rest without power on a climb and on the flat with a headwind', () => {
    expect(run(0, 0.05, 0, 10)).toEqual({ speed: 0, distance: 0 });
    expect(run(0, 0, 5, 10)).toEqual({ speed: 0, distance: 0 });
  });

  it('comes to a stop on a climb and never rolls backwards', () => {
    expect(run(0, 0.1, 0, 30, 1, 10).speed).toBe(0);
  });

  it('is never negative, NaN, or infinite at the extremes', () => {
    for (const power of [0, 2000]) {
      for (const slope of [-0.2, 0.3]) {
        for (const w of [-25, 25]) {
          for (const speed of [0, TOP_SPEED_MPS]) {
            const m = run(power, slope, w, 60, 3, speed);
            expect(Number.isFinite(m.speed) && Number.isFinite(m.distance)).toBe(true);
            expect(m.speed).toBeGreaterThanOrEqual(0);
            expect(m.distance).toBeGreaterThanOrEqual(0);
          }
        }
      }
    }
  });

  it('stops at 70 km/h, and rides at most 3 s of a gap', () => {
    expect(run(2000, -0.2, -20, 120).speed).toBeCloseTo(70 / 3.6, 6);
    expect(ride(body, 10, 200, 0, 0, 60)).toEqual(ride(body, 10, 200, 0, 0, 3));
  });
});
