import { boundaries, timeInZone, type RideZones } from './zones';
import { climbOf, fileBase, totals } from './fit';

export { fileBase };
import { whyNotCounted } from './race';
import { scoreOf } from './score';
import { CadenceStat, Stat } from './state';
import type { Ride, RideFtpResult, RideRoute, Sample, Settings } from './types';
import { expandWorkout, lapsFor } from './workout';

export const RIDE_FORMAT = 'trainer-app-ride';
export const RIDE_VERSION = 1;

const r1 = (v: number | undefined, digits = 1) =>
  v === undefined ? undefined : Math.round(v * 10 ** digits) / 10 ** digits;
const kmh = (ms: number | undefined) => (ms === undefined ? undefined : r1(ms * 3.6));

/** Normalised power: 4th-power mean of the 30 s rolling average. Needs at least 30 s of power. */
export function normalizedPower(samples: readonly Sample[]): number | undefined {
  const p = samples.map((s) => s.power ?? 0);
  if (p.length < 30) return undefined;
  let sum = 0;
  let win = 0;
  let n = 0;
  let acc = 0;
  for (let i = 0; i < p.length; i++) {
    win += p[i] as number;
    if (i >= 30) win -= p[i - 30] as number;
    if (i >= 29) {
      const avg = win / 30;
      acc += avg ** 4;
      n++;
      sum += avg;
    }
  }
  return sum > 0 ? (acc / n) ** 0.25 : undefined;
}

/** Metres climbed in the ride: what was skipped does not count */
export function ascentRidden(ride: Ride): number {
  return climbOf(ride.samples, ride.route?.gaps)?.ascent ?? 0;
}

const stat = (s: Stat) => ({ avg: r1(s.avg), max: s.max });

function statOf(
  samples: readonly Sample[],
  pick: (s: Sample) => number | undefined,
  s: Stat = new Stat(),
) {
  for (const x of samples) s.add(pick(x));
  return stat(s);
}

export interface SummaryOptions {
  /** Name of the .fit file written next to the summary */
  fitFile?: string;
  csvFile?: string;
  /** Tested FTP in watts, to derive intensity factor and TSS */
  ftp?: number;
}

/** The race time and rank, or why the ride did not count (FR-25.7) */
function raceSummary(rr: RideRoute) {
  // a ride from before route races has neither
  if (!rr.race) return {};
  const why = whyNotCounted(rr);
  if (why) return { race: { counted: false, reason: why } };
  return { race: { counted: true, timeSeconds: rr.race.seconds, rank: rr.race.rank } };
}

/** Par, score, and rank of a race, or why there is none (FR-29.8) */
function scoreSummary(ride: Ride) {
  if (ride.calibration) {
    return { score: { none: 'A calibration race has no score.' } };
  }
  const res = ride.scored?.result;
  if (!res) return {};
  if (res.why) return { score: { none: res.why } };
  if (res.par === undefined) return { score: { none: 'No threshold power, so no par.' } };
  return {
    score: {
      parSeconds: Math.round(res.par * 10) / 10,
      percent: Math.round(scoreOf(res.seconds!, res.par) * 1000) / 10,
      ranked: !res.unofficial,
      ...(res.unofficial ? { unofficial: res.unofficial } : {}),
      // the place on the board, or the one an unofficial score would have had
      ...(res.place !== undefined ? { place: res.place } : {}),
    },
  };
}

/** The time in each zone and what it was computed with (FR-22.10) */
function zoneSummary(ride: Ride, z: RideZones) {
  const power = timeInZone(ride.samples, 'power', z);
  const heartRate = timeInZone(ride.samples, 'hr', z);
  if (!power && !heartRate) return undefined;
  return {
    ...(power
      ? {
          power: {
            ftpW: z.ftp!,
            upToW: boundaries(z.ftp!, z.power),
            seconds: power,
          },
        }
      : {}),
    ...(heartRate
      ? {
          heartRate: {
            maxHeartRate: z.maxHr!,
            upToBpm: boundaries(z.maxHr!, z.hr),
            seconds: heartRate,
          },
        }
      : {}),
  };
}

