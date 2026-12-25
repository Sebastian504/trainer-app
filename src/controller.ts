import { stateOf, valuesAt } from './ability';
import {
  brokenEffort,
  MIN_SHORT_S,
  raceEffort,
  WARMUP_S,
  whyNotCalibrated,
  type RaceKind,
  calibrationRecordOf,
  recordingOf,
} from './abilityRace';
import { makeBackup, restoreBackup, type Backup } from './backup';
import { MemoryBoardStore, type BoardStore } from './boardStore';
import {
  convert,
  equivalentPower,
  PAR_VERSION,
  parOf,
  positionAt as parPositionAt,
  timeAt,
  type Par,
  type Timeline,
} from './par';
import { bodyOf, SPEED_MODEL_VERSION } from './physics';
import {
  bestOf,
  placeOf,
  scoreOf,
  shareOf,
  unofficialOf,
  type BoardEntry,
  type CalibrationRecord,
} from './score';
import type { ShifterLink, StrapLink, TrainerLink } from './ble/link';
import type { DeviceKind, RememberedDevices } from './rememberedDevices';
import {
  clampGear,
  encodeSimulation,
  simulationParams,
  GEAR_COUNT,
  type EncodedSim,
  type InclinationRange,
} from './gearing';
import {
  DEFAULT_TRAINER_MASS,
  effectiveRange,
  TrainerProfiles,
  UNNAMED_TRAINER,
  type TrainerProfile,
} from './trainerProfile';
import { TrainerTest, type TestKind } from './trainerTest';
import { ControlError } from './ble/ftms';
import { explainConnectError, isChooserCancelled } from './ble/errors';
import { Calibration, summarise, toCsv } from './calibration';
import { buildDiagnostics, type DiagnosticsSnapshot } from './diagnostics';
import { HistoryBuffer } from './history';
import { MassCheck, massWayOff, WINDOW_S } from './massCheck';
import {
  advanceRace,
  courseOf,
  entryOf,
  ghostGap,
  ghostPosition,
  ghostTimeAt,
  newRace,
  sinceStart,
  rankEntries,
  rankOf,
  ruledOut,
  whyNotCounted,
  type RaceEntry,
} from './race';
import { MemoryRaceStore, type RaceStore } from './raceStore';
import { Recorder } from './recorder';
import { saveSettings } from './settings';
import { RideState, Stat } from './state';
import type { RideStore } from './storage';
import type {
  ConnectionStatus,
  Ride,
  RideAbility,
  RideCalibration,
  RideScored,
  RideRoute,
  RideWorkout,
  Sample,
  Settings,
} from './types';
import {
  baseGradient,
  nextSectionStart,
  clampDifficulty,
  coordsAt,
  elevationAt,
  headwindAt,
  DIFFICULTY_STEP,
  routeFromFile,
  toRouteFile,
  type Route,
} from './route';
import { loadDifficulty, saveDifficulty, type RouteLibrary } from './routeLibrary';
import {
  averagePower,
  checkEffort,
  estimateCp,
  isoDate,
  ProfileStore,
  rampEstimate,
  thresholdOfferFromRide,
  type CpEffort,
} from './powerProfile';
import type { WorkoutLibrary } from './workoutLibrary';
import {
  expandWorkout,
  positionAt,
  targetAt,
  type ParamValues,
  type Position,
  type ResolvedWorkout,
  type Step,
} from './workout';
import type { RideZones } from './zones';
import { keepScreenOn } from './wakelock';

export const MIN_SEND_INTERVAL_MS = 250; // at most 4 commands per second
export const KEEPALIVE_MS = 5000;
export const BACKOFF_S = [1, 2, 4, 8];
export const BACKOFF_LONG_S = 10;
export const GRADIENT_MIN = -0.05;
export const GRADIENT_MAX = 0.15;
export const GRADIENT_STEP = 0.005;

export interface ControllerOptions {
  settings: Settings;
  store: RideStore;
  /** Called from a click handler (Web Bluetooth needs a user gesture) */
  createTrainer: () => Promise<TrainerLink>;
  createStrap: () => Promise<StrapLink>;
  /** Optional handlebar buttons; without it the Shifter button is not offered */
  createShifter?: () => Promise<ShifterLink>;
  /** The devices to connect again at the next start */
  remembered?: RememberedDevices;
  /** Hands a finished ride to the rider as a .fit file */
  download?: (ride: Ride, settings: Settings) => void;
  /** The rider's power profile: FTP, CP, W′, and the CP series (FR-13.8) */
  profile?: ProfileStore;
  /** What is known about each trainer (FR-26) */
  trainers?: TrainerProfiles;
  /** Where the last-ridden time of a workout is kept (FR-13.17) */
  library?: Pick<WorkoutLibrary, 'markRidden'>;
  /** Remembers when a route was last ridden (FR-15.10) */
  routes?: Pick<RouteLibrary, 'markRidden'>;
  /** The times of the courses (FR-25.4) */
  races?: RaceStore;
  boards?: BoardStore;
  /** Mock mode: Skip records the data the skipped step or stretch would have produced */
  fillSkips?: boolean;
  /** Called after Stop with the finished ride, e.g. to write it to the coach folder */
  onRideSaved?: (ride: Ride) => void | Promise<void>;
  /** Called (after a short delay) when connections or errors change: the text of the session log */
  onDiagnostics?: (text: string, startedAt: Date) => void | Promise<void>;
}

type Device = DeviceKind | 'shifter';
type Link = TrainerLink | StrapLink | ShifterLink;
export type ErrorSlot = Device | 'command' | 'other';

/** A workout chosen for the next ride, or running now (FR-10.3) */
export interface ActiveWorkout {
  /** Library id, when picked from the library */
  id?: string;
  resolved: ResolvedWorkout;
  values: ParamValues;
  steps: Step[];
  /** A custom workout from a coach link, not in the library (FR-16.6) */
  origin?: 'link';
}

/** A calibration race chosen: warming up, then waiting for Start (FR-28.13) */
export interface PendingRace {
  /** A calibration race (FR-28), or a race against par (FR-29) */
  kind: RaceKind | 'scored';
  /** Library id of the course */
  course: string;
  targetW?: number;
  /** Unix ms; absent once the warm-up is over */
  warmupEnds?: number;
}

/** Result card of a test step: an FTP effort, a ramp, or a CP effort (FR-10.13, FR-13.12) */
export interface FtpResult {
  kind: 'ftp' | 'ramp' | 'cp';
  name: string;
  seconds: number;
  plannedSeconds: number;
  avg?: number;
  max?: number;
  /** Ramp: the best average over 60 s */
  best60?: number;
  /** FTP effort: 95 % of the average, only for the full length. Ramp: 75 % of the best minute. */
  estimate?: number;
  /** CP effort: what was stored, or why not */
  cp?: { effort?: CpEffort; problem?: string; sameDay: boolean };
}

/**
 * Glue between the UI, the gearing model, the trainer and the recorder.
 * The only module that sends commands to the trainer.
 */
/**
 * Soft start of ERG. A trainer in ERG sets the resistance that makes the target power at the
 * current cadence, so at 0 rpm it is very hard to get going. Until the rider pedals at
 * SOFT_MIN_RPM, the power sent is held at SOFT_START_W. Then it rises by SOFT_RAMP_W_PER_S up to
 * the target. It starts again after SOFT_HOLD_S below that cadence, and after a pause.
 */
export const SOFT_START_W = 40;
export const SOFT_MIN_RPM = 35;
export const SOFT_HOLD_S = 2;
export const SOFT_RAMP_W_PER_S = 10;
/** Harder and Easier change the target of an ERG step by this much, for that step only */
export const NUDGE_W = 5;
export const MIN_TARGET_W = 20;

/** A calibration race or a scored one: ridden at 100 %, without changing the preference */
const isRace = (ride: Ride | undefined): boolean => !!(ride?.calibration || ride?.scored);

/** A board entry converted to today's par (FR-29.6) */
function bestLine(e: BoardEntry, par: Timeline): Timeline {
  // their ride as times at the same positions, read from the trace
  const at = { step: e.step, length: e.length };
  const times = e.parTimes.map((_, i) => ghostTimeAt(e, Math.min(e.length, i * e.step), e.length));
  return convert({ ...at, times }, { ...at, times: e.parTimes }, par);
}

export class Controller {
  readonly state: RideState;
  readonly recorder: Recorder;
  /** Rolling per-second history behind the tile graphs (FR-9) */
  readonly graphHistory = new HistoryBuffer();
  settings: Settings;

