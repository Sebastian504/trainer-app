import { MAX_ELAPSED_S } from './physics';
import type { RideState } from './state';
import type { RideStore } from './storage';
import type { Ride, RideRoute, RideWorkout, Sample, Settings } from './types';
import type { RideZones } from './zones';

export const SAVE_EVERY_S = 10;
export const AUTO_PAUSE_S = 5;

export type RecorderStatus = 'idle' | 'running' | 'paused' | 'stopped';

/**
 * 1 Hz wall-clock sampling with pause, auto-pause, periodic saving and recovery.
 * Uses Date.now() and setInterval, so tests can drive it with fake timers.
 */
export class Recorder {
  ride: Ride | undefined;
  status: RecorderStatus = 'idle';
  /** True when the current pause was triggered by auto-pause */
  autoPaused = false;
  onChange?: () => void;
  /** Target power in effect right now, for the sample about to be recorded (FR-10.10) */
  getTarget?: () => number | undefined;
  /** The zones in force, stored with a ride at Start (FR-22.9) */
  getZones?: () => RideZones;
  /**
   * Once a second while a ride is on, before it is saved: `step` is what was just ridden, and is
   * absent while paused (FR-25.2)
   */
  onSecond?: (now: number, step?: { from: number; seconds: number }) => void;
  /** Altitude and position at a virtual distance, while a route is ridden (FR-11.9) */
  getPosition?: (distance: number) => { altitude: number; lat: number; lon: number } | undefined;

  private timer: ReturnType<typeof setInterval> | undefined;
  private lastTickAt = 0;
  private ticksSinceSave = 0;
  private zeroSince: number | undefined;
  private saving: Promise<void> = Promise.resolve();
  /** Ride time added by `inject`: later samples and events follow the injected ones (mock mode) */
  private skewMs = 0;

  constructor(
    private state: RideState,
    private store: RideStore,
    private getSettings: () => Settings,
  ) {}

  /** Seconds of timer time (one per recorded sample) */
  get timerSeconds(): number {
    return this.ride?.samples.length ?? 0;
  }

  start(
    now = Date.now(),
    workout?: RideWorkout,
    route?: RideRoute,
    extra?: Pick<Ride, 'ability' | 'calibration' | 'scored'>,
  ): void {
    if (this.status === 'running' || this.status === 'paused') return;
    this.skewMs = 0;
    this.ride = {
      id: new Date(now).toISOString(),
      startedAt: now,
      samples: [],
      events: [{ t: now, type: 'start' }],
      status: 'running',
      ...(workout ? { workout } : {}),
      ...(route ? { route } : {}),
      ...(extra?.ability ? { ability: extra.ability } : {}),
      ...(extra?.calibration ? { calibration: extra.calibration } : {}),
      ...(extra?.scored ? { scored: extra.scored } : {}),
      ...(this.getZones ? { zones: this.getZones() } : {}),
      ...(this.getSettings().gearing === 'physical' ? { gearing: 'physical' as const } : {}),
    };
    this.begin(now);
  }

  /** Continue an interrupted ride after a reload. The time away counts as a pause. */
  resumeRecovered(ride: Ride, now = Date.now()): void {
    const last = ride.samples.at(-1);
    this.ride = ride;
    this.state.distance = last?.distance ?? 0;
    this.state.gear = last?.gear ?? this.state.gear;
    this.state.gradient = last?.gradient ?? this.state.gradient;
    for (const s of ride.samples) {
      this.state.addToStats({
        power: s.power,
        cadence: s.cadence,
        heartRate: s.heartRate,
        distance: s.distance,
        gear: s.gear,
        ratio: 0,
        gradient: s.gradient,
      });
    }
    // A ride interrupted while running has no closing stop event yet
    if (ride.events.at(-1)?.type === 'start') {
      ride.events.push({ t: last?.t ?? ride.startedAt, type: 'stop' });
    }
    ride.events.push({ t: now, type: 'start' });
    this.begin(now);
  }

  pause(now = Date.now(), auto = false): void {
    if (this.status !== 'running' || !this.ride) return;
    this.status = this.ride.status = 'paused';
    this.autoPaused = auto;
    this.state.halt();
    this.ride.events.push({ t: now + this.skewMs, type: 'stop' });
    this.persist();
    this.onChange?.();
  }

