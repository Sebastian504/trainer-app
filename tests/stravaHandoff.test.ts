import { describe, expect, it, vi } from 'vitest';
import {
  copyToClipboard,
  downloadAndOpenStrava,
  STRAVA_UPLOAD_URL,
  stravaDescription,
  stravaSteps,
} from '../src/stravaHandoff';
import { cardFigures } from '../src/rideImage';
import type { Ride, RideFtpResult, Sample } from '../src/types';
import { parseWorkout, resolveWorkout } from '../src/workout';

const T0 = new Date(2026, 11, 21, 10, 0, 0).getTime();

function ride(
  over: Partial<Ride> & { n?: number; make?: (i: number) => Partial<Sample> } = {},
): Ride {
  const { n = 300, make, ...rest } = over;
  return {
    id: 'r',
    startedAt: T0,
    samples: Array.from({ length: n }, (_, i) => ({
      t: T0 + i * 1000,
      power: 200,
      cadence: 90,
      speed: 6,
      distance: i * 6,
      gear: 12,
      gradient: 0.03,
      altitude: 100 + i,
      ...make?.(i),
    })),
    events: [
      { t: T0, type: 'start' },
      { t: T0 + n * 1000, type: 'stop' },
    ],
    status: 'stopped',
    ...rest,
  };
}

const route = (difficulty = 100): Ride['route'] =>
  ({ file: { name: 'Col' }, difficulty }) as unknown as Ride['route'];
const workoutRide = (extra: Partial<Ride> = {}) => {
  const r = parseWorkout(
    JSON.stringify({ name: 'Test', segments: [{ type: 'steady', seconds: 300, watts: 200 }] }),
  );
  if (!r.ok) throw new Error(r.error);
  return ride({
    workout: { resolved: resolveWorkout(r.value, {}), values: {}, skips: [] } as never,
    ...extra,
  });
};

describe('stravaDescription', () => {
  it('a route ride gives one line in the card order', () => {
    const d = stravaDescription(ride({ route: route() }))!;
    expect(d.split('\n')).toHaveLength(1);
    expect(d).toMatch(
      /^Distance 1\.8 km · Time 5:00 · Ascent 299 m · Avg power 200 W · NP 200 W · Avg speed 21.5 km\/h$/,
    );
  });
  it('shares the figures of the card', () => {
    const r = ride({ route: route() });
    expect(stravaDescription(r)).toBe(
      cardFigures(r, 'route')
        .map((f) => f.plain)
        .join(' · '),
    );
  });
  it('a workout ride with a test result has two lines', () => {
    const f: RideFtpResult = { name: 'x', kind: 'ftp', estimate: 232 } as RideFtpResult;
    const d = stravaDescription(workoutRide({ ftpResults: [f] }))!;
    const [l1, l2] = d.split('\n');
    expect(l1).toBe('Estimated threshold power 232 W');
    expect(l2).toMatch(/^Time 5:00 · Avg power 200 W/);
  });
  it('a free ride gets the short list', () => {
    const d = stravaDescription(ride({ make: () => ({ heartRate: 148 }) }))!;
    expect(d).toBe('Time 5:00 · Distance 1.8 km · Avg power 200 W · NP 200 W · Avg HR 148');
  });
  it('leaves out figures without value and keeps no empty separator', () => {
    const d = stravaDescription(ride({ n: 20, make: () => ({ speed: undefined }) }))!;
    expect(d).toBe('Time 0:20 · Avg power 200 W');
    expect(d).not.toMatch(/·\s*(·|$)/);
  });
  it('adds difficulty below 100 % only', () => {
    expect(stravaDescription(ride({ route: route(80) }))).toMatch(/ · Difficulty 80 %$/);
    expect(stravaDescription(ride({ route: route(100) }))).not.toMatch(/Difficulty/);
  });
  it('has no FTP without a test result, and no rider name', () => {
    const d = stravaDescription(workoutRide(), { ftp: 250 })!;
    expect(d).not.toMatch(/FTP|250/);
  });
  it('gives nothing for a short ride without power', () => {
    expect(stravaDescription(ride({ n: 30, make: () => ({ power: undefined }) }))).toBeUndefined();
  });
});

describe('hand-off actions', () => {
  it('downloads, then opens the Strava address in a tab with the opener cut', () => {
    const calls: string[] = [];
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const win = { opener: {} } as unknown as Window;
    const ok = downloadAndOpenStrava(
      () => calls.push('download'),
      (url, target) => {
        calls.push(`open ${url} ${target}`);
        return win;
      },
    );
    expect(ok).toBe(true);
    expect(calls).toEqual(['download', `open ${STRAVA_UPLOAD_URL} _blank`]);
    expect(win.opener).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
  it('reports a blocked tab', () => {
    expect(
      downloadAndOpenStrava(
        () => undefined,
        () => null,
      ),
    ).toBe(false);
  });
  it('copies, and reports a refused clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    expect(await copyToClipboard('x', { writeText })).toBe(true);
    expect(writeText).toHaveBeenCalledWith('x');
    expect(await copyToClipboard('x', { writeText: () => Promise.reject(new Error('no')) })).toBe(
      false,
    );
    expect(await copyToClipboard('x', undefined)).toBe(false);
  });
  it('the picture step appears only with a card', () => {
    expect(stravaSteps(false, true)).toHaveLength(2);
    const withCard = stravaSteps(true, true);
    expect(withCard).toHaveLength(3);
    expect(withCard[2]).toMatch(/Download PNG.*Share/);
    expect(stravaSteps(true, false)[2]).not.toMatch(/Share/);
  });
});
