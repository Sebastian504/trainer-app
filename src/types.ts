import type { FieldSize } from './fieldLayout';
import { defaultFields, type FieldPref } from './fields';
import type { GearPreset } from './gearing';
import type { RouteFile } from './route';
import type { ParamValues, ResolvedWorkout } from './workout';
import { DEFAULT_ZONES, type RideZones, type ZoneBounds } from './zones';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

/** Fields are undefined when the device sent no value (never invented). */
export interface BikeData {
  speedMps?: number;
  cadenceRpm?: number;
  powerW?: number;
}

export interface Sample {
  /** Unix ms, wall clock */
  t: number;
  power?: number;
  cadence?: number;
  heartRate?: number;
  /** Virtual speed, m/s */
  speed?: number;
  /** Virtual distance, m */
  distance: number;
  gear: number;
  gradient: number;
  /** Target power in effect, if the workout step had one (FR-10.10) */
  target?: number;
  /** Route: altitude (m) and position at the ride's distance (FR-11.9) */
  altitude?: number;
  lat?: number;
  lon?: number;
}

/** Virtual gears shifted by the app, or the bike's own gears (physical-gears PRD) */
export type Gearing = 'virtual' | 'physical';

export const HISTORY_WINDOWS_MIN = [1, 3, 5, 10] as const;
export type HistoryWindowMin = (typeof HISTORY_WINDOWS_MIN)[number];

export interface Settings {
  gearing: Gearing;
  chainring: number;
  cog: number;
  riderMass: number;
  bikeMass: number;
  cda: number;
  crr: number;
  trainerMass: number;
  gearPreset: GearPreset;
  autoPause: boolean;
  /** Race the fastest time of a route as a ghost (FR-25.6), or par in a scored race (FR-29.6) */
  ghost: boolean;
  /** In a scored race, your best score rides beside the par ghost (FR-29.6) */
  bestGhost: boolean;
  /** Map tiles behind a route (FR-20.6) */
  mapBackground: boolean;
  /** Window of the tile history graphs in minutes (FR-9.3) */
  historyWindowMin: HistoryWindowMin;
  /** The ride fields, in the rider's order (FR-21.7) */
  fields: FieldPref[];
  fieldSize: FieldSize;
  /** Leave out fields that have nothing to show (FR-21.13) */
  hideEmptyFields: boolean;
  /** Entered by the rider; without it there are no heart rate zones (FR-22.2) */
  maxHr?: number;
  zones: ZoneBounds;
}

export const DEFAULT_SETTINGS: Settings = {
  gearing: 'virtual',
  chainring: 34,
  cog: 14,
  riderMass: 75,
  bikeMass: 10,
  cda: 0.32,
  crr: 0.004,
  trainerMass: 75,
  gearPreset: 'default',
  autoPause: true,
  ghost: true,
  bestGhost: false,
  mapBackground: true,
  historyWindowMin: 5,
  fields: defaultFields(),
  fieldSize: 'medium',
  hideEmptyFields: true,
  zones: DEFAULT_ZONES,
};

export interface TimerEvent {
  /** Unix ms */
  t: number;
  type: 'start' | 'stop';
}

/** A workout ridden: enough to rebuild the position, laps and results (FR-10.10). */
export interface RideWorkout {
  resolved: ResolvedWorkout;
  values: ParamValues;
  /** Timer seconds at which the rider skipped a step */
  skips: number[];
  /** `link`: a custom workout that came in a coach link and is not in the library (FR-16.6) */
  origin?: 'link';
}

/** A route ridden, kept with the ride so it can be recovered and exported alone (FR-11.9) */
export interface RideRoute {
  file: RouteFile;
  /** Percent, in force now */
  difficulty: number;
  /** The difficulty was below 100 % at some time in the ride, even if it was set back */
  eased?: boolean;
  /**
   * Metres of the route skipped with the skip key. The route position is the ridden distance
   * plus this, so the recorded distance has no jump (FR-11).
   */
  skipped?: number;
  /** The skipped stretches */
  gaps?: RouteGap[];
  /** Absent in rides from before route races */
  race?: RaceProgress;
}

