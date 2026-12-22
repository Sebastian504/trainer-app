import { clampGear, gearFactor, gearTable, realRatio, virtualSpeed } from './gearing';
import type { Source } from './fields';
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

  /** Start of a new ride: gear 12, 0% gradient, zero distance, empty stats. */
  reset(): void {
    this.gear = 12;
    this.gradient = 0;
    this.distance = 0;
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
      speed: bike?.speedMps === undefined ? undefined : virtualSpeed(this.k, bike.speedMps),
      distance: this.distance,
      gear: this.gear,
      ratio: this.ratio,
      gradient: this.gradient,
    };
  }

  /** Advance virtual distance by dt seconds at the current virtual speed. */
  advance(dtSec: number, now = Date.now()): void {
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
