import { describe, expect, it } from 'vitest';
import { powerAt } from '../src/ability';
import { bestEfforts, CURVE_FROM_S, CURVE_TO_S, predictedCurve } from '../src/powerCurve';

const flat = (watts: number, seconds: number) => Array.from({ length: seconds }, () => watts);

describe('the power curve (FR-13.9)', () => {
  it('runs from 2 minutes to 3 hours on what CP and W′ predict', () => {
    const v = { cp: 230, wprime: 15 };
    const line = predictedCurve(v);
    expect(line[0]!.seconds).toBeCloseTo(CURVE_FROM_S, 6);
    expect(line.at(-1)!.seconds).toBeCloseTo(CURVE_TO_S, 6);
    for (const p of line) expect(p.watts).toBeCloseTo(powerAt(v, p.seconds), 6);
  });
  it('takes the best ride at each duration it covers', () => {
    const points = bestEfforts([flat(200, 300), [...flat(260, 180), ...flat(100, 60)]]);
    expect(points).toEqual([
      { seconds: 120, watts: 260 },
      { seconds: 180, watts: 260 },
      { seconds: 300, watts: 200 },
    ]);
  });
  it('adds races and tests at their own length, and leaves out what they cover', () => {
    const points = bestEfforts(
      [flat(200, 180)],
      [
        { seconds: 190, watts: 300 },
        { seconds: 60, watts: 500 },
      ],
    );
    expect(points).toEqual([
      { seconds: 120, watts: 200 },
      { seconds: 190, watts: 300 },
    ]);
  });
  it('has nothing without rides', () => {
    expect(bestEfforts([])).toEqual([]);
  });
});
