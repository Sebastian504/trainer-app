/**
 * The values behind the ride fields (FR-21.2 to FR-21.6, FR-21.16, FR-21.17): sums kept as the
 * ride goes, rolling averages, and whether W′ lasts. Pure.
 */
import type { HistoryKey, HistoryPoint } from './history';
import { CadenceStat, Stat } from './state';
import type { Ride } from './types';
import { targetAt, type Step } from './workout';

/** Share of the energy burned that reaches the pedals */
export const EFFICIENCY = 0.24;
export const kcal = (kj: number) => kj / 4.184 / EFFICIENCY;

/** Critical power in W, W′ in J */
export interface CpModel {
  cp: number;
  wprime?: number;
}

/** One second of the W′ balance, J. A missing reading changes nothing. */
export function wbalStep(balance: number, power: number | undefined, cp: number, wprime: number) {
  if (power === undefined) return balance;
  if (power > cp) return balance - (power - cp);
  return balance + ((wprime - balance) * (cp - power)) / wprime;
}

/** The balance after a pause of `seconds`, which recovers as at 0 W */
export const rest = (balance: number, seconds: number, cp: number, wprime: number) =>
  wprime - (wprime - balance) * (1 - cp / wprime) ** Math.max(0, seconds);

/**
 * Sums over the recorded samples of a ride. `update` takes only the samples added since the last
 * call, so it is cheap to call on every redraw, and a resumed ride is computed from its samples.
 */
export class RideFigures {
  power = new Stat();
  cadence = new CadenceStat();
  heartRate = new Stat();
  /** J */
  work = 0;
  /** J above critical power */
  aboveCp = 0;
  /** J left of W′; undefined without CP and W′ */
  balance?: number;
  /** Metres */
  climbed = 0;
  /** Seconds in which the elevation rose */
  climbingSeconds = 0;

  private key = '';
  private n = 0;
  private model?: CpModel;
  private pauses = 0;
  private altitude?: number;
  /** Running totals by sample count, for averages and rises over a stretch */
  private powerSum: number[] = [0];
  private powerCount: number[] = [0];
  private riseSum: number[] = [0];
  /** Normalised power: the last 30 readings and the 4th powers of their averages */
  private window: number[] = [];
  private windowSum = 0;
  private quartic = 0;
  private quarticCount = 0;

  update(ride: Ride | undefined, model: CpModel | undefined): this {
    const key = ride ? `${ride.id}|${model?.cp}|${model?.wprime}` : '';
    if (key !== this.key || (ride && ride.samples.length < this.n)) this.clear(key, model);
    if (!ride) return this;
    const pauses = pausesOf(ride);
    for (; this.n < ride.samples.length; this.n++) {
      const s = ride.samples[this.n]!;
      for (; this.pauses < pauses.length && pauses[this.pauses]!.end <= s.t; this.pauses++) {
        this.recover(pauses[this.pauses]!.seconds);
      }
      this.power.add(s.power);
      this.cadence.add(s.cadence);
      this.heartRate.add(s.heartRate);
      const p = s.power;
      this.work += p ?? 0;
      if (p !== undefined && this.model) this.aboveCp += Math.max(0, p - this.model.cp);
      if (this.balance !== undefined) {
        this.balance = wbalStep(this.balance, p, this.model!.cp, this.model!.wprime!);
      }
      this.powerSum.push(this.powerSum[this.n]! + (p ?? 0));
      this.powerCount.push(this.powerCount[this.n]! + (p === undefined ? 0 : 1));

      let rise = 0;
      if (s.altitude !== undefined) {
        if (this.altitude !== undefined) {
          // what a skip jumped over does not count
          const skipped = (ride.route?.gaps ?? []).reduce(
            (a, g) => a + (g.at === this.n ? g.rise : 0),
            0,
          );
          rise = Math.max(0, s.altitude - this.altitude - skipped);
        }
        this.altitude = s.altitude;
      }
      this.climbed += rise;
      if (rise > 0) this.climbingSeconds++;
      this.riseSum.push(this.riseSum[this.n]! + rise);

      this.window.push(p ?? 0);
      this.windowSum += p ?? 0;
      if (this.window.length > 30) this.windowSum -= this.window.shift()!;
      if (this.window.length === 30) {
        this.quartic += (this.windowSum / 30) ** 4;
        this.quarticCount++;
      }
    }
    return this;
  }

  get normalized(): number | undefined {
    const v = this.quarticCount ? (this.quartic / this.quarticCount) ** 0.25 : 0;
    return v > 0 ? v : undefined;
  }

  /** Average power since sample `from` */
  powerSince(from: number): number | undefined {
    const n = this.powerCount[this.n]! - (this.powerCount[from] ?? 0);
    return n > 0 ? (this.powerSum[this.n]! - this.powerSum[from]!) / n : undefined;
  }

  /** Metres per hour over the last 60 recorded seconds; nothing in the first 15 */
  get vam60(): number | undefined {
    if (this.n < 15) return undefined;
    const from = Math.max(0, this.n - 60);
    return ((this.riseSum[this.n]! - this.riseSum[from]!) / (this.n - from)) * 3600;
  }

  /** Metres per hour over the time spent climbing */
  get vamRide(): number | undefined {
    return this.climbingSeconds ? (this.climbed / this.climbingSeconds) * 3600 : undefined;
  }