  trainer?: TrainerLink;
  strap?: StrapLink;
  shifter?: ShifterLink;
  status: Record<Device, ConnectionStatus> = {
    trainer: 'disconnected',
    strap: 'disconnected',
    shifter: 'disconnected',
  };
  limited = false;
  /** The resistance does not fit the set mass; a new `id` for every warning */
  massWarning?: { id: number; text: string };
  private massCheck = new MassCheck();
  private massWarnedAt = -Infinity;
  calibration?: Calibration;
  readonly trainers: TrainerProfiles;
  /** Bluetooth name of the trainer whose profile is applied */
  trainerName?: string;
  /** A trainer seen for the first time: offer the test, once. A new `id` for every offer. */
  testOffer?: { id: number; text: string };
  trainerTest?: TrainerTest;
  /** Gradient the next calibration ride uses, as a fraction */
  calibrationGradient = 0;
  /** Errors by source, so one cannot hide or clear another */
  errors: Partial<Record<ErrorSlot, string>> = {};
  get errorList(): string[] {
    return Object.values(this.errors).filter((m): m is string => !!m);
  }
  /** Errors with their source, so the UI can dismiss one */
  get errorEntries(): [ErrorSlot, string][] {
    return (Object.entries(this.errors) as [ErrorSlot, string | undefined][]).filter(
      (e): e is [ErrorSlot, string] => !!e[1],
    );
  }
  /** The rider has seen it; it comes back only if the problem happens again */
  dismissError(slot: ErrorSlot): void {
    this.errors[slot] = undefined;
    this.emit();
  }
  get error(): string | undefined {
    return this.errorList[0];
  }
  lastSim?: EncodedSim;
  /** A ride interrupted by a reload, waiting for the rider's decision */
  recovered?: Ride;
  /** The store has been asked for an interrupted ride, so `recovered` is final */
  recoveryChecked = false;
  /** Workout for the next ride, or the one being ridden */
  workout?: ActiveWorkout;
  /** Where the workout is; undefined without a workout (FR-10.4) */
  position?: Position;
  workoutComplete = false;
  /** Route for the next ride, or the one being ridden (FR-11.4) */
  route?: Route;
  /** Library id of the route, when picked from the library */
  routeId?: string;
  /** Percent, 10 to 100 (FR-11.7) */
  difficulty = loadDifficulty();
  /** The summit is reached: the ride goes on as a free ride (FR-11.5) */
  routeComplete = false;
  /** Shows the "route complete" message */
  routeMessage = false;
  /** The times of the courses (FR-25) */
  readonly races: RaceStore;
  /** Grows with every change of the times, so that tables read them again */
  racesRev = 0;
  /** The fastest time of the course as it was at Start */
  private ghost?: RaceEntry;
  /**
   * The time since Start at the last second, which the ghost and the gap are shown for. The ghost
   * rides on after the rider's finish.
   */
  private raceSeconds = 0;
  private raceSaving: Promise<void> = Promise.resolve();
  readonly boards: BoardStore;
  /** Raised when a board changes, so the views read it again */
  boardRev = 0;
  /** The par ride of the scored race that is on (FR-29.1) */
  private par?: Par;
  /** Your best score on the course, converted to today's par (FR-29.6) */
  private best?: Timeline;
  ftpResult?: FtpResult;
  /** A threshold power the last ride suggests, waiting for the rider's answer (FR-13.11) */
  thresholdOffer?: number;
  /** The calibration race that is next (FR-28.6) */
  race?: PendingRace;
  private warmupTimer?: ReturnType<typeof setTimeout>;
  /** The threshold power that the ride just stopped raised (FR-28.3) */
  rise?: { rideId: string; was: number; now: number };
  /** The ride just stopped, shown in the post-ride dialog once any result is decided (FR-18.8) */
  postRide?: Ride;
  readonly profile: ProfileStore;
  /** Shown when ERG steps run as gear-and-gradient steps (FR-10.8) */
  notice?: string;
  readonly commandLog: string[] = [];
  readonly reconnectLog: string[] = [];
  /** The result of every test run in this app session, for the debug drawer */
  readonly testLog: string[] = [];
  /** Everything notable in this app session, for the coach folder's logs/ */
  readonly sessionLog: string[] = [];
  readonly sessionStart = new Date();
  private diagTimer?: ReturnType<typeof setTimeout>;

  private ergRejected = false;
  /** Ease ERG in from a standstill (tests of other things switch it off) */
  softStart = true;
  private softCeiling = SOFT_START_W;
  private slowSeconds = Infinity;
  private softAt = 0;
  /** The rider's change of the target, for one step of the workout */
  private nudge = { index: -1, watts: 0 };
  /** The last target sent in ERG, so a ramp sends only when the whole watts change */
  private lastErgTarget?: number;
  private listeners = new Set<() => void>();
  private dirty = false;
  private inFlight = false;
  private lastSendCause = '';
  private limitRecordedAt = -Infinity;
  private limitRecorded = false;
  private lastSentAt = 0;
  private sendTimer: ReturnType<typeof setTimeout> | undefined;
  private keepAlive: ReturnType<typeof setInterval>;
  private historyTimer: ReturnType<typeof setInterval>;
  private userDisconnected: Record<Device, boolean> = {
    trainer: true,
    strap: true,
    shifter: true,
  };
  private attempting: Record<Device, boolean> = {
    trainer: false,
    strap: false,
    shifter: false,
  };
  /** Counts the rider's connects and disconnects, so a restore still under way stands back */
  private touched: Record<Device, number> = { trainer: 0, strap: 0, shifter: 0 };
  private retry: Partial<Record<Device, ReturnType<typeof setTimeout>>> = {};
  private unsubs: Partial<Record<Device, (() => void)[]>> = {};

  constructor(private opts: ControllerOptions) {
    this.settings = opts.settings;
    this.profile = opts.profile ?? new ProfileStore(memoryStorage());
    this.profile.subscribe(() => this.emit());
    this.state = new RideState(this.settings);
    this.trainers =
      opts.trainers ?? new TrainerProfiles(memoryStorage(), opts.settings.trainerMass);
    this.races = opts.races ?? new MemoryRaceStore();
    this.boards = opts.boards ?? new MemoryBoardStore();
    this.recorder = new Recorder(this.state, opts.store, () => this.settings);
    this.recorder.getTarget = () => this.currentTarget;
    this.recorder.getZones = () => this.currentZones;
    this.recorder.getPosition = () => {
      const r = this.route;
      const d = this.routePosition;
      return r && { altitude: elevationAt(r, d), ...coordsAt(r, d) };
    };
    this.recorder.onSecond = (now, step) => this.followRace(now, step);
    this.recorder.onChange = () => {
      this.syncRoute();
      this.syncWorkout();
      this.emit();
    };
    this.keepAlive = setInterval(() => {
      // in simulation the gradient follows the speed, so it is sent again every second (FR-24.6)
      if (!this.ergActive || Date.now() - this.lastSentAt >= KEEPALIVE_MS) this.requestSend();
    }, 1000);
    this.historyTimer = setInterval(() => {
      this.sampleHistory();
      this.checkMass();
    }, 1000);
    this.raceSaving = this.keepRecordings();
    void opts.store
      .loadInProgress()
      .then((r) => {
        if (r && r.status !== 'stopped') this.recovered = r;
      })
      .catch(() => undefined)
      .finally(() => {
        this.recoveryChecked = true;
        this.emit();
      });
  }

  /** Whether this browser can offer the optional handlebar shifter */
  get hasShifter(): boolean {
    return !!this.opts.createShifter;
  }

