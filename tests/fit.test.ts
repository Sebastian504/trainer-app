import { Decoder, Stream } from '@garmin/fitsdk';
import { describe, expect, it } from 'vitest';
import { buildFit, fitFilename, totals } from '../src/fit';
import type { Ride, Sample } from '../src/types';

const T0 = Date.parse('2026-12-19T10:00:00Z');

/** 60 min ride, one sample per second while running, two pauses of 120 s and 60 s. */
function makeRide(opts: { hr?: boolean } = {}): Ride {
  const samples: Sample[] = [];
  const events: Ride['events'] = [{ t: T0, type: 'start' }];
  const pauses: [number, number][] = [
    [900, 1020],
    [2400, 2460],
  ];
  let distance = 0;
  const total = 3600;
  for (let s = 0; s < total; s++) {
    if (pauses.some(([a, b]) => s >= a && s < b)) continue;
    for (const [a, b] of pauses) {
      if (s === b) events.push({ t: T0 + s * 1000, type: 'start' });
      if (s === a) events.push({ t: T0 + s * 1000, type: 'stop' });
    }
    distance += 8;
    samples.push({
      t: T0 + s * 1000,
      power: 200 + (s % 3) * 10,
      cadence: 90,
      heartRate: opts.hr ? 140 : undefined,
      speed: 8,
      distance,
      gear: 12,
      gradient: 0,
    });
  }
  // pauses are recorded as stop/start pairs in time order
  events.length = 0;
  events.push({ t: T0, type: 'start' });
  for (const [a, b] of pauses) {
    events.push({ t: T0 + a * 1000, type: 'stop' }, { t: T0 + b * 1000, type: 'start' });
  }
  events.push({ t: T0 + total * 1000, type: 'stop' });
  return { id: 'x', startedAt: T0, samples, events, status: 'stopped', endedAt: T0 + total * 1000 };
}

const one = <T>(a: T[] | undefined, i = 0): T => a![i]!;

function decode(bytes: Uint8Array) {
  const d = new Decoder(Stream.fromByteArray(Array.from(bytes)));
  expect(Decoder.isFIT(Stream.fromByteArray(Array.from(bytes)))).toBe(true);
  expect(d.checkIntegrity()).toBe(true);
  const { messages, errors } = new Decoder(Stream.fromByteArray(Array.from(bytes))).read();
  return { messages, errors };
}

describe('FIT export', () => {
  it('encodes a 60 min ride with two pauses that decodes without errors', () => {
    const ride = makeRide({ hr: true });
    const { messages, errors } = decode(buildFit(ride, { fitSubSport: 'indoor_cycling' }));
    expect(errors).toEqual([]);

    expect(messages.fileIdMesgs).toHaveLength(1);
    expect(one(messages.fileIdMesgs, 0)).toMatchObject({
      type: 'activity',
      manufacturer: 'development',
      product: 1,
    });
    expect(messages.deviceInfoMesgs).toHaveLength(1);
    expect(messages.recordMesgs).toHaveLength(ride.samples.length);
    expect(messages.lapMesgs).toHaveLength(1);
    expect(messages.sessionMesgs).toHaveLength(1);
    expect(messages.activityMesgs).toHaveLength(1);

    // timer events: start, then stop/start for each pause, then the final stop
    expect(messages.eventMesgs!.map((e) => e.eventType)).toEqual([
      'start',
      'stopAll',
      'start',
      'stopAll',
      'start',
      'stopAll',
    ]);

    const s = one(messages.sessionMesgs, 0);
    expect(s).toMatchObject({ sport: 'cycling', subSport: 'indoorCycling', numLaps: 1 });
    expect(s.totalElapsedTime).toBe(3600);
    expect(s.totalTimerTime).toBe(3600 - 180);
    expect(s.totalDistance).toBeCloseTo(ride.samples.at(-1)!.distance, 1);
    expect(s.avgHeartRate).toBe(140);
    expect(s.maxHeartRate).toBe(140);
    expect(s.avgPower).toBe(210);
    expect(s.maxPower).toBe(220);
    expect(one(messages.lapMesgs, 0).totalTimerTime).toBe(3600 - 180);
    expect(one(messages.activityMesgs, 0)).toMatchObject({
      numSessions: 1,
      totalTimerTime: 3600 - 180,
    });
  });

  it('writes records with virtual speed and distance', () => {
    const { messages } = decode(buildFit(makeRide(), { fitSubSport: 'indoor_cycling' }));
    const r = one(messages.recordMesgs, 10);
    expect(r.enhancedSpeed).toBeCloseTo(8, 2);
    expect(r.distance).toBeCloseTo(88, 1);
    expect(r.power).toBeGreaterThanOrEqual(200);
    expect(r.cadence).toBe(90);
  });

  it('has no heart-rate data anywhere for a ride with no strap', () => {
    const bytes = buildFit(makeRide(), { fitSubSport: 'indoor_cycling' });
    const { messages, errors } = decode(bytes);
    expect(errors).toEqual([]);
    expect(messages.recordMesgs!.some((r) => 'heartRate' in r)).toBe(false);
    for (const m of [one(messages.sessionMesgs, 0), one(messages.lapMesgs, 0)]) {
      expect('avgHeartRate' in m).toBe(false);
      expect('maxHeartRate' in m).toBe(false);
    }
  });

  it('leaves out a single missing reading instead of writing zero', () => {
    const ride = makeRide({ hr: true });
    delete ride.samples[5]!.heartRate;
    delete ride.samples[5]!.power;
    const { messages } = decode(buildFit(ride, { fitSubSport: 'indoor_cycling' }));
    expect('heartRate' in one(messages.recordMesgs, 5)!).toBe(false);
    expect('power' in one(messages.recordMesgs, 5)!).toBe(false);
    expect(one(messages.recordMesgs, 6)!.heartRate).toBe(140);
  });

  it('uses the sub-sport from settings', () => {
    const { messages } = decode(buildFit(makeRide(), { fitSubSport: 'virtual_activity' }));
    expect(one(messages.sessionMesgs, 0).subSport).toBe('virtualActivity');
  });

  it('writes records in time order, with timer events interleaved', () => {
    const { messages } = decode(buildFit(makeRide(), { fitSubSport: 'indoor_cycling' }));
    const ts = messages.recordMesgs!.map((r) => (r.timestamp as Date).getTime());
    expect(ts).toEqual([...ts].sort((a, b) => a - b));
  });

  it('handles a recovered ride whose last timer interval was never closed', () => {
    const ride = makeRide();
    ride.events.pop(); // no final stop
    expect(totals(ride).end).toBe(ride.samples.at(-1)!.t);
    const { errors } = decode(buildFit(ride, { fitSubSport: 'indoor_cycling' }));
    expect(errors).toEqual([]);
  });

  it('handles an empty ride', () => {
    const ride: Ride = {
      id: 'e',
      startedAt: T0,
      samples: [],
      events: [{ t: T0, type: 'start' }],
      status: 'stopped',
    };
    expect(decode(buildFit(ride, { fitSubSport: 'indoor_cycling' })).errors).toEqual([]);
  });

  it('names the file YYYY-MM-DD-HHmm-ride.fit in local time for a free ride', () => {
    const ride = makeRide();
    expect(fitFilename(ride)).toMatch(/^2026-12-(19|20)-\d{4}-ride\.fit$/);
  });
});
