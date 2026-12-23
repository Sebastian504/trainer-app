import { clampGear, gearFactor, gearTable, realRatio, virtualSpeed } from './gearing';
import type { Source } from './fields';
import { bodyOf, ride } from './physics';
import type { BikeData, Settings } from './types';

/** A reading older than this is treated as "no data" (device silent or disconnected). */
export const STALE_MS = 3000;

export interface Live {
  power?: number;
  power3s?: number;
  cadence?: number;
  heartRate?: number;
  /** Virtual speed, m/s */
  speed?: number;
  /** Virtual distance, m */
  distance: number;
  gear: number;
  ratio: number;
  gradient: number;
}

/** Running average and maximum that skip missing values. */
export class Stat {
  private sum = 0;
  private n = 0;
  max?: number;
  add(v: number | undefined): void {
    if (v === undefined) return;
    this.sum += v;
    this.n++;
    this.max = this.max === undefined ? v : Math.max(this.max, v);
  }
  get avg(): number | undefined {
    return this.n ? this.sum / this.n : undefined;
  }
}

/** Cadence: every average leaves out the seconds spent not pedaling (FR-21.3). */
export class CadenceStat extends Stat {
  override add(v: number | undefined): void {
    if (v !== 0) super.add(v);
  }
}

interface Timed<T> {
  t: number;
  v: T;
}

/** Latest readings, gear, gradient, virtual speed and distance. */
export class RideState {
  gear = 12;
  /** Base gradient as a fraction */
  gradient = 0;
  distance = 0;
  power = new Stat();
  cadence: Stat = new CadenceStat();
  heartRate = new Stat();
  /** The readings received since the app was opened; kept over `reset` (FR-21.13) */
  readonly seen = new Set<Source>();

  /** Set while a route is ridden: the speed comes from the physics model (FR-24.5) */
  private model: { speed: number; headwind: () => number } | undefined;
  private bike: { t: number; data: BikeData } | undefined;
  private hr: Timed<number> | undefined;
  private powerWindow: Timed<number>[] = [];

  constructor(
    public settings: Settings,
    private fixedTable?: readonly number[],
  ) {}

  /** The gear table of the chosen preset, unless one was given */
  private get table(): readonly number[] {
    return this.fixedTable ?? gearTable(this.settings.gearPreset);
  }

  get ratio(): number {
    return this.table[clampGear(this.gear) - 1] as number;
  }

  /** Gear factor k = virtual ratio / real ratio; 1 with the bike's own gears */
  get k(): number {
    if (this.settings.gearing === 'physical') return 1;
    return gearFactor(this.ratio, realRatio(this.settings));
  }

  /** The speed and distance of the ride follow the model from here on, starting at rest */
  startModel(headwind: () => number): void {
    this.model = { speed: 0, headwind };
  }

  endModel(): void {
    this.model = undefined;
  }

  /** A pause or a reload: the rider stands still */
  halt(): void {
    if (this.model) this.model.speed = 0;
  }

  /** k times the wheel speed, m/s: what the gear says, without the physics model */
  gearSpeed(now = Date.now()): number | undefined {
    const v = this.realSpeed(now);
    return v === undefined ? undefined : virtualSpeed(this.k, v);
  }

  /** Start of a new ride: gear 12, 0% gradient, zero distance, empty stats. */
  reset(): void {
    this.gear = 12;
    this.gradient = 0;
    this.distance = 0;
    this.model = undefined;
    this.power = new Stat();
    this.cadence = new CadenceStat();
    this.heartRate = new Stat();
  }

  /** Merge fields present in this notification; others keep their last value. */
  updateBike(data: BikeData, now = Date.now()): void {
    if (data.powerW !== undefined) this.seen.add('power');
    if (data.cadenceRpm !== undefined) this.seen.add('cadence');
    if (data.speedMps !== undefined) this.seen.add('speed');
    this.bike = { t: now, data: { ...this.fresh(this.bike, now), ...data } };
    if (data.powerW !== undefined) {
      this.powerWindow.push({ t: now, v: data.powerW });
    }
  }

  updateHeartRate(bpm: number, now = Date.now()): void {
    this.seen.add('heartRate');
    this.hr = { t: now, v: bpm };
  }

  /** Real (trainer) speed, m/s */
  realSpeed(now = Date.now()): number | undefined {
    return this.fresh(this.bike, now)?.speedMps;
  }

  snapshot(now = Date.now()): Live {
    const bike = this.fresh(this.bike, now);
    this.powerWindow = this.powerWindow.filter((p) => now - p.t <= 3000);
    const w = this.powerWindow;
    return {
      power: bike?.powerW,
      power3s: w.length ? w.reduce((a, p) => a + p.v, 0) / w.length : undefined,
      cadence: bike?.cadenceRpm,
      heartRate: this.fresh(this.hr, now),
      // with no power reading a route stops
      speed: this.model ? (bike?.powerW === undefined ? 0 : this.model.speed) : this.gearSpeed(now),
      distance: this.distance,
      gear: this.gear,
      ratio: this.ratio,
      gradient: this.gradient,
    };
  }

  /** Advance the distance by dt seconds: with the model on a route, else at the gear speed. */
  advance(dtSec: number, now = Date.now()): void {
    const m = this.model;
    if (m) {
      const power = this.fresh(this.bike, now)?.powerW;
      if (power === undefined) {
        m.speed = 0;
        return;
      }
      const body = bodyOf(this.settings);
      const next = ride(body, m.speed, power, this.gradient, m.headwind(), dtSec);
      m.speed = next.speed;
      this.distance += next.distance;
      return;
    }
    const v = this.snapshot(now).speed;
    if (v !== undefined) this.distance += v * dtSec;
  }

  /** Fold one recorded sample's values into the ride averages and maxima. */
  addToStats(live: Live): void {
    // a resumed ride counts what it had recorded
    if (live.power !== undefined) this.seen.add('power');
    if (live.cadence !== undefined) this.seen.add('cadence');
    if (live.heartRate !== undefined) this.seen.add('heartRate');
    if (live.distance > 0) this.seen.add('speed');
    this.power.add(live.power);
    this.cadence.add(live.cadence);
    this.heartRate.add(live.heartRate);
  }

  private fresh<T>(r: Timed<T> | { t: number; data: T } | undefined, now: number): T | undefined {
    if (!r || now - r.t > STALE_MS) return undefined;
    return 'data' in r ? r.data : r.v;
  }
}
