import { describe, expect, it } from 'vitest';
import { RideState, Stat } from '../src/state';
import { DEFAULT_SETTINGS } from '../src/types';

// 28/14 -> real ratio 2.00, so gear 12 (2.00) gives k = 1
const settings = { ...DEFAULT_SETTINGS, chainring: 28, cog: 14 };

describe('Stat', () => {
  it('skips missing values', () => {
    const s = new Stat();
    s.add(100);
    s.add(undefined);
    s.add(200);
    expect(s.avg).toBe(150);
    expect(s.max).toBe(200);
  });
  it('has no average without data', () => expect(new Stat().avg).toBeUndefined());
});

describe('RideState', () => {
  it('merges partial notifications', () => {
    const st = new RideState(settings);
    st.updateBike({ powerW: 200 }, 1000);
    st.updateBike({ cadenceRpm: 90 }, 1500);
    const l = st.snapshot(1500);
    expect(l.power).toBe(200);
    expect(l.cadence).toBe(90);
  });

  it('scales speed by k and integrates distance', () => {
    const st = new RideState(settings);
    st.gear = 24; // 4.80 / 2.00 = 2.4
    st.updateBike({ speedMps: 5 }, 0);
    expect(st.snapshot(0).speed).toBeCloseTo(12, 6);
    st.advance(10, 0);
    expect(st.distance).toBeCloseTo(120, 6);
  });

  it('drops stale readings instead of inventing them', () => {
    const st = new RideState(settings);
    st.updateBike({ powerW: 200, speedMps: 5 }, 0);
    st.updateHeartRate(140, 0);
    const l = st.snapshot(10_000);
    expect(l.power).toBeUndefined();
    expect(l.speed).toBeUndefined();
    expect(l.heartRate).toBeUndefined();
  });

  it('averages power over 3 s', () => {
    const st = new RideState(settings);
    st.updateBike({ powerW: 100 }, 0);
    st.updateBike({ powerW: 200 }, 1000);
    st.updateBike({ powerW: 300 }, 2000);
    st.updateBike({ powerW: 400 }, 4000);
    expect(st.snapshot(4000).power3s).toBeCloseTo((200 + 300 + 400) / 3);
  });
});
