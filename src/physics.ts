import { cwOf, G } from './gearing.ts';

/**
 * The forces on a rider, and the speed they give (FR-24). Pure: no I/O and no clock. The speed
 * model, the trainer commands, the resistance check, and the time estimate all use these.
 */

/**
 * Raised when a change of the model changes route times: the times of earlier versions are then
 * no longer ranked against new ones (FR-25).
 */
export const SPEED_MODEL_VERSION = 1;
/** The top speed of a route ride and of the time estimate, m/s */
export const TOP_SPEED_MPS = 70 / 3.6;
/** The model never steps further than this, seconds */
const MAX_STEP_S = 0.1;
/** A longer gap than this since the last update is not ridden, seconds */
export const MAX_ELAPSED_S = 3;

/** The numbers of the rider and bike */
export interface Body {
  /** Rider and bike, kg */
  massKg: number;
  cda: number;
  crr: number;
}

export const bodyOf = (s: {
  riderMass: number;
  bikeMass: number;
  cda: number;
  crr: number;
}): Body => ({ massKg: s.riderMass + s.bikeMass, cda: s.cda, crr: s.crr });

/** Air resistance in N at road speed `v` with headwind `w` (negative from behind), both m/s */
export function airForce(cw: number, v: number, w = 0): number {
  return cw * (v + w) * Math.abs(v + w);
}

/** The force against the rider in N: gradient (a fraction), rolling, and air */
export function roadForce(b: Body, slope: number, v: number, w = 0): number {
  return b.massKg * G * (slope + b.crr) + airForce(cwOf(b.cda), v, w);
}

/** The root of a rising function between 0 and `hi`, or the end it lies beyond */
function root(f: (v: number) => number, hi: number): number {
  if (f(hi) <= 0) return hi;
  let lo = 0;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) < 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** The speed that a power holds in the end, m/s, from 0 to `max` */
export function steadySpeed(
  b: Body,
  power: number,
  slope: number,
  w = 0,
  max = TOP_SPEED_MPS,
): number {
  // one crossing: the force rises with the speed
  return root((v) => v * roadForce(b, slope, v, w) - power, max);
}

export interface Motion {
  /** m/s over the road */
  speed: number;
  /** Metres covered in the step */
  distance: number;
}

/**
 * One short step of m dv/dt = P/v − F(v). Power and force are taken at the middle speed of the
 * step, which keeps the energy balance and works from rest, where P/v alone cannot be used.
 */
function step(b: Body, v0: number, power: number, slope: number, w: number, dt: number): number {
  const f = (v1: number) => {
    const mid = (v0 + v1) / 2;
    const drive = power > 0 ? power / mid : 0;
    return (b.massKg * (v1 - v0)) / dt - drive + roadForce(b, slope, mid, w);
  };
  // no rolling backwards
  if (power <= 0 && f(0) >= 0) return 0;
  return root(f, TOP_SPEED_MPS);
}

/** The speed and distance after `seconds` of `power` watts on one gradient and headwind (FR-24.4) */
export function ride(
  b: Body,
  speed: number,
  power: number,
  slope: number,
  w: number,
  seconds: number,
): Motion {
  const total = Math.min(MAX_ELAPSED_S, Math.max(0, seconds));
  const n = Math.ceil(total / MAX_STEP_S - 1e-9);
  let v = Math.min(TOP_SPEED_MPS, Math.max(0, speed));
  let distance = 0;
  for (let i = 0; i < n; i++) {
    const next = step(b, v, Math.max(0, power), slope, w, total / n);
    distance += ((v + next) / 2) * (total / n);
    v = next;
  }
  return { speed: v, distance };
}
