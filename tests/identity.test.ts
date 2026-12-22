import { describe, expect, it } from 'vitest';
import { contourPaths, contourStep, randomHills } from '../src/contours';
import { freeStones, routeStones, workoutStones } from '../src/milestones';

describe('contour lines', () => {
  const hills = randomHills(() => 0.3);

  it('differ with the random numbers, so every launch has its own landscape', () => {
    expect(
      contourPaths(
        randomHills(() => 0.7),
        0.2,
      ),
    ).not.toEqual(contourPaths(hills, 0.2));
  });

  it('pack closer on a steeper road, uphill or downhill', () => {
    expect(contourStep(8)).toBeLessThan(contourStep(0));
    expect(contourStep(-8)).toBe(contourStep(8));
    const length = (g: number) => {
      const p = contourPaths(hills, contourStep(g));
      return p.thin.length + p.strong.length;
    };
    expect(length(8)).toBeGreaterThan(length(0));
  });
});

describe('milestones', () => {
  it('count down to the next 5 km and 10 minutes in a free ride', () => {
    expect(freeStones(12_480, 32 * 60 + 17)).toEqual([
      { head: 'To 15 km', value: '2.52', unit: 'km' },
      { head: 'To 40 min', value: '07:43', unit: 'min' },
    ]);
    // on a mark: the next one, not zero
    expect(freeStones(5000, 600).map((s) => s.head)).toEqual(['To 10 km', 'To 20 min']);
  });

  it('show the time and steps left in a workout', () => {
    expect(workoutStones(3960, 60, 1)).toEqual([
      { head: 'Workout', value: '1:05:00', unit: 'left' },
      { head: 'Step', value: '1', unit: 'to go' },
    ]);
  });

  it('show the distance and climbing left on a route', () => {
    expect(routeStones(8400, 711.6).map((s) => s.value)).toEqual(['8.40', '712']);
  });
});
