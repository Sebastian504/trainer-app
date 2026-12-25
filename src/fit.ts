import { FitEncoder } from './fitEncoder';
import { CadenceStat, Stat } from './state';
import { expandWorkout, lapsFor } from './workout';
import type { Ride, RouteGap, Sample } from './types';

/** Written into device_info. FIT stores it as a number with two decimals. */
export const SOFTWARE_VERSION = 0.1;

export interface Totals {
  start: number;
  end: number;
  elapsedSec: number;
  timerSec: number;
  distance: number;
  power: Stat;
  cadence: Stat;
  heartRate: Stat;
  maxSpeed?: number;
}

/** Closed timer intervals [start, stop] in unix ms. An unclosed last interval ends at the last sample. */
export function timerIntervals(ride: Ride): [number, number][] {
  const out: [number, number][] = [];
  let open: number | undefined;
  for (const e of ride.events) {
    if (e.type === 'start' && open === undefined) open = e.t;
    else if (e.type === 'stop' && open !== undefined) {
      out.push([open, e.t]);
      open = undefined;
    }
  }
  if (open !== undefined) {
    out.push([open, Math.max(open, ride.samples.at(-1)?.t ?? open)]);
  }
  return out;
}

export function totals(ride: Ride): Totals {
  const intervals = timerIntervals(ride);
  const start = intervals[0]?.[0] ?? ride.startedAt;
  const end = intervals.at(-1)?.[1] ?? start;
  const power = new Stat();
  const cadence = new CadenceStat();
  const heartRate = new Stat();
  let maxSpeed: number | undefined;
  for (const s of ride.samples) {
    power.add(s.power);
    cadence.add(s.cadence);
    heartRate.add(s.heartRate);
    if (s.speed !== undefined) maxSpeed = Math.max(maxSpeed ?? 0, s.speed);
  }
  return {
    start,
    end,
    elapsedSec: (end - start) / 1000,
    timerSec: intervals.reduce((a, [s, e]) => a + (e - s) / 1000, 0),
    distance: ride.samples.at(-1)?.distance ?? 0,
    power,
    cadence,
    heartRate,
    maxSpeed,
  };
}

/** Totals for samples [a, b) of the ride: one lap (FR-10.11). */
function lapTotals(ride: Ride, whole: Totals, a: number, b: number): Totals | undefined {
  const slice = ride.samples.slice(a, b);
  const first = slice[0];
  const last = slice.at(-1);
  if (!first || !last) return undefined;
  const power = new Stat();
  const cadence = new CadenceStat();
  const heartRate = new Stat();
  let maxSpeed: number | undefined;
  for (const s of slice) {
    power.add(s.power);
    cadence.add(s.cadence);
    heartRate.add(s.heartRate);
    if (s.speed !== undefined) maxSpeed = Math.max(maxSpeed ?? 0, s.speed);
  }
  // A sample is stamped at the end of its second, so the lap starts a second before it
  const start = a === 0 ? whole.start : Math.max(whole.start, first.t - 1000);
  return {
    start,
    end: last.t,
    elapsedSec: (last.t - start) / 1000,
    timerSec: slice.length,
    distance: last.distance - (ride.samples[a - 1]?.distance ?? 0),
    power,
    cadence,
    heartRate,
    maxSpeed,
  };
}

/** Drop fields with no reading, so a ride with no strap has no heart_rate anywhere. */
function defined<T extends Record<string, unknown>>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

const round = (v: number | undefined) => (v === undefined ? undefined : Math.round(v));
const date = (ms: number) => new Date(ms);

/** FIT positions: degrees times 2^31 / 180 */
export function semicircles(deg: number | undefined): number | undefined {
  return deg === undefined ? undefined : Math.round((deg * 2 ** 31) / 180);
}

/**
 * Total ascent and descent of the altitudes in a run of samples, metres. The altitude jumped
 * over in a skip is left out; `gaps` count samples from the start of the run.
 */
export function climbOf(
  samples: readonly Sample[],
  gaps: readonly RouteGap[] = [],
): { ascent: number; descent: number } | undefined {
  let ascent = 0;
  let descent = 0;
  let prev: number | undefined;
  let any = false;
  for (const [i, s] of samples.entries()) {
    if (s.altitude === undefined) continue;
    any = true;
    if (prev !== undefined) {
      const skipped = gaps.reduce((a, g) => a + (g.at === i ? g.rise : 0), 0);
      const d = s.altitude - prev - skipped;
      if (d > 0) ascent += d;
      else descent -= d;
    }
    prev = s.altitude;
  }
  return any ? { ascent, descent } : undefined;
}

function recordMesg(s: Sample, withPosition: boolean) {
  return defined({
    timestamp: date(s.t),
    power: s.power === undefined ? undefined : Math.max(0, Math.round(s.power)),
    cadence: round(s.cadence),
    heartRate: round(s.heartRate),
    enhancedSpeed: s.speed,
    distance: s.distance,
    enhancedAltitude: s.altitude,
    positionLat: withPosition ? semicircles(s.lat) : undefined,
    positionLong: withPosition ? semicircles(s.lon) : undefined,
  });
}