  resume(now = Date.now()): void {
    if (this.status !== 'paused' || !this.ride) return;
    this.status = this.ride.status = 'running';
    this.autoPaused = false;
    this.zeroSince = undefined;
    this.lastTickAt = now;
    this.state.halt();
    this.ride.events.push({ t: now + this.skewMs, type: 'start' });
    this.persist();
    this.onChange?.();
  }

  /** Finish the ride, add it to history, clear the in-progress copy. */
  async stop(now = Date.now()): Promise<Ride | undefined> {
    const ride = this.ride;
    if (!ride || (this.status !== 'running' && this.status !== 'paused')) return undefined;
    if (this.status === 'running') ride.events.push({ t: now + this.skewMs, type: 'stop' });
    clearInterval(this.timer);
    this.timer = undefined;
    this.status = ride.status = 'stopped';
    ride.endedAt = now + this.skewMs;
    await this.saving;
    await this.store.addToHistory(ride);
    await this.store.clearInProgress();
    this.onChange?.();
    return ride;
  }

  /** Resolves when pending saves have finished (for tests). */
  flush(): Promise<void> {
    return this.saving;
  }

  private begin(now: number): void {
    this.status = 'running';
    this.autoPaused = false;
    this.lastTickAt = now;
    this.ticksSinceSave = 0;
    this.zeroSince = undefined;
    this.timer = setInterval(() => this.tick(), 1000);
    this.persist();
    this.onChange?.();
  }

  private tick(now = Date.now()): void {
    const ride = this.ride;
    if (!ride) return;
    const live = this.state.snapshot(now);

    if (this.getSettings().autoPause) {
      const idle = live.power === 0 && live.cadence === 0;
      if (this.status === 'running') {
        this.zeroSince = idle ? (this.zeroSince ?? now) : undefined;
        if (this.zeroSince !== undefined && now - this.zeroSince >= AUTO_PAUSE_S * 1000) {
          this.pause(now, true);
        }
      } else if (this.status === 'paused' && this.autoPaused) {
        if ((live.power ?? 0) > 0 || (live.cadence ?? 0) > 0) this.resume(now);
      }
    }
    if (this.status !== 'running') {
      this.onSecond?.(now + this.skewMs);
      return;
    }

    const dt = (now - this.lastTickAt) / 1000;
    this.lastTickAt = now;
    const from = this.state.distance;
    this.state.advance(dt, now);
    // a longer gap than the model rides is not ridden
    this.onSecond?.(now + this.skewMs, { from, seconds: Math.min(dt, MAX_ELAPSED_S) });
    const after = this.state.snapshot(now);
    const sample: Sample = {
      t: Math.round((now + this.skewMs) / 1000) * 1000,
      power: after.power,
      cadence: after.cadence,
      heartRate: after.heartRate,
      speed: after.speed,
      distance: after.distance,
      gear: after.gear,
      gradient: after.gradient,
    };
    const target = this.getTarget?.();
    if (target !== undefined) sample.target = target;
    const pos = ride.route ? this.getPosition?.(after.distance) : undefined;
    if (pos) Object.assign(sample, pos);
    ride.samples.push(sample);
    this.state.addToStats(after);

    if (++this.ticksSinceSave >= SAVE_EVERY_S) this.persist();
    this.onChange?.();
  }

  /**
   * Append samples for time that did not pass (mock mode: Skip fills the step it skips). The
   * state follows the last sample, and the clock of the ride moves ahead by their length.
   */
  inject(samples: Sample[]): void {
    const last = samples.at(-1);
    if (!this.ride || !last) return;
    for (const s of samples) {
      this.ride.samples.push(s);
      this.state.addToStats({
        power: s.power,
        cadence: s.cadence,
        heartRate: s.heartRate,
        distance: s.distance,
        gear: s.gear,
        ratio: 0,
        gradient: s.gradient,
      });
    }
    this.state.distance = last.distance;
    this.skewMs += samples.length * 1000;
    this.persist();
    this.onChange?.();
  }

  /** Save the in-progress ride now, e.g. after a skip. */
  save(): void {
    this.persist();
  }

  private persist(): void {
    this.ticksSinceSave = 0;
    if (!this.ride) return;
    const snapshot = structuredClone(this.ride);
    this.saving = this.saving.then(() => this.store.saveInProgress(snapshot)).catch(() => {});
  }
}