  dispose(): void {
    clearInterval(this.keepAlive);
    clearInterval(this.historyTimer);
    clearTimeout(this.sendTimer);
    this.trainerTest?.cancel();
    keepScreenOn(false);
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  /** The zones from the settings and the FTP as they are now */
  get currentZones(): RideZones {
    // the anchor of the power zones keeps its old name in stored rides
    const ftp = this.profile.threshold;
    const { maxHr, zones } = this.settings;
    return {
      ...(ftp ? { ftp } : {}),
      ...(maxHr ? { maxHr } : {}),
      power: [...zones.power],
      hr: [...zones.hr],
    };
  }

  /** The zones that count now: those of the ride that is on, else the current ones (FR-22.9) */
  get zones(): RideZones {
    const s = this.recorder.status;
    const on = s === 'running' || s === 'paused';
    return (on && this.recorder.ride?.zones) || this.currentZones;
  }

  // ---- shifting and gradient (FR-3, FR-4) ----

  /** +1 harder, -1 easier */
  shift(delta: 1 | -1): void {
    if (this.calibration?.running) return;
    if (this.ergActive) return this.nudgeTarget(delta);
    if (this.settings.gearing === 'physical') return; // the rider shifts the bike
    const gear = clampGear(this.state.gear + delta);
    if (gear === this.state.gear) return;
    this.state.gear = gear;
    this.requestSend();
    this.emit();
  }

  changeGradient(steps: number): void {
    // the warm-up is a flat road
    if (this.calibration?.running || this.ergActive || this.warmingUp) return;
    if (this.routeActive) {
      this.changeDifficulty(steps);
      return;
    }
    const g = Math.round((this.state.gradient + steps * GRADIENT_STEP) / GRADIENT_STEP);
    this.state.gradient = Math.min(GRADIENT_MAX, Math.max(GRADIENT_MIN, g * GRADIENT_STEP));
    this.requestSend();
    this.emit();
  }

  // ---- calibration ride (PRD test plan 3) ----

  /** Steps through gears 1 to 24 at the chosen gradient. Shifting is locked until it ends. */
  startCalibration(): void {
    if (this.settings.gearing === 'physical') return; // it steps through virtual gears
    if (this.status.trainer !== 'connected') {
      this.setError('other', 'Connect the trainer before starting a calibration ride.');
      this.emit();
      return;
    }
    if (this.calibration?.running || this.trainerTest?.running) return;
    const saved = { gear: this.state.gear, gradient: this.state.gradient };
    const state = this.state;
    const table = (gear: number) => {
      const was = state.gear;
      state.gear = gear;
      const out = { ratio: state.ratio, k: state.k };
      state.gear = was;
      return out;
    };
    const gradient = this.calibrationGradient;
    let logged = false;
    const cal = new Calibration({
      gradient,
      settings: () => this.settings,
      range: () => this.range,
      setGear: (g) => {
        state.gear = g;
        state.gradient = gradient;
        this.requestSend();
      },
      read: () => {
        const l = state.snapshot();
        return { power: l.power, cadence: l.cadence, realSpeed: state.realSpeed() };
      },
      ratio: (g) => table(g).ratio,
      k: (g) => table(g).k,
      limited: () => this.limited,
      onChange: () => {
        if (!cal.running && this.calibration === cal) {
          // the last step reports twice
          if (!logged) this.logCalibration(cal);
          logged = true;
          state.gear = saved.gear;
          state.gradient = saved.gradient;
          this.requestSend();
        }
        this.emit();
      },
    });
    this.calibration = cal;
    cal.start();
  }

  /** `detail` is shown in the drawer only, not in the session log */
  private logTest(line: string, detail?: string): void {
    this.testLog.push(`${time()} ${line}${detail ? `\n${detail.trimEnd()}` : ''}`);
    if (this.testLog.length > 20) this.testLog.shift();
    this.record(line);
  }

  private logCalibration(cal: Calibration): void {
    const sum = summarise(cal.results);
    const median = sum.medianVsPredicted;
    this.logTest(
      `Calibration ride ${cal.status}: ${sum.steps} steps, ${sum.inRange} of ${sum.withDelta} in range` +
        (median === undefined ? '' : `, median measured/model ${median.toFixed(2)}`),
      cal.results.length ? toCsv(cal.results, this.settings, cal.gradient) : undefined,
    );
  }

  // ---- trainer profiles (FR-26) ----

  /** The profile applied to the trainer, if one is known */
  get trainerProfile(): TrainerProfile | undefined {
    return this.trainerName === undefined ? undefined : this.trainers.get(this.trainerName);
  }

  /** The gradients the trainer is asked for: the reported range, or what was measured */
  get range(): InclinationRange {
    return effectiveRange(
      this.trainer?.inclinationRange ?? { minPct: -10, maxPct: 20 },
      this.trainerProfile,
    );
  }

  /** On connect and reconnect, before the first command (FR-26.3) */
  private applyTrainer(): void {
    const name = this.trainer?.deviceName ?? UNNAMED_TRAINER;
    const { profile, isNew } = this.trainers.connect(name, this.trainer?.deviceInfo);
    this.trainerName = name;
    this.useMass(profile.trainerMass);
    const max = profile.maxGradient;
    this.record(
      `trainer profile "${name}": mass ${profile.trainerMass} kg` +
        (max ? `, highest gradient ${max.atLeast ? 'at least ' : ''}${max.pct} %` : ''),
    );
    if (isNew) {
      this.testOffer = {
        id: Date.now(),
        text: `New trainer: ${name}. A test ride measures how to drive it.`,
      };
    }
  }

  /** The trainer mass in force is part of the settings the physics reads */
  private useMass(trainerMass: number): void {
    if (trainerMass === this.settings.trainerMass) return;
    this.settings = { ...this.settings, trainerMass };
    this.state.settings = this.settings;
    saveSettings(this.settings);
  }

  /** A trainer mass typed in by the rider */
  setTrainerMass(kg: number): void {
    if (this.trainerName === undefined || !(kg > 0)) return;
    this.trainers.update(this.trainerName, { trainerMass: kg });
    this.useMass(kg);
    this.requestSend();
    this.emit();
  }

  deleteTrainerProfile(): void {
    if (this.trainerName === undefined) return;
    this.trainers.delete(this.trainerName);
    this.useMass(DEFAULT_TRAINER_MASS);
    this.requestSend();
    this.emit();
  }

  /** With a trainer connected and no ride on. Returns false when it cannot start. */
  startTrainerTest(kind: TestKind): boolean {
    const t = this.trainer;
    const s = this.recorder.status;
    if (!t || this.status.trainer !== 'connected' || this.trainerName === undefined) return false;
    if (s === 'running' || s === 'paused') return false;
    if (this.calibration?.running || this.trainerTest?.running) return false;
    let was = false;
    const test: TrainerTest = new TrainerTest(kind, {
      trainerMass: this.settings.trainerMass,
      name: this.trainerName,
      reportedMaxPct: t.inclinationRange.maxPct,
      send: (gradientPct) => {
        const enc = encodeSimulation({
          windSpeed: 0,
          gradientPct,
          crr: this.settings.crr,
          cw: 0,
        });
        this.lastSim = enc;
        this.log(`trainer test → ${JSON.stringify(enc)}`, false);
        return t.setSimulation(enc);
      },
      read: () => ({ power: this.state.snapshot().power, speed: this.state.realSpeed() }),
      onChange: () => {
        if (was !== test.running) {
          was = test.running;
          keepScreenOn(was);
          if (was) this.record(`trainer test ${kind} started`);
          else {
            this.logTest(describeTest(test));
            // the app's own gradient again
            this.requestSend();
          }
        }
        this.emit();
      },
    });
    this.trainerTest = test;
    this.limited = false;
    test.start();
    return true;
  }

  /** Keep what the test measured in the profile of the tested trainer */
  saveTrainerTest(): void {
    const test = this.trainerTest;
    if (!test?.hasResult) return;
    const profile = this.trainers.update(test.name, {
      testedAt: Date.now(),
      ...(test.mass?.ok ? { trainerMass: test.mass.mass } : {}),
      ...(test.maxGradient ? { maxGradient: test.maxGradient } : {}),
    });
    if (test.name === this.trainerName) this.useMass(profile.trainerMass);
    this.logTest(`Trainer test saved to the profile of ${test.name}`);
    this.trainerTest = undefined;
    this.requestSend();
    this.emit();
  }

  /** Leave the test; nothing changes */
  closeTrainerTest(): void {
    this.trainerTest?.cancel();
    this.trainerTest = undefined;
    this.emit();
  }

  get canShiftHarder(): boolean {
    return this.state.gear < GEAR_COUNT;
  }

  updateSettings(s: Settings): void {
    // The mode changes the physics, so it waits for the end of the ride
    if (this.recorder.status === 'running' || this.recorder.status === 'paused') {
      s = { ...s, gearing: this.settings.gearing };
    }
    // the trainer mass belongs to the trainer's profile: a copy of the settings made before the
    // trainer connected must not overwrite it
    s = { ...s, trainerMass: this.settings.trainerMass };
    this.settings = s;
    this.state.settings = s;
    saveSettings(s);
    this.requestSend();
    this.emit();
  }

  // ---- climbs (FR-11) ----

  /** A route steers the gradient: the keys change the difficulty instead (FR-11.7) */
  get routeActive(): boolean {
    return !!this.route && !this.routeComplete;
  }

  private get routeRunning(): boolean {
    const s = this.recorder.status;
    return !!this.route && !!this.recorder.ride?.route && (s === 'running' || s === 'paused');
  }

  /** Select or clear the route for the next ride. Not possible during a ride (FR-11.4). */
  selectRoute(route?: Route, id?: string): void {
    if (this.recorder.status === 'running' || this.recorder.status === 'paused') return;
    this.dropRace();
    if (this.workout) {
      this.clearWorkout();
      this.requestSend();
    }
    this.route = route;
    this.routeId = route ? id : undefined;
    this.routeComplete = false;
    this.routeMessage = false;
    this.emit();
  }

  changeDifficulty(steps: number): void {
    const v = clampDifficulty(this.difficulty + steps * DIFFICULTY_STEP);
    if (v === this.difficulty) return;
    this.difficulty = v;
    // a calibration race starts at 100 % and leaves the rider's preference alone
    if (!this.routeRunning || !isRace(this.recorder.ride)) saveDifficulty(v);
    const ride = this.recorder.ride;
    if (ride?.route && this.routeRunning) {
      ride.route.difficulty = v;
      if (v < 100) ride.route.eased = true;
      this.recorder.save();
    }
    this.emit(); // the gradient follows at the next second
  }

  dismissRouteMessage(): void {
    this.routeMessage = false;
    this.emit();
  }

  /** The wind against the rider where they are on the route, m/s; 0 off a route (FR-24) */
  get headwind(): number {
    const r = this.route;
    if (!r || !this.routeRunning || this.routeComplete || this.calibration?.running) return 0;
    return headwindAt(r, this.routePosition);
  }

  /** Where the rider is on the route: the ridden distance plus what a skip jumped over */
  get routePosition(): number {
    return this.state.distance + (this.recorder.ride?.route?.skipped ?? 0);
  }

  /** A gradient change lies ahead: skip does something */
  get canSkipRoute(): boolean {
    const r = this.route;
    return (
      !!r &&
      this.routeRunning &&
      !this.routeComplete &&
      nextSectionStart(r, this.routePosition) !== undefined
    );
  }

  /** Jump to the next gradient change. Nothing is recorded for the gap: the ride's distance stays continuous. */
  private skipRoute(): void {
    const r = this.route;
    const rr = this.recorder.ride?.route;
    if (!r || !rr || !this.routeRunning || this.routeComplete) return;
    const here = this.routePosition;
    const to = nextSectionStart(r, here);
    if (to === undefined) return;
    if (this.opts.fillSkips && this.recorder.ride?.samples.length) {
      const ride = this.recorder.ride;
      if (rr.race) rr.race.skipped = true;
      const last = ride.samples.at(-1) as Sample;
      const v = Math.max(last.speed ?? 0, 3);
      const n = Math.ceil((to - here) / v);
      this.recorder.inject(
        Array.from({ length: n }, (_, i) => {
          const d = here + v * (i + 1);
          return {
            ...last,
            t: last.t + 1000 * (i + 1),
            speed: v,
            distance: last.distance + v * (i + 1),
            gradient: baseGradient(r, Math.min(d, r.length - 1), this.difficulty),
            altitude: elevationAt(r, d),
            ...coordsAt(r, d),
          };
        }),
      );
      this.syncRoute();
      this.emit();
      return;
    }
    rr.skipped = (rr.skipped ?? 0) + (to - here);
    (rr.gaps ??= []).push({
      from: here,
      to,
      at: this.recorder.ride!.samples.length,
      rise: elevationAt(r, to) - elevationAt(r, here),
    });
    this.recorder.save();
    if (this.recorder.status === 'running') this.syncRoute();
    this.emit();
  }

  /** Once per second: the base gradient from the profile at the ride's distance (FR-11.6). */
  private syncRoute(): void {
    const r = this.route;
    if (!r || !this.routeRunning || this.recorder.status !== 'running') return;
    if (this.routeComplete) return;
    const d = this.routePosition;
    let g: number;
    if (d >= r.length) {
      this.routeComplete = true;
      this.routeMessage = true;
      g = 0;
    } else {
      g = baseGradient(r, d, this.difficulty);
    }
    if (g !== this.state.gradient) {
      this.state.gradient = g;
      this.requestSend();
    }
  }

  // ---- route races (FR-25) ----

  /** The clock, the trace, and the finish, once a second */
  private followRace(now: number, step?: { from: number; seconds: number }): void {
    const ride = this.recorder.ride;
    const r = this.route;
    const rr = ride?.route;
    const race = rr?.race;
    if (!ride || !r || !race) return;
    const name = this.status.trainer === 'connected' ? this.trainer?.deviceName : undefined;
    if (name && race.seconds === undefined && !race.trainers.includes(name)) {
      race.trainers.push(name);
    }
    if (this.calibration?.running && race.seconds === undefined) race.calibrated = true;
    let finished = false;
    if (step) {
      const live = this.state.snapshot();
      const skipped = rr.skipped ?? 0;
      finished = advanceRace(race, {
        now,
        from: step.from + skipped,
        to: this.routePosition,
        seconds: step.seconds,
        length: r.length,
        power: live.power,
        heartRate: live.heartRate,
      });
    }
    this.raceSeconds = sinceStart(race, now);
    if (!finished) return;
    const { riderMass, bikeMass, cda, crr } = this.settings;
    race.setup = { riderMass, bikeMass, cda, crr };
    if (!ruledOut(rr)) this.saveTime(ride, entryOf(race, ride));
    // after this tick, so that the sample of the finish is in
    if (ride.calibration) queueMicrotask(() => this.judgeRace(ride));
    if (ride.scored) queueMicrotask(() => this.judgeScore(ride));
  }

  // ---- scored races (FR-29) ----

  /** The par ride for the ability the ride started with, and its setup */
  private parFor(ride: Ride, route: Route): Par | undefined {
    const a = ride.ability;
    if (!a) return undefined;
    const body = bodyOf(ride.route?.race?.setup ?? this.settings);
    return parOf(route, { cp: a.cp, wprime: a.wprimeKj }, body);
  }

  /** Par on a course as a Start now would set it, and the ability it is for */
  parNow(route: Route): { par: Par; state: RideAbility['state'] } | undefined {
    const a = this.rideAbility(Date.now());
    if (!a) return undefined;
    const par = parOf(route, { cp: a.cp, wprime: a.wprimeKj }, bodyOf(this.settings));
    return { par, state: a.state };
  }

  /** The score of a finished race, its place on the board, and the effort it was (FR-29.3) */
  private judgeScore(ride: Ride): void {
    const scored = ride.scored;
    const rr = ride.route;
    const route = this.route;
    if (!scored || scored.result || !rr?.race) return;
    const why = whyNotCounted(rr);
    if (why || !route) {
      scored.result = { why: why ?? 'The route of the ride is not known.' };
      return this.scoreSettled(ride);
    }
    const { setup, trace, course } = rr.race;
    const seconds = rr.race.seconds!;
    const effort = raceEffort(ride);
    const result: NonNullable<RideScored['result']> = { seconds };
    scored.result = result;
    if (effort && !brokenEffort(ride) && seconds >= MIN_SHORT_S) result.effort = effort;
    const par = this.parFor(ride, route);
    const a = ride.ability;
    if (!par || !a || !setup) return this.scoreSettled(ride);
    result.par = par.seconds;
    const equivalent = equivalentPower(route, seconds, bodyOf(setup));
    const share = shareOf(equivalent, { cp: a.cp, wprime: a.wprimeKj }, seconds);
    const unofficial = unofficialOf(a.state, share);
    if (unofficial) result.unofficial = unofficial;
    // stronger than thought: the power the model gives for this time raises, not only the average
    if (unofficial === 'far' && result.effort) {
      result.effort = {
        ...result.effort,
        watts: Math.max(result.effort.watts, Math.round(equivalent)),
      };
    }
    const entry: BoardEntry = {
      id: ride.id,
      course,
      route: scored.course,
      name: route.name,
      date: ride.startedAt,
      seconds,
      par: par.seconds,
      score: scoreOf(seconds, par.seconds),
      equivalent: Math.round(equivalent),
      share,
      ...(effort ? { power: effort.watts } : {}),
      model: SPEED_MODEL_VERSION,
      parVersion: PAR_VERSION,
      cp: a.cp,
      wprimeKj: a.wprimeKj,
      ...(unofficial ? { unofficial } : {}),
      ...setup,
      trace: [...trace],
      recording: recordingOf(ride)!,
      step: par.step,
      length: par.length,
      parTimes: par.times,
    };
    const earlier = this.raceSaving;
    this.raceSaving = (async () => {
      await earlier;
      try {
        const same = (await this.boards.all()).filter((e) => e.course === course);
        result.place = placeOf(same, entry);
        await this.boards.add(entry);
      } catch (e) {
        this.setError('other', `The race could not be saved on your board: ${message(e)}`);
      }
      this.boardRev++;
      this.scoreSettled(ride);
    })();
  }

  private scoreSettled(ride: Ride): void {
    this.record(`race: ${JSON.stringify(ride.scored?.result)}`);
    if (this.recorder.ride === ride && this.recorder.status !== 'stopped') this.recorder.save();
    this.emit();
  }

  /** Par and, from the board, your best score on the course: read at Start and after a reload */
  private async loadGhosts(ride: Ride): Promise<void> {
    const scored = ride.scored;
    const race = ride.route?.race;
    const route = this.route;
    if (!scored || !race || !route) return this.loadGhost(ride);
    const par = this.parFor(ride, route);
    this.par = par;
    this.emit();
    if (!par) return;
    try {
      const same = (await this.boards.all()).filter((e) => e.course === race.course);
      if (this.recorder.ride !== ride) return;
      const entry = scored.bestGhost
        ? same.find((e) => e.id === scored.bestGhost)
        : bestOf(same.filter((e) => e.date < ride.startedAt));
      if (!entry) return;
      scored.bestGhost = entry.id;
      this.best = bestLine(entry, par);
      this.emit();
    } catch (e) {
      this.log(`your best ghost could not be loaded: ${message(e)}`);
    }
  }

  async deleteRace(id: string): Promise<void> {
    try {
      await this.boards.delete(id);
    } catch (e) {
      this.setError('other', `The race could not be deleted: ${message(e)}`);
    }
    this.boardRev++;
    this.emit();
  }

  // ---- calibration races (FR-28) ----

  get warmingUp(): boolean {
    return this.race?.warmupEnds !== undefined;
  }

  /** Seconds of warm-up left */
  get warmupLeft(): number {
    const end = this.race?.warmupEnds;
    return end === undefined ? 0 : Math.max(0, Math.ceil((end - Date.now()) / 1000));
  }

  /** Choose a calibration race: it opens with a warm-up on a flat road (FR-28.13) */
  selectRace(race: PendingRace & { route: Route }): void {
    if (this.recorder.status === 'running' || this.recorder.status === 'paused') return;
    const { route, ...pending } = race;
    this.selectRoute(route, pending.course);
    this.state.reset();
    this.race = { ...pending, warmupEnds: Date.now() + WARMUP_S * 1000 };
    this.warmupTimer = setTimeout(() => this.endWarmup(), WARMUP_S * 1000);
    keepScreenOn(true);
    this.requestSend();
    this.emit();
  }

  /** At the end of the warm-up, or on skipping it: ready, and only Start begins the race */
  endWarmup(): void {
    clearTimeout(this.warmupTimer);
    if (!this.race) return;
    delete this.race.warmupEnds;
    this.emit();
  }

  private dropRace(): void {
    clearTimeout(this.warmupTimer);
    if (!this.race) return;
    this.race = undefined;
    keepScreenOn(false);
  }

  /** Does the race count, and what follows from it; said once, at the finish or at Stop */
  private judgeRace(ride: Ride): void {
    const cal = ride.calibration;
    if (!cal || cal.result) return;
    const why = whyNotCalibrated(ride);
    const effort = raceEffort(ride);
    const result: NonNullable<RideCalibration['result']> = { ...effort, ...(why ? { why } : {}) };
    if (!why && effort) {
      Object.assign(
        result,
        this.profile.addCalibration(cal.kind, {
          ...effort,
          at: new Date(ride.startedAt).toISOString(),
          course: cal.course,
        }),
      );
      // a race is a ride: its efforts raise the ability at once, so the result is the final one
      this.profile.recordRide(
        ride.samples.map((s) => s.power),
        ride.startedAt,
      );
      if (result.now !== undefined) result.now = this.profile.threshold;
    } else if (effort && effort.seconds < 120 && cal.kind === 'short') {
      this.profile.useZurich();
    }
    cal.result = result;
    const record = calibrationRecordOf(ride);
    if (record) this.keepCalibration(record);
    this.record(`calibration race (${cal.kind}): ${JSON.stringify(result)}`);
    if (this.recorder.ride === ride && this.recorder.status !== 'stopped') this.recorder.save();
    this.emit();
  }

  private keepCalibration(record: CalibrationRecord): void {
    const earlier = this.raceSaving;
    this.raceSaving = (async () => {
      await earlier;
      try {
        await this.boards.keepCalibration(record);
      } catch (e) {
        this.log(`the race recording could not be kept: ${message(e)}`);
      }
    })();
  }

  /** The ability as the ride starts with it (FR-28.10) */
  private rideAbility(now: number): RideAbility | undefined {
    const a = this.profile.profile.ability;
    const state = stateOf(a, now);
    if (!a || state === 'none') return undefined;
    const v = valuesAt(a, now);
    return { cp: Math.round(v.cp), wprimeKj: Math.round(v.wprime * 10) / 10, state };
  }

  /** Put a finished time in the table. A failure is reported and never disturbs the ride. */
  private saveTime(ride: Ride, entry: RaceEntry): void {
    // the finish is kept at once, so that a reload cannot ride it again
    queueMicrotask(() => this.recorder.save());
    this.raceSaving = (async () => {
      try {
        const rank = rankOf(await this.races.list(entry.course), entry);
        await this.races.add(entry);
        if (ride.route?.race) ride.route.race.rank = rank;
        if (this.recorder.ride === ride && this.recorder.status !== 'stopped') this.recorder.save();
      } catch (e) {
        this.setError('other', `The route time could not be saved: ${message(e)}`);
      }
      this.racesRev++;
      this.emit();
    })();
  }

  /** Read the ghost of the ride that is on: at Start the fastest time, after a reload the same one */
  private async loadGhost(ride: Ride): Promise<void> {
    const race = ride.route?.race;
    if (!race) return;
    const resumed = race.ghost;
    try {
      const { ranked } = rankEntries(await this.races.list(race.course));
      if (this.recorder.ride !== ride) return;
      this.ghost = resumed
        ? ranked.find((e) => e.id === resumed)
        : // never the ride's own time, and not one added after its start
          ranked.find((e) => e.date < ride.startedAt);
      if (this.ghost) race.ghost = this.ghost.id;
      this.emit();
    } catch (e) {
      this.log(`ghost could not be loaded: ${message(e)}`);
    }
  }

  /** Why the ghost of this ride left, when it did */
  get ghostLeft(): string | undefined {
    const rr = this.routeRunning ? this.recorder.ride?.route : undefined;
    return this.settings.ghost && (this.ghost || this.par) && rr ? ruledOut(rr) : undefined;
  }

  /**
   * The ghost of the ride that is on: where it is, and the gap to it. In a scored race it is the par
   * ghost, and your best score may ride beside it.
   */
  get ghostNow():
    | { position: number; gap: number; par?: true; best?: { position: number; gap: number } }
    | undefined {
    const r = this.route;
    const rr = this.routeRunning ? this.recorder.ride?.route : undefined;
    if (!r || !rr?.race || !this.settings.ghost || ruledOut(rr)) return undefined;
    const t = this.raceSeconds;
    const time = rr.race.seconds ?? t;
    const here = Math.min(this.routePosition, r.length);
    if (this.recorder.ride?.scored) {
      if (!this.par) return undefined;
      const against = (line: Timeline) => ({
        position: parPositionAt(line, t),
        gap: time - timeAt(line, here),
      });
      return {
        ...against(this.par),
        par: true,
        ...(this.settings.bestGhost && this.best ? { best: against(this.best) } : {}),
      };
    }
    const ghost = this.ghost;
    if (!ghost) return undefined;
    return {
      position: ghostPosition(ghost, t, r.length),
      gap: ghostGap(ghost, time, here, r.length),
    };
  }

  async deleteTime(id: string): Promise<void> {
    try {
      await this.races.delete(id);
    } catch (e) {
      this.setError('other', `The time could not be deleted: ${message(e)}`);
    }
    this.racesRev++;
    this.emit();
  }

  // ---- structured workouts (FR-10) ----

  get workoutRunning(): boolean {
    const s = this.recorder.status;
    return !!this.workout && !!this.recorder.ride?.workout && (s === 'running' || s === 'paused');
  }

  get currentStep(): Step | undefined {
    const pos = this.position;
    return this.workoutRunning && pos && !pos.complete ? this.workout?.steps[pos.index] : undefined;
  }

  /** The target power of the current step as the workout plans it */
  private get plannedTarget(): number | undefined {
    const step = this.currentStep;
    const pos = this.position;
    if (!step || !pos) return undefined;
    return targetAt(step, this.recorder.timerSeconds - (pos.starts[pos.index] ?? 0));
  }

  /** The rider may change the target of this ERG step. Tests and efforts are ridden as planned. */
  get canNudge(): boolean {
    const s = this.currentStep;
    return this.ergActive && !!s && !s.ftpEstimate && !s.cpEffort;
  }

  /** The rider's change of the current step's target, watts */
  get nudgeWatts(): number {
    return this.canNudge && this.nudge.index === this.position?.index ? this.nudge.watts : 0;
  }

  /** Target power of the current step, with the rider's change; shown and recorded (FR-10.10) */
  get currentTarget(): number | undefined {
    const t = this.plannedTarget;
    return t === undefined || !this.nudgeWatts ? t : Math.max(MIN_TARGET_W, t + this.nudgeWatts);
  }

  /** What the trainer is asked to hold: the target, eased in from a standstill */
  get ergTarget(): number | undefined {
    const t = this.currentTarget;
    if (t === undefined) return undefined;
    return Math.round(this.softStart ? Math.min(t, this.softCeiling) : t);
  }

  /** The soft start is still holding the power below the target */
  get softStarting(): boolean {
    const t = this.currentTarget;
    return this.ergActive && t !== undefined && this.softCeiling < t;
  }

  /** Follow the rider's cadence for the soft start of ERG */
  private updateSoft(): void {
    const now = Date.now();
    const gap = (now - this.softAt) / 1000;
    this.softAt = now;
    if (gap > 3) {
      // a pause, or the first look: start again
      this.softCeiling = SOFT_START_W;
      this.slowSeconds = Infinity;
    }
    const dt = Math.min(2, gap);
    const cadence = this.state.snapshot(now).cadence;
    if (cadence !== undefined && cadence >= SOFT_MIN_RPM) {
      this.slowSeconds = 0;
      this.softCeiling += SOFT_RAMP_W_PER_S * dt;
    } else {
      this.slowSeconds += dt;
      if (this.slowSeconds >= SOFT_HOLD_S) this.softCeiling = SOFT_START_W;
    }
  }

  /** Harder (+1) or easier (-1) target power in an ERG step */
  nudgeTarget(delta: 1 | -1): void {
    const pos = this.position;
    if (!this.canNudge || !pos) return;
    const planned = this.plannedTarget ?? 0;
    const was = this.nudgeWatts;
    const next = Math.max(MIN_TARGET_W - planned, was + delta * NUDGE_W);
    if (next === was) return;
    this.nudge = { index: pos.index, watts: next };
    this.requestSend();
    this.emit();
  }

  /** Can the trainer hold a target power? False once it has refused or does not support it. */
  get ergAvailable(): boolean {
    return !this.ergRejected && this.trainer?.supportsTargetPower !== false;
  }

  /** The trainer is holding a target power: shift and gradient keys do nothing (FR-10.6) */
  get ergActive(): boolean {
    const s = this.currentStep;
    return !!s && s.control === 'erg' && this.ergAvailable;
  }

  /** Select or clear the workout for the next ride. Not possible during a ride (FR-10.3). */
  selectWorkout(
    resolved?: ResolvedWorkout,
    values: ParamValues = {},
    id?: string,
    origin?: 'link',
  ): void {
    if (this.recorder.status === 'running' || this.recorder.status === 'paused') return;
    this.dropRace();
    this.route = undefined;
    this.routeId = undefined;
    this.routeComplete = false;
    this.routeMessage = false;
    this.workout = resolved && {
      ...(id ? { id } : {}),
      ...(origin ? { origin } : {}),
      resolved,
      values,
      steps: expandWorkout(resolved),
    };
    this.position = this.workout && positionAt(this.workout.steps, 0, []);
    this.workoutComplete = false;
    this.ftpResult = undefined;
    this.emit();
  }

  /** Ends the current step and starts the next at once (FR-10.5). */
  skip(): void {
    if (this.warmingUp) return this.endWarmup();
    if (this.routeRunning) return this.skipRoute();
    const ride = this.recorder.ride;
    const step = this.currentStep;
    if (!step || !ride?.workout) return;
    const pos = this.position;
    const left = pos ? (pos.starts[pos.index] ?? 0) + step.seconds - this.recorder.timerSeconds : 0;
    if (this.opts.fillSkips && pos && left > 0) {
      const last = ride.samples.at(-1);
      const live = this.state.snapshot();
      const base = {
        power: last?.power ?? live.power ?? 150,
        cadence: last?.cadence ?? live.cadence ?? 90,
        heartRate: last?.heartRate ?? live.heartRate,
        speed: last?.speed ?? live.speed ?? 6,
        gear: this.state.gear,
      };
      const t0 = last?.t ?? Math.round(Date.now() / 1000) * 1000;
      const start = pos.starts[pos.index] ?? 0;
      const filled: Sample[] = [];
      for (let i = 0; i < left; i++) {
        const target = targetAt(step, this.recorder.timerSeconds + i - start);
        filled.push({
          ...base,
          ...(target !== undefined ? { power: target, target } : {}),
          t: t0 + 1000 * (i + 1),
          distance: this.state.distance + base.speed * (i + 1),
          gradient: step.gradient !== undefined ? step.gradient / 100 : this.state.gradient,
        });
      }
      this.recorder.inject(filled);
      this.syncWorkout();
      this.emit();
      return;
    }
    ride.workout.skips.push(this.recorder.timerSeconds);
    this.recorder.save();
    this.syncWorkout();
    this.emit();
  }

  /** "Keep my current value" or "Close": nothing is stored */
  dismissFtpResult(): void {
    this.ftpResult = undefined;
    this.emit();
  }

  /** "Set as my threshold power" (FR-13.12); not offered for a measured one (FR-28) */
  acceptFtpResult(): void {
    const r = this.ftpResult;
    if (r?.kind === 'cp') {
      const est = estimateCp(this.profile.profile.efforts);
      if (est.ok) this.profile.enter(est.cp, 'tested', est.wprime);
    } else if (r?.estimate !== undefined) {
      this.profile.enter(r.estimate, 'tested');
    }
    this.ftpResult = undefined;
    this.emit();
  }

  acceptThresholdOffer(): void {
    if (this.thresholdOffer !== undefined) this.profile.enter(this.thresholdOffer, 'estimated');
    this.thresholdOffer = undefined;
    this.emit();
  }

  dismissThresholdOffer(): void {
    this.thresholdOffer = undefined;
    this.emit();
  }

  dismissWorkoutComplete(): void {
    this.workoutComplete = false;
    this.emit();
  }

  /** Follow the ride timer: on a step change, send the new control command (FR-10.4). */
  private syncWorkout(): void {
    const w = this.workout;
    const rw = this.recorder.ride?.workout;
    if (!w || !rw || !this.workoutRunning) return;
    const prev = this.position;
    this.updateSoft();
    const pos = positionAt(w.steps, this.recorder.timerSeconds, rw.skips);
    this.position = pos;
    const from = prev && !prev.complete ? prev.index : pos.index;
    if (prev && prev.index === pos.index) {
      // A ramp or the soft start moves the target: send again when the whole watts changed (FR-13.5)
      if (this.ergActive && this.ergTarget !== this.lastErgTarget) this.requestSend();
      return;
    }

    // Steps that ended since the last look: FTP result card (FR-10.13)
    for (let i = from; i < Math.min(pos.index, w.steps.length); i++) {
      const step = w.steps[i] as Step;
      if (step.ftpEstimate || step.cpEffort) {
        this.ftpResult = this.measureStep(step, pos.starts[i]!, pos.starts[i + 1]!);
        this.logTest(describeEffort(this.ftpResult));
        const ride = this.recorder.ride;
        if (ride) {
          const { cp, ...stored } = this.ftpResult;
          (ride.ftpResults ??= []).push({
            ...stored,
            ...(cp?.effort ? { cpWatts: cp.effort.watts } : {}),
          });
        }
      }
    }
    if (pos.complete) {
      this.workoutComplete = true;
    } else {
      const step = w.steps[pos.index] as Step;
      if (step.control === 'sim' || !this.ergAvailable) {
        if (step.gradient !== undefined) {
          const g = Math.min(GRADIENT_MAX, Math.max(GRADIENT_MIN, step.gradient / 100));
          this.state.gradient = Math.round(g / GRADIENT_STEP) * GRADIENT_STEP;
        }
      }
    }
    // Entering a step sends its command; through the queue, so at most 4 per second
    this.requestSend();
  }

  private measureStep(step: Step, from: number, to: number): FtpResult {
    const readings = (this.recorder.ride?.samples.slice(from, to) ?? []).map((s) => s.power);
    const power = new Stat();
    readings.forEach((p) => power.add(p));
    const seconds = to - from;
    const full = seconds >= step.seconds;
    const base = {
      name: step.name,
      seconds,
      plannedSeconds: step.seconds,
      avg: power.avg,
      max: power.max,
    };
    if (step.cpEffort) {
      const problem = checkEffort(readings, step.seconds, seconds);
      const today = isoDate(Date.now());
      const sameDay = this.profile.profile.efforts.some((e) => isoDate(e.at) === today);
      const avg = averagePower(readings);
      let effort: CpEffort | undefined;
      if (!problem && avg !== undefined) {
        effort = this.profile.addEffort({
          seconds: step.seconds,
          watts: Math.round(avg),
          at: new Date().toISOString(),
          source: 'ride',
        });
      }
      return { kind: 'cp', ...base, cp: { effort, problem, sameDay } };
    }
    if (step.kind === 'ramp') {
      const r = rampEstimate(readings, seconds);
      return { kind: 'ramp', ...base, best60: r.best60, estimate: r.estimate };
    }
    return {
      kind: 'ftp',
      ...base,
      estimate: full && power.avg !== undefined ? Math.round(power.avg * 0.95) : undefined,
    };
  }

  /** Average and maximum power of the current step so far, for max-effort steps (FR-10.9) */
  stepStats(): { avg?: number; max?: number } {
    const pos = this.position;
    const from = pos?.starts[pos.index];
    if (!this.currentStep || from === undefined) return {};
    const power = new Stat();
    for (const s of this.recorder.ride?.samples.slice(from) ?? []) power.add(s.power);
    return { avg: power.avg, max: power.max };
  }

  private clearWorkout(): void {
    this.workout = undefined;
    this.position = undefined;
    this.workoutComplete = false;
    this.notice = undefined;
    this.ergRejected = false;
  }

  // ---- history graphs (FR-9) ----

  /**
   * Once per second. Records a point from the same snapshot the tiles use while a device is
   * connected, independent of recording. A pause records nothing, so it shows as a gap.
   */
  private sampleHistory(now = Date.now()): void {
    const connected = this.status.trainer === 'connected' || this.status.strap === 'connected';
    const live =
      connected && this.recorder.status !== 'paused' ? this.state.snapshot(now) : undefined;
    this.graphHistory.tick(now, live);
  }

  /** Once per second: does the last minute of climbing fit the mass in the settings? */
  private checkMass(): void {
    const r = this.recorder;
    const live = this.state.snapshot();
    const speed = this.state.gearSpeed();
    // In ERG the power is the trainer's choice and says nothing about the road
    if (
      r.status !== 'running' ||
      r.autoPaused ||
      this.ergActive ||
      this.calibration?.running ||
      live.power === undefined ||
      // the gear speed, never the modelled one: see MassSample
      speed === undefined
    ) {
      this.massCheck.reset();
      return;
    }
    this.massCheck.add({
      power: live.power,
      speed,
      gradient: live.gradient,
      headwind: this.headwind,
    });
    const estimate = this.massCheck.estimate(this.settings);
    const set = this.settings.riderMass + this.settings.bikeMass;
    const now = Date.now();
    if (estimate === undefined || !massWayOff(estimate, set)) return;
    if (now - this.massWarnedAt < MASS_WARN_EVERY_MS) return;
    this.massWarnedAt = now;
    const kg = Math.max(0, Math.round(estimate));
    const text = `Resistance looks wrong: your last ${WINDOW_S} s fit a rider and bike of ${kg} kg, but your settings say ${set} kg.${this.routeRunning ? ' Your route time is not affected.' : ''}`;
    this.massWarning = { id: now, text };
    this.record(text);
    this.emit();
  }

  // ---- recording (FR-6) ----

  toggleRecording(): void {
    if (this.trainerTest?.running) return;
    const r = this.recorder;
    if (r.status === 'running') r.pause();
    else if (r.status === 'paused') r.resume();
    else if (!this.warmingUp) {
      const gear = this.state.gear;
      this.state.reset();
      this.softCeiling = SOFT_START_W;
      this.slowSeconds = Infinity;
      this.softAt = Date.now();
      this.nudge = { index: -1, watts: 0 };
      this.recovered = undefined;
      this.ergRejected = false;
      this.notice = undefined;
      this.ftpResult = undefined;
      this.workoutComplete = false;
      this.thresholdOffer = undefined;
      this.postRide = undefined;
      this.rise = undefined;
      const now = Date.now();
      const race = this.race;
      // the gear found in the warm-up stays for the race
      if (race) {
        this.state.gear = gear;
        this.difficulty = 100;
      }
      this.dropRace();
      const w = this.workout;
      if (w?.id) this.opts.library?.markRidden(w.id);
      if (this.route && this.routeId) this.opts.routes?.markRidden(this.routeId);
      const rideWorkout: RideWorkout | undefined = w && {
        resolved: w.resolved,
        values: w.values,
        skips: [],
        ...(w.origin ? { origin: w.origin } : {}),
      };
      this.position = undefined;
      this.routeComplete = false;
      this.routeMessage = false;
      const rideRoute: RideRoute | undefined = this.route && {
        file: toRouteFile(this.route),
        difficulty: this.difficulty,
        ...(this.difficulty < 100 ? { eased: true } : {}),
        race: newRace(courseOf(this.route), now),
      };
      const extra: Pick<Ride, 'ability' | 'calibration' | 'scored'> = {
        ability: this.rideAbility(now),
        ...(race?.kind === 'scored' && { scored: { course: race.course } }),
        ...(race &&
          race.kind !== 'scored' && {
            calibration: {
              kind: race.kind,
              course: race.course,
              ...(race.targetW !== undefined ? { targetW: race.targetW } : {}),
            },
          }),
      };
      this.ghost = undefined;
      this.par = undefined;
      this.best = undefined;
      this.raceSeconds = 0;
      if (rideRoute) this.state.startModel(() => this.headwind);
      r.start(now, rideWorkout, rideRoute, extra);
      if (r.ride) void this.loadGhosts(r.ride);
      keepScreenOn(true);
      this.requestSend();
    }
    this.emit();
  }

  /** Caller has already asked for confirmation. */
  async stop(): Promise<Ride | undefined> {
    await this.raceSaving; // the rank goes into the ride that is saved now
    // a race that did not get to the end says so; the result is saved with the ride
    const on = this.recorder.status === 'running' || this.recorder.status === 'paused';
    if (on && this.recorder.ride?.calibration) this.judgeRace(this.recorder.ride);
    if (on && this.recorder.ride?.scored) {
      this.judgeScore(this.recorder.ride);
      await this.raceSaving;
    }
    const ride = await this.recorder.stop();
    this.state.endModel();
    keepScreenOn(false);
    if (this.workout) {
      this.clearWorkout();
      this.requestSend(); // leave target-power mode
    }
    this.route = undefined;
    this.routeComplete = false;
    this.routeMessage = false;
    if (isRace(ride)) this.difficulty = loadDifficulty();
    if (ride) {
      this.raiseAbility(ride);
      this.postRide = ride;
      void Promise.resolve(this.opts.onRideSaved?.(ride)).catch(() => undefined);
    }
    this.emit();
    return ride;
  }

  /**
   * After every ride: its efforts raise the ability (FR-28.3). With none set yet, the best 20 min
   * suggest one (FR-13.11).
   */
  private raiseAbility(ride: Ride): void {
    const power = ride.samples.map((s) => s.power);
    const was = this.profile.threshold;
    // a race in one piece is an effort of its own length (FR-29.4)
    const effort = ride.scored?.result?.effort;
    this.profile.recordRide(
      power,
      ride.startedAt,
      effort ? [{ ...effort, raises: effort.seconds < 300 ? 'wprime' : 'cp' }] : [],
    );
    const now = this.profile.threshold;
    if (was !== undefined && now !== undefined && now > was) {
      this.rise = { rideId: ride.id, was, now };
    }
    if (now === undefined && !ride.ftpResults?.some((f) => f.kind !== 'cp')) {
      this.thresholdOffer = thresholdOfferFromRide(power);
    }
  }

  closePostRide(): void {
    this.postRide = undefined;
    this.emit();
  }

  /** Build the .fit file for a ride and download it (FR-7). */
  exportRide(ride: Ride): void {
    try {
      this.opts.download?.(ride, this.settings);
    } catch (e) {
      this.setError('other', `Export failed: ${message(e)}`);
      this.emit();
    }
  }

  /** Everything of the rider in this browser, as it is once any race being saved is in */
  async makeBackup(): Promise<Backup> {
    await this.raceSaving;
    return makeBackup({ store: this.opts.store, races: this.races, boards: this.boards });
  }

  /** The app has to be reloaded afterwards */
  async restoreBackup(backup: Backup): Promise<void> {
    await this.raceSaving;
    await restoreBackup(backup, { store: this.opts.store, races: this.races, boards: this.boards });
    this.racesRev++;
    this.boardRev++;
  }

  history(): Promise<Ride[]> {
    return this.opts.store.listHistory();
  }

  /**
   * From the history only: the coach folder, race times, and the profile stay (FR-27.5). The
   * recording of a calibration race goes with its ride, as nothing else shows it.
   */
  async deleteRide(id: string): Promise<void> {
    await this.opts.store.deleteFromHistory(id);
    await this.boards.deleteCalibration(id).catch((e: unknown) => this.log(message(e)));
  }

  /** Adds the recordings of races from before they were kept, while their rides are still there */
  private async keepRecordings(): Promise<void> {
    try {
      const rides = await this.opts.store.listHistory();
      for (const entry of await this.boards.all()) {
        if (entry.recording) continue;
        const ride = rides.find((r) => r.id === entry.id);
        const recording = ride && recordingOf(ride);
        if (recording) await this.boards.add({ ...entry, recording });
      }
      const kept = new Set((await this.boards.calibrations()).map((r) => r.id));
      for (const ride of rides) {
        const record = !kept.has(ride.id) && calibrationRecordOf(ride);
        if (record) await this.boards.keepCalibration(record);
      }
    } catch (e) {
      this.log(`earlier race recordings could not be kept: ${message(e)}`);
    }
  }

  resumeRecovered(): void {
    if (!this.recovered) return;
    const rw = this.recovered.workout;
    if (rw) {
      // Rebuilt from the saved resolved workout; the parameters are not asked again (FR-10.12)
      this.workout = {
        resolved: rw.resolved,
        values: rw.values,
        steps: expandWorkout(rw.resolved),
        ...(rw.origin ? { origin: rw.origin } : {}),
      };
      this.position = undefined;
    }
    const rr = this.recovered.route;
    if (rr) {
      // The route and difficulty come from the saved ride; the position follows from the distance (FR-11.11)
      const parsed = routeFromFile(rr.file);
      if (parsed.ok) {
        this.route = parsed.value.route;
        this.routeId = undefined;
        this.difficulty = clampDifficulty(rr.difficulty);
        if (!isRace(this.recovered)) saveDifficulty(this.difficulty);
        const last = (this.recovered.samples.at(-1)?.distance ?? 0) + (rr.skipped ?? 0);
        this.routeComplete = last >= this.route.length;
        this.routeMessage = false;
        this.state.startModel(() => this.headwind);
        this.ghost = undefined;
        this.par = undefined;
        this.best = undefined;
        const race = rr.race;
        this.raceSeconds = race ? sinceStart(race, Date.now()) : 0;
      } else {
        this.setError('other', `Route of the ride could not be restored: ${parsed.error}`);
      }
    }
    this.recorder.resumeRecovered(this.recovered);
    void this.loadGhosts(this.recovered);
    this.graphHistory.seed(this.recovered.samples, Date.now());
    this.recovered = undefined;
    keepScreenOn(true);
    this.requestSend();
    this.emit();
  }

  async discardRecovered(): Promise<void> {
    this.recovered = undefined;
    await this.opts.store.clearInProgress();
    this.emit();
  }

  // ---- devices (FR-1) ----

  async connect(device: Device): Promise<void> {
    this.touched[device]++;
    await this.open(device);
  }

  /** Connects the devices of last time, without a chooser. Anything that fails stays quiet. */
  async restoreDevices(): Promise<void> {
    await Promise.all(
      (['trainer', 'strap'] as const).map((d) =>
        this.restore(d).catch((e) => this.log(`${d} restore failed: ${message(e)}`)),
      ),
    );
  }

  private async restore(device: DeviceKind): Promise<void> {
    const id = this.opts.remembered?.get(device);
    if (!id) return;
    const create = {
      trainer: this.opts.createTrainer,
      strap: this.opts.createStrap,
    }[device];
    const before = this.touched[device];
    const link = await create();
    if (!(await link.restore?.(id)) || this.touched[device] !== before) return;
    await this.open(device, link);
  }

  private async open(device: Device, restored?: TrainerLink | StrapLink): Promise<void> {
    this.errors[device] = undefined;
    if (device === 'trainer') this.errors.command = undefined;
    this.userDisconnected[device] = false;
    this.setStatus(device, 'connecting');
    this.attempting[device] = true;
    try {
      if (device === 'trainer') {
        this.trainer = (restored as TrainerLink) ?? (await this.opts.createTrainer());
        this.watch(device, this.trainer);
        this.unsubs.trainer?.push(this.trainer.onData((d) => this.state.updateBike(d)));
        const off = this.trainer.onLog?.((line) => this.log(line));
        if (off) this.unsubs.trainer?.push(off);
        await this.trainer.connect();
      } else if (device === 'shifter') {
        if (!this.opts.createShifter) throw new Error('No shifter support');
        this.shifter = await this.opts.createShifter();
        this.watch(device, this.shifter);
        this.unsubs.shifter?.push(this.shifter.onShift((d) => this.shift(d)));
        await this.shifter.connect();
      } else {
        this.strap = (restored as StrapLink) ?? (await this.opts.createStrap());
        this.watch(device, this.strap);
        const off = this.strap.onLog?.((line) => this.log(`strap: ${line}`));
        if (off) this.unsubs.strap?.push(off);
        this.unsubs.strap?.push(this.strap.onData((b) => this.state.updateHeartRate(b)));
        await this.strap.connect();
      }
      if (device !== 'shifter') {
        const id = (device === 'trainer' ? this.trainer : this.strap)?.deviceId;
        if (id) this.opts.remembered?.set(device, id);
      }
    } catch (e) {
      this.userDisconnected[device] = true;
      clearTimeout(this.retry[device]);
      this.setStatus(device, 'disconnected');
      if (restored) {
        // the rider did not ask, so a device that is switched off is no error
        this.log(`${device} restore failed: ${message(e)}`);
      } else if (isChooserCancelled(e)) {
        // Closing the device chooser is not an error; keep it out of the UI.
        console.info(`${device}: device chooser cancelled`);
      } else {
        this.setError(device, explainConnectError(e, device, this.link(device)?.deviceName));
        this.log(`${device} connect failed: ${message(e)}`);
      }
      this.emit();
    } finally {
      this.attempting[device] = false;
    }
  }

  disconnect(device: Device): void {
    this.touched[device]++;
    // a device the rider disconnects is not connected again at the next start
    if (device !== 'shifter') this.opts.remembered?.set(device, undefined);
    this.userDisconnected[device] = true;
    this.errors[device] = undefined;
    clearTimeout(this.retry[device]);
    this.link(device)?.disconnect();
    this.setStatus(device, 'disconnected');
  }

  private link(device: Device): Link | undefined {
    return device === 'trainer' ? this.trainer : device === 'strap' ? this.strap : this.shifter;
  }

  private watch(device: Device, link: TrainerLink | StrapLink | ShifterLink): void {
    this.unsubs[device]?.forEach((u) => u());
    this.unsubs[device] = [
      link.onStatus((s) => {
        if (s === 'connected') {
          if (device === 'trainer') this.applyTrainer();
          this.setStatus(device, 'connected');
          // FR-1.5: take control again and resend the current settings
          if (device === 'trainer') this.requestSend(true);
          return;
        }
        // the test cannot go on without the trainer
        if (device === 'trainer' && this.trainerTest?.running) this.trainerTest.cancel();
        if (s === 'disconnected' && !this.userDisconnected[device] && !this.attempting[device]) {
          // the shifter waits for the rider's click: a port reopened by itself could stay silent
          if (device === 'shifter') this.setStatus(device, 'disconnected');
          else this.scheduleReconnect(device, 0);
        }
      }),
    ];
  }

  private scheduleReconnect(device: Device, attempt: number): void {
    this.setStatus(device, 'reconnecting');
    const delay = attempt < BACKOFF_S.length ? (BACKOFF_S[attempt] as number) : BACKOFF_LONG_S;
    this.reconnect(`${device}: retry ${attempt + 1} in ${delay} s`);
    this.retry[device] = setTimeout(async () => {
      if (this.userDisconnected[device]) return;
      this.attempting[device] = true;
      try {
        await this.link(device)?.connect();
        this.reconnect(`${device}: reconnected`);
        this.errors[device] = undefined;
      } catch (e) {
        this.reconnect(`${device}: failed (${message(e)})`);
        if (attempt >= 1) {
          // From the second failure on, tell the rider instead of only showing "reconnecting"
          const link = this.link(device);
          this.errors[device] =
            `Still trying to reconnect (attempt ${attempt + 1}). ${explainConnectError(e, device, link?.deviceName)}`;
        }
        this.scheduleReconnect(device, attempt + 1);
      } finally {
        this.attempting[device] = false;
      }
    }, delay * 1000);
    this.emit();
  }

  private setStatus(device: Device, s: ConnectionStatus): void {
    if (this.status[device] !== s) this.record(`${device} ${s}`);
    this.status[device] = s;
    this.emit();
  }

  // ---- trainer commands (FR-2.3 to FR-2.5) ----

  /** Mark settings as changed; sends now if allowed, otherwise merges into one later send. */
  private requestSend(force = false): void {
    this.dirty = true;
    if (force) this.lastSentAt = 0;
    void this.pump();
  }

  private async pump(): Promise<void> {
    const t = this.trainer;
    if (this.inFlight || !this.dirty || !t || this.status.trainer !== 'connected') return;
    // the test ride sets the gradient itself
    if (this.trainerTest?.running) return;
    const wait = this.lastSentAt + MIN_SEND_INTERVAL_MS - Date.now();
    if (wait > 0) {
      this.sendTimer ??= setTimeout(() => {
        this.sendTimer = undefined;
        void this.pump();
      }, wait);
      return;
    }
    this.dirty = false;
    this.inFlight = true;
    this.lastSentAt = Date.now();
    const target = this.ergActive ? this.ergTarget : undefined;
    if (target !== undefined && t.setTargetPower) {
      this.lastErgTarget = target;
      await this.sendTarget(t, target);
      return;
    }
    const { params, limited, wantedPct } = simulationParams({
      settings: this.settings,
      gear: this.state.gear,
      baseGradient: this.state.gradient,
      realSpeedMps: this.state.realSpeed(),
      headwindMps: this.headwind,
      range: this.range,
    });
    const enc = encodeSimulation(params);
    // at the edge of the range it may come and go with every command: record once a minute
    if (limited !== this.limitRecorded && Date.now() - this.limitRecordedAt >= 60_000) {
      this.limitRecorded = limited;
      this.limitRecordedAt = Date.now();
      const range = this.range;
      this.record(
        limited
          ? `resistance limited: wanted ${wantedPct.toFixed(1)} %, sent ${params.gradientPct.toFixed(1)} % (trainer range ${range.minPct} to ${range.maxPct} %)`
          : 'resistance no longer limited',
      );
    }
    this.limited = limited;
    this.lastSim = enc;
    // the command changes every second with the speed: the session log gets it on a change of
    // gear, gradient, or settings only
    const cause = JSON.stringify([this.state.gear, this.state.gradient, this.settings]);
    this.log(`gear ${this.state.gear} → ${JSON.stringify(enc)}`, cause !== this.lastSendCause);
    this.lastSendCause = cause;
    try {
      await t.setSimulation(enc);
    } catch (e) {
      this.log(`FAILED: ${message(e)}`);
      this.setError('command', `Trainer command failed: ${message(e)}`);
    } finally {
      this.inFlight = false;
      this.emit();
      void this.pump();
    }
  }

  /** ERG: Set Target Power, limited to the trainer's range (FR-10.6, FR-10.8). */
  private async sendTarget(t: TrainerLink, watts: number): Promise<void> {
    const range = t.powerRange;
    const w =
      range && range.max > range.min ? Math.min(range.max, Math.max(range.min, watts)) : watts;
    this.log(`target ${w} W`);
    try {
      await t.setTargetPower?.(w);
    } catch (e) {
      if (e instanceof ControlError) {
        // The trainer refuses: ride the ERG steps as gear-and-gradient steps from here on
        this.log(`target power rejected: ${message(e)}`);
        this.ergRejected = true;
        this.notice =
          this.settings.gearing === 'physical'
            ? 'The trainer did not accept a target power. ERG steps now run as gradient steps: shift on your bike to reach the target shown.'
            : 'The trainer did not accept a target power. ERG steps now run as gear-and-gradient steps: shift to reach the target shown.';
        this.dirty = true;
      } else {
        this.log(`FAILED: ${message(e)}`);
        this.setError('command', `Trainer command failed: ${message(e)}`);
      }
    } finally {
      this.inFlight = false;
      this.emit();
      void this.pump();
    }
  }

  private log(line: string, keep = true): void {
    this.commandLog.push(`${time()} ${line}`);
    if (this.commandLog.length > 50) this.commandLog.shift();
    if (keep) this.record(line, false);
  }

  private reconnect(line: string): void {
    this.reconnectLog.push(`${time()} ${line}`);
    this.record(line);
  }

  /** Something notable that is not an error, for the session log in the coach folder */
  logEvent(line: string): void {
    this.record(line);
  }

  private setError(slot: ErrorSlot, text: string): void {
    this.errors[slot] = text;
    this.record(`ERROR [${slot}] ${text}`);
  }

  /** Add to the session log; connection events and errors also queue a write to the coach folder */
  private record(line: string, notable = true): void {
    this.sessionLog.push(`${new Date().toISOString()} ${line}`);
    if (this.sessionLog.length > 1000) this.sessionLog.shift();
    if (!notable || !this.opts.onDiagnostics) return;
    clearTimeout(this.diagTimer);
    this.diagTimer = setTimeout(() => this.flushDiagnostics(), 1000);
  }

  /** Write the session log now, e.g. when a ride ends */
  flushDiagnostics(): void {
    clearTimeout(this.diagTimer);
    const snapshot: DiagnosticsSnapshot = {
      startedAt: this.sessionStart,
      userAgent: typeof navigator === 'undefined' ? 'unknown' : navigator.userAgent,
      status: this.status,
      deviceNames: { trainer: this.trainer?.deviceName, strap: this.strap?.deviceName },
      errors: this.errors,
      lines: this.sessionLog,
    };
    void Promise.resolve(
      this.opts.onDiagnostics?.(buildDiagnostics(snapshot), this.sessionStart),
    ).catch(() => undefined);
  }

  private emit(): void {
    this.listeners.forEach((cb) => cb());
  }
}

/** A wrong resistance stays wrong: remind, do not nag */
const MASS_WARN_EVERY_MS = 5 * 60_000;

const time = () => new Date().toLocaleTimeString();

function describeTest(test: TrainerTest): string {
  const name = test.kind === 'mass' ? 'Trainer mass test' : 'Highest gradient test';
  const head = `${name} (${test.name}):`;
  if (test.phase === 'cancelled') return `${head} stopped, no result`;
  const mass = test.mass;
  if (mass) {
    return mass.ok
      ? `${head} ${mass.mass} kg, R² ${mass.r2.toFixed(3)}`
      : `${head} refused. ${mass.reason}`;
  }
  const max = test.maxGradient;
  return max ? `${head} ${max.atLeast ? 'at least ' : ''}${max.pct} %` : `${head} no result`;
}

function describeEffort(r: FtpResult): string {
  const name = { ftp: '20 min effort', ramp: 'Ramp test', cp: 'Series effort' }[r.kind];
  const watts = (v: number | undefined) => (v === undefined ? '–' : `${Math.round(v)} W`);
  return (
    `${name} “${r.name}”: ${r.seconds} of ${r.plannedSeconds} s, average ${watts(r.avg)}, maximum ${watts(r.max)}` +
    (r.best60 === undefined ? '' : `, best minute ${watts(r.best60)}`) +
    (r.estimate === undefined ? '' : `, estimated threshold power ${watts(r.estimate)}`) +
    (r.cp?.problem ? `. Not stored: ${r.cp.problem}` : '')
  );
}
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Stands in for localStorage when the caller brings no profile (tests) */
function memoryStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
}