/** The ride as a small JSON document for people and harnesses. See the coach folder SKILL.md. */
export function summarizeRide(ride: Ride, settings: Settings, opts: SummaryOptions = {}) {
  const t = totals(ride);
  const np = normalizedPower(ride.samples);
  const kind = ride.route ? 'route' : ride.workout ? 'workout' : 'free';
  const ftp = opts.ftp;
  const intensity = np !== undefined && ftp ? np / ftp : undefined;
  const tss =
    intensity !== undefined && ftp
      ? ((t.timerSec * (np as number) * intensity) / (ftp * 3600)) * 100
      : undefined;

  let workout;
  if (ride.workout) {
    const steps = expandWorkout(ride.workout.resolved);
    const laps = lapsFor(steps, ride.samples.length, ride.workout.skips);
    workout = {
      name: ride.workout.resolved.name,
      ...(ride.workout.origin ? { origin: ride.workout.origin } : {}),
      values: ride.workout.values,
      skippedSteps: ride.workout.skips.length,
      steps: laps.map((l) => {
        const slice = ride.samples.slice(l.from, l.to);
        const step = l.step >= 0 ? steps[l.step] : undefined;
        return {
          name: step?.name ?? 'After the workout',
          plannedSeconds: step?.seconds,
          seconds: l.to - l.from,
          control: step?.control,
          targetWatts: step?.watts,
          targetEndWatts: step?.rampTo,
          targetGradientPct: step?.gradient,
          power: statOf(slice, (s) => s.power),
          cadence: statOf(slice, (s) => s.cadence, new CadenceStat()),
          heartRate: statOf(slice, (s) => s.heartRate),
        };
      }),
      ftpTests: (ride.ftpResults ?? []).map((f: RideFtpResult) => ({
        step: f.name,
        kind: f.kind ?? 'ftp',
        seconds: f.seconds,
        plannedSeconds: f.plannedSeconds,
        avgPower: r1(f.avg),
        maxPower: f.max,
        bestMinutePower: f.best60,
        storedCpEffortW: f.cpWatts,
        estimatedFtp: f.estimate,
      })),
    };
  }

  let route;
  if (ride.route) {
    const f = ride.route.file;
    const gain = ascentRidden(ride);
    route = {
      name: f.name,
      ...(f.wind ? { wind: f.wind } : {}),
      difficultyPct: ride.route.difficulty,
      skippedM: Math.round(ride.route.skipped ?? 0),
      ascentRiddenM: Math.round(gain),
      endAltitudeM: r1(ride.samples.at(-1)?.altitude),
      ...raceSummary(ride.route),
      ...scoreSummary(ride),
    };
  }

  return {
    format: RIDE_FORMAT,
    version: RIDE_VERSION,
    id: ride.id,
    kind,
    startedAt: new Date(t.start).toISOString(),
    endedAt: new Date(t.end).toISOString(),
    timerSeconds: Math.round(t.timerSec),
    elapsedSeconds: Math.round(t.elapsedSec),
    distanceM: Math.round(t.distance),
    maxSpeedKmh: kmh(t.maxSpeed),
    avgSpeedKmh: t.timerSec > 0 ? r1((t.distance / t.timerSec) * 3.6) : undefined,
    power: {
      ...stat(t.power),
      normalized: r1(np),
      intensityFactor: r1(intensity, 2),
      tss: r1(tss, 0),
    },
    cadence: stat(t.cadence),
    heartRate: stat(t.heartRate),
    workout,
    route,
    ftpUsedW: ftp,
    zones: ride.zones && zoneSummary(ride, ride.zones),
    setup: {
      gearing: ride.gearing ?? 'virtual',
      ...(ride.gearing === 'physical'
        ? {}
        : {
            chainringTeeth: settings.chainring,
            cogTeeth: settings.cog,
            gearPreset: settings.gearPreset,
          }),
      riderMassKg: settings.riderMass,
      bikeMassKg: settings.bikeMass,
    },
    files: { fit: opts.fitFile, samplesCsv: opts.csvFile },
  };
}

export type RideSummary = ReturnType<typeof summarizeRide>;

/** One row per second the timer ran. Empty cells for missing readings. */
export function samplesCsv(ride: Ride): string {
  const gear = ride.gearing !== 'physical';
  const head = [
    'elapsed_s',
    'time',
    'power_w',
    'cadence_rpm',
    'heart_rate_bpm',
    'speed_kmh',
    'distance_m',
    ...(gear ? ['gear'] : []),
    'gradient_pct',
    'target_w',
    'altitude_m',
    'lat',
    'lon',
  ];
  const t0 = ride.samples[0]?.t ?? ride.startedAt;
  const cell = (v: number | string | undefined) => (v === undefined ? '' : String(v));
  const rows = ride.samples.map((s) =>
    [
      Math.round((s.t - t0) / 1000),
      new Date(s.t).toISOString(),
      s.power,
      s.cadence,
      s.heartRate,
      kmh(s.speed),
      Math.round(s.distance),
      ...(gear ? [s.gear] : []),
      r1(s.gradient * 100, 2),
      s.target,
      r1(s.altitude),
      s.lat !== undefined ? Math.round(s.lat * 1e6) / 1e6 : undefined,
      s.lon !== undefined ? Math.round(s.lon * 1e6) / 1e6 : undefined,
    ]
      .map(cell)
      .join(','),
  );
  return `${head.join(',')}\n${rows.join('\n')}\n`;
}
