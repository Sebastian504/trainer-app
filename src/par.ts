/**
 * Par (FR-29.1): the time the speed model gives a course at the one steady power that the rider's
 * ability predicts for that time, and the equivalent power of a ride. Pure and free of browser
 * APIs, so that a server can run it.
 */
import { powerAt } from './ability.ts';
import { cwOf } from './gearing.ts';
import { airForce, roadForce, TOP_SPEED_MPS, type Body } from './physics.ts';
import { gradientAt, headwindAt, type Route } from './route.ts';

/** Raised when a change of the formula changes par: earlier scores then no longer rank */
export const PAR_VERSION = 1;
/** CP holds this long; beyond it a rider fades */
export const LONG_S = 40 * 60;
export const LONG_EXPONENT = 0.07;
const TOLERANCE_S = 0.1;

export interface Ability {
  cp: number;
  /** kJ */
  wprime: number;
}

/** P(T) = (CP + W′ / T) · f(T) */
export const parPower = (a: Ability, seconds: number): number =>
  powerAt(a, seconds) * Math.min(1, (LONG_S / seconds) ** LONG_EXPONENT);

/** A ride's times at every `step` of the course, and at its end, seconds from Start */
export interface Timeline {
  step: number;
  length: number;
  times: number[];
}

/** The distance steps of the simulation: fine from rest, where the speed changes fast */
const FINE_M = 0.5;
const FINE_UNTIL_M = 50;
const COARSE_M = 5;

interface Segment {
  end: number;
  slope: number;
  wind: number;
}

const segments = new WeakMap<Route, Segment[]>();

function segmentsOf(r: Route): Segment[] {
  let out = segments.get(r);
  if (out) return out;
  out = [];
  let x = 0;
  while (x < r.length - 1e-9) {
    const size = x < FINE_UNTIL_M - 1e-9 ? FINE_M : COARSE_M;
    // never across the end of a route step, where a time is wanted
    const stop = Math.min(r.length, (Math.floor(x / r.step + 1e-9) + 1) * r.step);
    const end = Math.min(stop, x + size);
    const mid = (x + end) / 2;
    out.push({ end, slope: gradientAt(r, mid) / 100, wind: headwindAt(r, mid) });
    x = end;
  }
  segments.set(r, out);
  return out;
}

/**
 * The speed at the end of a segment, from its energy: m (v1² − v0²) / 2 = (P / v − F(v)) ds, at the
 * middle speed. Newton's method, held inside a bracket so that it cannot run away.
 */
function speedAfter(body: Body, v0: number, power: number, s: Segment, ds: number): number {
  const cw = airForce(cwOf(body.cda), 1);
  let lo = 0;
  let hi = TOP_SPEED_MPS;
  let v1 = Math.min(hi, Math.max(1, v0));
  for (let i = 0; i < 40; i++) {
    const mid = (v0 + v1) / 2;
    const f =
      (body.massKg * (v1 * v1 - v0 * v0)) / 2 -
      (power / mid - roadForce(body, s.slope, mid, s.wind)) * ds;
    if (f < 0) lo = v1;
    else hi = v1;
    const slope =
      body.massKg * v1 + (power / (mid * mid) + 2 * cw * Math.abs(mid + s.wind)) * (ds / 2);
    let next = v1 - f / slope;
    if (!(next > lo && next < hi)) next = (lo + hi) / 2;
    if (Math.abs(next - v1) < 1e-6) return next;
    v1 = next;
  }
  return v1;
}

/** The course ridden from rest at a steady power, at 100 % difficulty */
export function steadyRide(route: Route, power: number, body: Body): Timeline {
  const times = [0];
  let v = 0;
  let t = 0;
  let x = 0;
  let next = Math.min(route.step, route.length);
  for (const s of segmentsOf(route)) {
    const ds = s.end - x;
    const v1 = speedAfter(body, v, power, s, ds);
    t += ds / Math.max(0.05, (v + v1) / 2);
    v = v1;
    x = s.end;
    if (x >= next - 1e-6) {
      times.push(t);
      next = Math.min(route.length, next + route.step);
    }
  }
  return { step: route.step, length: route.length, times };
}

export const totalOf = (t: Timeline): number => t.times[t.times.length - 1] ?? 0;

export interface Par extends Timeline {
  seconds: number;
  /** The steady power of the par ride, W */
  power: number;
}

/** Assume a time, ride at P(T), and take the result as the new T until it settles */
export function parOf(route: Route, ability: Ability, body: Body): Par {
  let assumed = 600;
  for (let i = 0; ; i++) {
    const power = parPower(ability, assumed);
    const ride = steadyRide(route, power, body);
    const seconds = totalOf(ride);
    if (Math.abs(seconds - assumed) < TOLERANCE_S || i >= 60) return { ...ride, seconds, power };
    assumed = seconds;
  }
}

/** The steady power with which the model gives this time on the course, W */
export function equivalentPower(route: Route, seconds: number, body: Body): number {
  let lo = 20;
  let hi = 2000;
  while (hi - lo > 0.2) {
    const mid = (lo + hi) / 2;
    if (totalOf(steadyRide(route, mid, body)) > seconds) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

const positionOf = (t: Timeline, i: number) => Math.min(t.length, i * t.step);

/** The time at which the ride reaches a position */
export function timeAt(t: Timeline, position: number): number {
  const last = t.times.length - 1;
  if (position <= 0 || last < 1) return 0;
  if (position >= t.length) return totalOf(t);
  const i = Math.min(last - 1, Math.floor(position / t.step));
  const from = positionOf(t, i);
  const share = (position - from) / (positionOf(t, i + 1) - from);
  return t.times[i]! + (t.times[i + 1]! - t.times[i]!) * share;
}

/** Where the ride is after `seconds`. After its finish it waits at the end. */
export function positionAt(t: Timeline, seconds: number): number {
  if (seconds <= 0) return 0;
  if (seconds >= totalOf(t)) return t.length;
  let lo = 0;
  let hi = t.times.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (t.times[mid]! <= seconds) lo = mid;
    else hi = mid;
  }
  const a = t.times[lo]!;
  const b = t.times[hi]!;
  const from = positionOf(t, lo);
  return from + (positionOf(t, hi) - from) * (b > a ? (seconds - a) / (b - a) : 0);
}

/**
 * A performance placed on your par, position by position (FR-29.6): their time there, times your
 * par there over theirs. It finishes with exactly their score.
 */
export function convert(theirs: Timeline, theirPar: Timeline, yourPar: Timeline): Timeline {
  return {
    step: yourPar.step,
    length: yourPar.length,
    times: yourPar.times.map((mine, i) => {
      const at = positionOf(yourPar, i);
      const par = timeAt(theirPar, at);
      return par > 0 ? (timeAt(theirs, at) * mine) / par : 0;
    }),
  };
}
