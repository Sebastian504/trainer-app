import { describe, expect, it } from 'vitest';
import { buildPaths, niceScale, SCALE_RULES, speedKmh, visibleValues, power } from '../src/graph';
import type { HistoryPoint } from '../src/history';

const NOW = 1_000_000;
const pt = (agoS: number, p?: number): HistoryPoint => ({ t: NOW - agoS * 1000, power: p });
const opts = {
  now: NOW,
  windowMs: 100_000,
  scale: [0, 100] as const,
  width: 1000,
  height: 100,
};

describe('niceScale', () => {
  it('uses the floor when the data is inside it', () => {
    expect(niceScale([100, 250], SCALE_RULES.power)).toEqual([0, 300]);
    expect(niceScale([], SCALE_RULES.heartRate)).toEqual([60, 180]);
  });
  it('grows to the next round step above the max and below the min', () => {
    expect(niceScale([100, 301], SCALE_RULES.power)).toEqual([0, 350]);
    expect(niceScale([100, 700], SCALE_RULES.power)).toEqual([0, 700]);
    expect(niceScale([32, 100], SCALE_RULES.cadence)).toEqual([30, 120]);
    expect(niceScale([45, 195], SCALE_RULES.heartRate)).toEqual([40, 200]);
  });
  it('shrinks back when the extreme data is gone', () => {
    expect(niceScale([900], SCALE_RULES.power)[1]).toBe(900);
    expect(niceScale([100], SCALE_RULES.power)[1]).toBe(300);
  });
  it('never starts speed below 0', () => {
    expect(niceScale([0, 12], SCALE_RULES.speed)).toEqual([0, 40]);
    expect(niceScale([55], SCALE_RULES.speed)).toEqual([0, 60]);
  });
});

describe('visibleValues', () => {
  it('keeps only present values inside the window', () => {
    const pts = [pt(200, 9), pt(50, 5), pt(10), pt(0, 7)];
    expect(visibleValues(pts, power, NOW, 100_000)).toEqual([5, 7]);
  });
  it('converts speed to km/h', () => {
    expect(speedKmh({ t: 0, speed: 10 })).toBeCloseTo(36);
    expect(speedKmh({ t: 0 })).toBeUndefined();
  });
});

describe('buildPaths', () => {
  it('puts now at the right edge and the window start at the left', () => {
    const { line } = buildPaths([pt(100, 0), pt(50, 50), pt(0, 100)], power, {
      ...opts,
      maxGapMs: 1e6,
    });
    expect(line).toBe('M0 100L500 50L1000 0');
  });

  it('positions "now" anywhere across the width', () => {
    const { line } = buildPaths([pt(100, 0), pt(0, 100)], power, {
      ...opts,
      nowPos: 0.5,
      maxGapMs: 1e6,
    });
    expect(line).toBe('M0 100L500 0');
  });

  it('breaks the line at missing values and never draws them as zero', () => {
    const pts = [pt(4, 50), pt(3, 50), pt(2), pt(1, 50), pt(0, 50)];
    const { line } = buildPaths(pts, power, opts);
    expect(line.match(/M/g)).toHaveLength(2);
    expect(line).not.toContain('L1000 100');
  });

  it('breaks the line where points are missing from the buffer', () => {
    const { line } = buildPaths([pt(10, 50), pt(9, 50), pt(2, 50), pt(1, 50)], power, opts);
    expect(line.match(/M/g)).toHaveLength(2);
  });

  it('draws an isolated point as a dot and leaves it out of the area', () => {
    const { line, area } = buildPaths([pt(0, 50)], power, opts);
    expect(line).toBe('M1000 50L1000 50');
    expect(area).toBe('');
  });

  it('closes the area down to the baseline', () => {
    const { area } = buildPaths([pt(1, 100), pt(0, 100)], power, opts);
    expect(area).toBe('M990 100L990 0L1000 0L1000 100Z');
  });

  it('leaves out points older than the window and does not stretch short data', () => {
    const { line } = buildPaths([pt(150, 50), pt(20, 50), pt(19, 50)], power, opts);
    expect(line).toBe('M800 50L810 50');
  });

  it('clamps values outside the scale', () => {
    const { line } = buildPaths([pt(1, 500), pt(0, -5)], power, opts);
    expect(line).toBe('M990 0L1000 100');
  });

  it('returns empty paths without data', () => {
    expect(buildPaths([pt(1), pt(0)], power, opts)).toEqual({ line: '', area: '' });
  });
});
