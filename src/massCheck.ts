import { cwOf, G } from './gearing.ts';
import { airForce } from './physics.ts';
import type { Settings } from './types.ts';

/** Pure. A plausibility check on the resistance: which mass do the last seconds of riding fit? */

export const WINDOW_S = 60;
/** Flatter than this on average, rolling and air resistance drown the weight */
const MIN_GRADIENT = 0.03;
/** Estimate over set mass outside this is "way off" */
const LOW = 0.7;
const HIGH = 1.4;

/** One second of riding */
export interface MassSample {
  /** Watts */
  power: number;
  /**
   * Gear speed, k times the wheel speed, m/s. Never the modelled speed of a route: that is worked
   * out from the set mass, which this would then only get back.
   */
  speed: number;
  /** Headwind, m/s, negative from behind */
  headwind?: number;
  /** Road gradient as a fraction, with the route difficulty applied */
  gradient: number;
}

export class MassCheck {
  private window: MassSample[] = [];

  /** Anything that breaks the run of seconds (a pause, ERG, a dropout) starts over */
  reset(): void {
    this.window = [];
  }

  add(s: MassSample): void {
    this.window.push(s);
    if (this.window.length > WINDOW_S) this.window.shift();
  }

  /**
   * Rider and bike in kg that explain the window: the work left after air resistance, over the
   * height climbed (rolling resistance counts like extra height). Undefined until the window is
   * full and steep enough to tell.
   */
  estimate(settings: Pick<Settings, 'cda' | 'crr'>): number | undefined {
    if (this.window.length < WINDOW_S) return undefined;
    const cw = cwOf(settings.cda);
    let work = 0;
    let drag = 0;
    let climbed = 0;
    let distance = 0;
    for (const { power, speed, gradient, headwind } of this.window) {
      work += power;
      drag += airForce(cw, speed, headwind) * speed;
      climbed += gradient * speed;
      distance += speed;
    }
    if (distance <= 0 || climbed / distance < MIN_GRADIENT) return undefined;
    return (work - drag) / (G * (climbed + settings.crr * distance));
  }
}

export function massWayOff(estimateKg: number, setKg: number): boolean {
  return estimateKg < LOW * setKg || estimateKg > HIGH * setKg;
}
