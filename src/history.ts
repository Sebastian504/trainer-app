import type { Live } from './state';
import type { Sample } from './types';

/** The longest window the rider can choose (FR-9.1). The buffer always holds this much. */
export const HISTORY_S = 600;
/** The 3 s power average spans this many milliseconds. */
const POWER_AVG_MS = 3000;

/** One second of history. A missing value is undefined, never 0 and never carried over. */
export interface HistoryPoint {
  /** Unix ms, whole seconds */
  t: number;
  power?: number;
  power3s?: number;
  cadence?: number;
  heartRate?: number;
  /** Virtual speed, m/s */
  speed?: number;
}

export type HistoryKey = Exclude<keyof HistoryPoint, 't'>;

const whole = (ms: number) => Math.round(ms / 1000) * 1000;

/**
 * Rolling per-second history for the tile graphs (FR-9.1, FR-9.2).
 * Seconds without a point (no device connected, paused) are gaps: the buffer only
 * stores what was observed, and x positions come from timestamps.
 */
export class HistoryBuffer {
  points: HistoryPoint[] = [];
  /** Time of the latest tick (unix ms, whole seconds): the right edge of every graph */
  now = 0;
  /** Changes on every tick, so graphs redraw once per second and not more often */
  version = 0;

  /** Advance time by one tick. With `live`, also record a point from that snapshot. */
  tick(now: number, live?: Live): void {
    const t = whole(now);
    this.now = t;
    if (live && this.points.at(-1)?.t !== t) {
      this.points.push({
        t,
        power: live.power,
        power3s: live.power3s,
        cadence: live.cadence,
        heartRate: live.heartRate,
        speed: live.speed,
      });
    }
    this.trim();
    this.version++;
  }

  /** Replace the buffer with the tail of a recovered ride (FR-9.9). */
  seed(samples: readonly Sample[], now: number): void {
    const t = whole(now);
    this.points = [];
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i] as Sample;
      if (t - s.t >= HISTORY_S * 1000 || s.t > t) continue;
      let sum = 0;
      let n = 0;
      for (let j = i; j >= 0 && s.t - (samples[j] as Sample).t < POWER_AVG_MS; j--) {
        const p = (samples[j] as Sample).power;
        if (p !== undefined) {
          sum += p;
          n++;
        }
      }
      this.points.push({
        t: s.t,
        power: s.power,
        power3s: n ? sum / n : undefined,
        cadence: s.cadence,
        heartRate: s.heartRate,
        speed: s.speed,
      });
    }
    this.tick(now);
  }

  clear(): void {
    this.points = [];
    this.version++;
  }

  private trim(): void {
    let drop = 0;
    while (
      drop < this.points.length &&
      this.now - (this.points[drop] as HistoryPoint).t >= HISTORY_S * 1000
    ) {
      drop++;
    }
    if (drop) this.points.splice(0, drop);
  }
}