  /** The balance now, when a pause is running and still recovering it */
  balanceAfter(pausedSeconds: number): number | undefined {
    return this.balance === undefined
      ? undefined
      : rest(this.balance, pausedSeconds, this.model!.cp, this.model!.wprime!);
  }

  private recover(seconds: number): void {
    if (this.balance === undefined) return;
    this.balance = rest(this.balance, seconds, this.model!.cp, this.model!.wprime!);
  }

  private clear(key: string, model: CpModel | undefined): void {
    Object.assign(this, new RideFigures());
    this.key = key;
    this.model = model;
    this.balance = model?.wprime;
  }
}

/** The closed pauses of a ride: when each ended, and how long it was */
function pausesOf(ride: Ride): { end: number; seconds: number }[] {
  const out: { end: number; seconds: number }[] = [];
  let stopped: number | undefined;
  for (const e of ride.events) {
    if (e.type === 'stop') stopped = e.t;
    else if (stopped !== undefined) {
      out.push({ end: e.t, seconds: Math.round((e.t - stopped) / 1000) });
      stopped = undefined;
    }
  }
  return out;
}

/**
 * The average of the readings of the last `seconds` (FR-21.2), from the history buffer. Nothing
 * with fewer than half of the seconds present. Cadence leaves out its zeros (FR-21.3).
 */
export function rolling(
  points: readonly HistoryPoint[],
  now: number,
  key: HistoryKey,
  seconds: number,
): number | undefined {
  let present = 0;
  let n = 0;
  let sum = 0;
  for (let i = points.length - 1; i >= 0; i--) {
    const p = points[i]!;
    if (now - p.t >= seconds * 1000) break;
    const v = p[key];
    if (v === undefined) continue;
    present++;
    if (key === 'cadence' && v === 0) continue;
    sum += v;
    n++;
  }
  return present >= seconds / 2 && n ? sum / n : undefined;
}

// ---- will W′ last (FR-21.17) ----

export type Level = 'none' | 'tight' | 'empty';

export interface Outlook {
  level: Level;
  line?: string;
}

/** Below this share of W′ the finish is tight */
export const TIGHT = 0.2;
const NONE: Outlook = { level: 'none' };

const distance = (m: number) =>
  m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 10) * 10} m`;

/** A route: the recent power held for what is left at the recent speed */
export function routeOutlook(o: {
  balance: number;
  cp: number;
  wprime: number;
  power: number;
  /** m/s */
  speed: number;
  metresLeft: number;
}): Outlook {
  if (o.power <= o.cp || o.speed <= 0 || o.metresLeft <= 0) return NONE;
  const drain = o.power - o.cp;
  const end = o.balance - drain * (o.metresLeft / o.speed);
  if (end >= TIGHT * o.wprime) return NONE;
  if (end >= 0) return { level: 'tight', line: 'tight at the finish' };
  const early = o.metresLeft - (Math.max(0, o.balance) / drain) * o.speed;
  return { level: 'empty', line: `empty ${distance(early)} early` };
}

/** A workout: the planned power of all that is left, second by second */
export function workoutOutlook(o: {
  balance: number;
  cp: number;
  wprime: number;
  steps: readonly Step[];
  index: number;
  secondsIn: number;
  /** The rider's change to the target of the current step, W */
  nudge: number;
}): Outlook {
  const ahead = o.steps.slice(o.index);
  // a max or free step has no planned power
  if (ahead.some((s) => s.watts === undefined)) return NONE;
  let bal = o.balance;
  let low = bal;
  let lowStep = o.index;
  for (const [i, step] of ahead.entries()) {
    for (let t = i === 0 ? o.secondsIn : 0; t < step.seconds; t++) {
      bal = wbalStep(bal, targetAt(step, t)! + (i === 0 ? o.nudge : 0), o.cp, o.wprime);
      if (bal < 0) return { level: 'empty', line: `empty in step ${o.index + i + 1}` };
      if (bal < low) {
        low = bal;
        lowStep = o.index + i;
      }
    }
  }
  if (low >= TIGHT * o.wprime) return NONE;
  const where = lowStep === o.steps.length - 1 ? 'at the finish' : `in step ${lowStep + 1}`;
  return { level: 'tight', line: `tight ${where}` };
}

/** A free ride has no end: no color, only the time until W′ is empty */
export function freeOutlook(balance: number, cp: number, power: number): Outlook {
  if (power <= cp) return NONE;
  const s = Math.floor(Math.max(0, balance) / (power - cp));
  return {
    level: 'none',
    line: s ? `empty in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : 'empty',
  };
}

/** A new level must hold this long before the tile changes, so the color does not flicker */
export const HOLD_MS = 5000;

export class Steady {
  private shown: Outlook = NONE;
  private since?: number;

  next(o: Outlook, now: number): Outlook {
    if (o.level === this.shown.level) {
      this.since = undefined;
      this.shown = o;
    } else {
      this.since ??= now;
      if (now - this.since >= HOLD_MS) {
        this.since = undefined;
        this.shown = o;
      }
    }
    return this.shown;
  }

  reset(): void {
    this.shown = NONE;
    this.since = undefined;
  }
}
