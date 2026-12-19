import { Encoder, Profile } from '@garmin/fitsdk';
import { Stat } from './state';
import type { Ride, Sample, Settings } from './types';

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

/** SDK profile names for the setting values */
const SUB_SPORT = { indoor_cycling: 'indoorCycling', virtual_activity: 'virtualActivity' } as const;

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
  const cadence = new Stat();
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

/** Drop fields with no reading, so a ride with no strap has no heart_rate anywhere. */
function defined<T extends Record<string, unknown>>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

const round = (v: number | undefined) => (v === undefined ? undefined : Math.round(v));
const date = (ms: number) => new Date(ms);

function recordMesg(s: Sample) {
  return defined({
    timestamp: date(s.t),
    power: s.power === undefined ? undefined : Math.max(0, Math.round(s.power)),
    cadence: round(s.cadence),
    heartRate: round(s.heartRate),
    enhancedSpeed: s.speed,
    distance: s.distance,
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

/** Build the activity file in the order given by the PRD (events interleaved by time). */
export function buildFit(ride: Ride, settings: Pick<Settings, 'fitSubSport'>): Uint8Array {
  const t = totals(ride);
  const encoder = new Encoder();
  // The SDK's Mesg type is narrower than what the profile accepts at run time
  const write = (num: number, mesg: object) => encoder.onMesg(num, mesg as never);
  const mesgNum = (name: string): number => Profile.MesgNum[name]!;
  const M = {
    FILE_ID: mesgNum('FILE_ID'),
    DEVICE_INFO: mesgNum('DEVICE_INFO'),
    EVENT: mesgNum('EVENT'),
    RECORD: mesgNum('RECORD'),
    LAP: mesgNum('LAP'),
    SESSION: mesgNum('SESSION'),
    ACTIVITY: mesgNum('ACTIVITY'),
  };

  write(M.FILE_ID, {
    type: 'activity',
    manufacturer: 'development',
    product: 1,
    serialNumber: crypto.getRandomValues(new Uint32Array(1))[0],
    timeCreated: date(t.start),
  });
  write(M.DEVICE_INFO, {
    timestamp: date(t.start),
    deviceIndex: 'creator',
    manufacturer: 'development',
    product: 1,
    softwareVersion: SOFTWARE_VERSION,
  });

  // Timer events and records in time order. At equal times: start, then records, then stop.
  type Item = { key: number; write: () => void };
  const items: Item[] = [];
  const intervals = timerIntervals(ride);
  for (const [a, b] of intervals) {
    items.push({
      key: a * 10,
      write: () =>
        write(M.EVENT, {
          timestamp: date(a),
          event: 'timer',
          eventType: 'start',
        }),
    });
    items.push({
      key: b * 10 + 9,
      write: () =>
        write(M.EVENT, {
          timestamp: date(b),
          event: 'timer',
          eventType: 'stopAll',
        }),
    });
  }
  for (const s of ride.samples) {
    items.push({ key: s.t * 10 + 5, write: () => write(M.RECORD, recordMesg(s)) });
  }
  items.sort((x, y) => x.key - y.key);
  items.forEach((i) => i.write());

  const summary = summaryFields(t);
  write(M.LAP, {
    ...summary,
    timestamp: date(t.end),
    messageIndex: 0,
    event: 'lap',
    eventType: 'stop',
    sport: 'cycling',
    subSport: SUB_SPORT[settings.fitSubSport],
  });
  write(M.SESSION, {
    ...summary,
    timestamp: date(t.end),
    messageIndex: 0,
    event: 'session',
    eventType: 'stop',
    sport: 'cycling',
    subSport: SUB_SPORT[settings.fitSubSport],
    firstLapIndex: 0,
    numLaps: 1,
  });
  write(M.ACTIVITY, {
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

/** `YYYY-MM-DD-HHmm-indoor-ride.fit`, in the rider's local time. */
export function fitFilename(ride: Ride): string {
  const d = new Date(totals(ride).start);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}-indoor-ride.fit`;
}