function summaryFields(t: Totals) {
  return defined({
    startTime: date(t.start),
    totalElapsedTime: t.elapsedSec,
    totalTimerTime: t.timerSec,
    totalDistance: t.distance,
    enhancedAvgSpeed: t.timerSec > 0 ? t.distance / t.timerSec : undefined,
    enhancedMaxSpeed: t.maxSpeed,
    avgPower: round(t.power.avg),
    maxPower: t.power.max === undefined ? undefined : Math.round(t.power.max),
    avgCadence: round(t.cadence.avg),
    maxCadence: t.cadence.max === undefined ? undefined : Math.round(t.cadence.max),
    avgHeartRate: round(t.heartRate.avg),
    maxHeartRate: t.heartRate.max === undefined ? undefined : Math.round(t.heartRate.max),
  });
}

/**
 * A route ridden below 100 % difficulty at any time, or with a stretch skipped. Its file has no
 * positions, so that Strava draws no map and matches no segment with a time the road did not ask
 * for. Marking such a file as indoor cycling is not enough: Strava keeps its positions, and matches
 * segments once the rider removes the Indoor tag.
 */
export const savedWithoutPosition = (ride: Ride): boolean =>
  !!ride.route && (!!ride.route.eased || ride.route.difficulty < 100 || !!ride.route.skipped);

/** Build the activity file in the order given by the PRD (events interleaved by time). */
export function buildFit(ride: Ride): Uint8Array {
  const t = totals(ride);
  const encoder = new FitEncoder();

  encoder.write('fileId', {
    type: 'activity',
    manufacturer: 'development',
    product: 1,
    serialNumber: crypto.getRandomValues(new Uint32Array(1))[0],
    timeCreated: date(t.start),
  });
  encoder.write('deviceInfo', {
    timestamp: date(t.start),
    deviceIndex: 'creator',
    manufacturer: 'development',
    product: 1,
    softwareVersion: SOFTWARE_VERSION,
  });

  const climb = ride.route ? climbOf(ride.samples, ride.route.gaps) : undefined;
  const climbFields = climb
    ? { totalAscent: Math.round(climb.ascent), totalDescent: Math.round(climb.descent) }
    : {};
  // Always a Virtual Ride on Strava, which keeps it off the public leaderboards of real roads
  const subSport = 'virtualActivity';
  const withPosition = !savedWithoutPosition(ride);
  const lapMesg = (lt: Totals, index: number) => ({
    ...summaryFields(lt),
    timestamp: date(lt.end),
    messageIndex: index,
    event: 'lap',
    eventType: 'stop',
    sport: 'cycling',
    subSport,
    ...climbFields,
  });
  // One lap per executed workout step, else one lap for the whole ride
  const laps: Totals[] = [];
  if (ride.workout) {
    const steps = expandWorkout(ride.workout.resolved);
    for (const l of lapsFor(steps, ride.samples.length, ride.workout.skips)) {
      const lt = lapTotals(ride, t, l.from, l.to);
      if (lt) laps.push(lt);
    }
  }
  if (laps.length === 0) laps.push(t);

  // Timer events and records in time order. At equal times: start, then records, then laps, then stop.
  type Item = { key: number; write: () => void };
  const items: Item[] = [];
  const intervals = timerIntervals(ride);
  for (const [a, b] of intervals) {
    items.push({
      key: a * 10,
      write: () =>
        encoder.write('event', {
          timestamp: date(a),
          event: 'timer',
          eventType: 'start',
        }),
    });
    items.push({
      key: b * 10 + 9,
      write: () =>
        encoder.write('event', {
          timestamp: date(b),
          event: 'timer',
          eventType: 'stopAll',
        }),
    });
  }
  for (const s of ride.samples) {
    items.push({
      key: s.t * 10 + 5,
      write: () => encoder.write('record', recordMesg(s, withPosition)),
    });
  }
  laps.forEach((lt, i) => {
    items.push({ key: lt.end * 10 + 7, write: () => encoder.write('lap', lapMesg(lt, i)) });
  });
  items.sort((x, y) => x.key - y.key);
  items.forEach((i) => i.write());

  encoder.write('session', {
    ...summaryFields(t),
    timestamp: date(t.end),
    messageIndex: 0,
    event: 'session',
    eventType: 'stop',
    sport: 'cycling',
    subSport,
    firstLapIndex: 0,
    numLaps: laps.length,
    ...climbFields,
  });
  encoder.write('activity', {
    timestamp: date(t.end),
    totalTimerTime: t.timerSec,
    numSessions: 1,
    type: 'manual',
    event: 'activity',
    eventType: 'stop',
    localTimestamp: localTimestamp(t.end),
  });

  return encoder.close();
}

/** FIT local_date_time: seconds since 1989-12-31 00:00 UTC, shifted to the rider's local clock. */
function localTimestamp(ms: number): number {
  const FIT_EPOCH_MS = Date.UTC(1989, 11, 31);
  const offsetMs = -new Date(ms).getTimezoneOffset() * 60_000;
  return Math.round((ms + offsetMs - FIT_EPOCH_MS) / 1000);
}

/** `YYYY-MM-DD-HHmm-<route or workout name>`, in the rider's local time; `ride` for a free ride. */
export function fileBase(ride: Ride): string {
  const d = new Date(ride.startedAt);
  const p = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
  const name = ride.route?.file.name ?? ride.workout?.resolved.name;
  const slug = (name ?? 'ride')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${stamp}-${slug || 'ride'}`;
}

/** The file base plus `.fit`, for example `2026-12-21-1000-col-de-la-madone.fit` */
export function fitFilename(ride: Ride): string {
  return `${fileBase(ride)}.fit`;
}
