import type { Settings } from './types';

/** Pure functions only. See PRD "Virtual gearing model". */

export const GEAR_COUNT = 24;
export const DEFAULT_GEAR = 12;
export const AIR_DENSITY = 1.2;
export const G = 9.80665;

export const DEFAULT_GEAR_TABLE: readonly number[] = [
  0.9, 0.97, 1.04, 1.12, 1.2, 1.3, 1.39, 1.5, 1.61, 1.73, 1.86, 2.0, 2.16, 2.32, 2.49, 2.68, 2.88,
  3.1, 3.34, 3.59, 3.86, 4.15, 4.46, 4.8,
];

export interface SimParams {
  /** Wind speed, m/s */
  windSpeed: number;
  /** Gradient, percent */
  gradientPct: number;
  crr: number;
  /** Wind resistance coefficient, kg/m */
  cw: number;
}

export interface InclinationRange {
  minPct: number;
  maxPct: number;
}

export interface EncodedSim {
  windSpeed: number; // sint16, 0.001 m/s
  gradient: number; // sint16, 0.01 %
  crr: number; // uint8, 0.0001
  cw: number; // uint8, 0.01 kg/m
}

export function clampGear(gear: number): number {
  return Math.min(GEAR_COUNT, Math.max(1, Math.round(gear)));
}

export function realRatio(s: Pick<Settings, 'chainring' | 'cog'>): number {
  return s.chainring / s.cog;
}

export function gearFactor(virtualRatio: number, realRatioValue: number): number {
  return virtualRatio / realRatioValue;
}

export function cwOf(cda: number, rho = AIR_DENSITY): number {
  return 0.5 * rho * cda;
}

export function virtualSpeed(k: number, realSpeedMps: number): number {
  return k * realSpeedMps;
}

export interface SimResult {
  params: SimParams;
  /** True if gradient or cw had to be limited */
  limited: boolean;
}

/**
 * Mode A: field-based. s' = k*(m/M)*(s+crr) - crr', cw' = k^3 * cw, crr' = crr.
 * Mode B: gradient only, drag folded in using the current real speed.
 * @param s base gradient as a fraction
 */
export function simulationParams(opts: {
  settings: Settings;
  table?: readonly number[];
  gear: number;
  baseGradient: number;
  realSpeedMps?: number;
  range: InclinationRange;
}): SimResult {
  const { settings, gear, baseGradient: s, range } = opts;
  const table = opts.table ?? DEFAULT_GEAR_TABLE;
  const rv = table[clampGear(gear) - 1] as number;
  const k = gearFactor(rv, realRatio(settings));
  const m = settings.riderMass + settings.bikeMass;
  const M = settings.trainerMass;
  const crr = settings.crr;
  const cw = cwOf(settings.cda);

  let slope = k * (m / M) * (s + crr) - crr;
  let cwOut = k ** 3 * cw;
  if (settings.gearingMode === 'B') {
    const v = opts.realSpeedMps ?? 0;
    slope += (k ** 3 * cw * v * v) / (M * G);
    cwOut = 0;
  }

  const slopePct = Math.min(range.maxPct, Math.max(range.minPct, slope * 100));
  const cwClamped = Math.min(2.55, Math.max(0, cwOut));
  const limited = slopePct !== slope * 100 || cwClamped !== cwOut;

  return { params: { windSpeed: 0, gradientPct: slopePct, crr, cw: cwClamped }, limited };
}

export function encodeSimulation(p: SimParams): EncodedSim {
  return {
    windSpeed: Math.round(p.windSpeed / 0.001),
    gradient: Math.round(p.gradientPct / 0.01),
    crr: Math.round(p.crr / 0.0001),
    cw: Math.round(p.cw / 0.01),
  };
}