/** The race against the clock on a route ride (FR-25), kept with the ride so a reload keeps it */
export interface RaceProgress {
  /** Fingerprint of the route */
  course: string;
  /** Unix ms of the Start, where the race clock begins */
  startedAt: number;
  /** The race time, once the end of the route is crossed */
  seconds?: number;
  /** Route position in whole metres for every second of race time */
  trace: number[];
  /** Bluetooth names of the trainers used */
  trainers: string[];
  /** Power times time and time with power while moving, for the average */
  joules: number;
  powerS: number;
  beats: number;
  heartS: number;
  /** Mock mode: a stretch was filled in instead of ridden */
  skipped?: boolean;
  /** A calibration ride set the gradient during it */
  calibrated?: boolean;
  /** The entry raced as the ghost: the fastest at Start */
  ghost?: string;
  /** The rider, bike, and road values at the finish */
  setup?: { riderMass: number; bikeMass: number; cda: number; crr: number };
  /** The rank at the finish, counting this ride */
  rank?: number;
}

/** A stretch of a route jumped over with the skip key */
export interface RouteGap {
  /** Route metres */
  from: number;
  to: number;
  /** Number of samples recorded before the skip: the altitude jumps between this and the one before */
  at: number;
  /** Altitude at `to` less altitude at `from`, metres. It does not count as climbed. */
  rise: number;
}

/** Result of a max-effort step that asked for an FTP estimate (FR-10.13), kept with the ride */
export interface RideFtpResult {
  /** Absent in rides from before ramp and CP tests: an FTP effort */
  kind?: 'ftp' | 'ramp' | 'cp';
  name: string;
  seconds: number;
  plannedSeconds: number;
  avg?: number;
  max?: number;
  /** Ramp: the best average over 60 s */
  best60?: number;
  /** FTP effort: 95 % of the average, only for the full length. Ramp: 75 % of the best minute. */
  estimate?: number;
  /** CP effort: the average power that was stored in the series */
  cpWatts?: number;
}

export interface Ride {
  id: string;
  startedAt: number;
  samples: Sample[];
  events: TimerEvent[];
  /** 'stopped' once finished; anything else means it was interrupted */
  status: 'running' | 'paused' | 'stopped';
  endedAt?: number;
  workout?: RideWorkout;
  route?: RideRoute;
  ftpResults?: RideFtpResult[];
  /** The zones in force at Start (FR-22.9); rides from before have none */
  zones?: RideZones;
  /** The ability the ride was started with, which par needs later (FR-28.10) */
  ability?: RideAbility;
  /** Set for a calibration race (FR-28.6) */
  calibration?: RideCalibration;
  /** Set for a scored race (FR-29) */
  scored?: RideScored;
  /** Only set for physical gears; absent means virtual gears */
  gearing?: 'physical';
}

export interface RideAbility {
  /** Critical power, W */
  cp: number;
  wprimeKj: number;
  state: 'entered' | 'measured' | 'provisional';
}

export interface RideScored {
  /** Library id of the course */
  course: string;
  /** The board entry raced as your best ghost */
  bestGhost?: string;
  /** Set at the finish, or at Stop for a race that did not get there */
  result?: {
    /** Why the ride does not count at all; absent when it does */
    why?: string;
    seconds?: number;
    /** Par time, s; absent without a threshold power */
    par?: number;
    /** Why the score does not rank */
    unofficial?: 'entered' | 'provisional' | 'far';
    /** The place on the board it has, or would have had */
    place?: number;
    /** An effort of the race's own length, which raises the ability at Stop (FR-29.4) */
    effort?: { seconds: number; watts: number };
  };
}

export interface RideCalibration {
  kind: 'short' | 'long';
  /** Library id of the course */
  course: string;
  /** The coaching target, W, when there is something to base it on (FR-28.8) */
  targetW?: number;
  /** Set at the finish, or at Stop for a race that did not get there */
  result?: {
    /** Why the race does not count; absent when it does */
    why?: string;
    seconds?: number;
    /** Average over the race time, zeros included */
    watts?: number;
    /** Threshold power after it, and before */
    now?: number;
    was?: number;
    measured?: boolean;
    /** An earlier, stronger effort of this race stands */
    kept?: number;
    /** Why the two races give no measurement */
    problem?: string;
  };
}
