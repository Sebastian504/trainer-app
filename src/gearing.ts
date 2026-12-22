import type { Settings } from './types.ts';

/** Pure functions only. See PRD "Virtual gearing model". */

export const GEAR_COUNT = 24;
export const DEFAULT_GEAR = 12;
export const AIR_DENSITY = 1.2;
export const G = 9.80665;

export const DEFAULT_GEAR_TABLE: readonly number[] = [
  0.9, 0.97, 1.04, 1.12, 1.2, 1.3, 1.39, 1.5, 1.61, 1.73, 1.86, 2.0, 2.16, 2.32, 2.49, 2.68, 2.88,
  3.1, 3.34, 3.59, 3.86, 4.15, 4.46, 4.8,
];

/** Chainring pairs (big/small) and cassettes (smallest-largest cog) the rider can choose */
export const CHAINRINGS = { '53/39': [53, 39], '50/34': [50, 34], '46/30': [46, 30] } as const;
export const CASSETTES = { '11-28': [11, 28], '11-34': [11, 34], '10-32': [10, 32] } as const;
export type Chainrings = keyof typeof CHAINRINGS;
export type Cassette = keyof typeof CASSETTES;
/** `default`, or chainrings and cassette, e.g. `50/34 11-34` */
export type GearPreset = 'default' | `${Chainrings} ${Cassette}`;

export const GEAR_PRESETS: GearPreset[] = [
  'default',
  ...(Object.keys(CHAINRINGS) as Chainrings[]).flatMap((r) =>
    (Object.keys(CASSETTES) as Cassette[]).map((c): GearPreset => `${r} ${c}`),
  ),
];

export function isGearPreset(v: unknown): v is GearPreset {
  return GEAR_PRESETS.includes(v as GearPreset);
}

/** Lowest and highest ratio of a preset: small ring on the big cog up to big ring on the small cog */
export function presetRange(preset: GearPreset): { low: number; high: number } {
  if (preset === 'default') {
    return {
      low: DEFAULT_GEAR_TABLE[0] as number,
      high: DEFAULT_GEAR_TABLE[GEAR_COUNT - 1] as number,
    };
  }
  const [rings, cassette] = preset.split(' ') as [Chainrings, Cassette];
  const [big, small] = CHAINRINGS[rings];
  const [first, last] = CASSETTES[cassette];
  return { low: small / last, high: big / first };
}

const tables = new Map<GearPreset, readonly number[]>();

/** 24 ratios, geometric from the lowest to the highest gear of the preset, to 0.01 */
export function gearTable(preset: GearPreset = 'default'): readonly number[] {
  if (preset === 'default') return DEFAULT_GEAR_TABLE;
  let t = tables.get(preset);
  if (!t) {
    const { low, high } = presetRange(preset);
    t = Array.from(
      { length: GEAR_COUNT },
      (_, i) => Math.round(low * (high / low) ** (i / (GEAR_COUNT - 1)) * 100) / 100,
    );
    tables.set(preset, t);
  }
  return t;
}

/**
 * Descents are sent down to this even if the trainer's range ends higher: the range is for setting
 * an incline, and the RCR reports 0 % as its lowest.
 */
export const SIM_MIN_PCT = -10;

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
  /** The gradient before limiting, percent */
  wantedPct: number;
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
  const table = opts.table ?? gearTable(settings.gearPreset);
  const rv = table[clampGear(gear) - 1] as number;
  const k = settings.gearing === 'physical' ? 1 : gearFactor(rv, realRatio(settings));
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

  const slopePct = Math.min(
    range.maxPct,
    Math.max(Math.min(range.minPct, SIM_MIN_PCT), slope * 100),
  );
  const cwClamped = Math.min(2.55, Math.max(0, cwOut));
  const limited = slopePct !== slope * 100 || cwClamped !== cwOut;

  return {
    params: { windSpeed: 0, gradientPct: slopePct, crr, cw: cwClamped },
    limited,
    wantedPct: slope * 100,
  };
}

export function encodeSimulation(p: SimParams): EncodedSim {
  return {
    windSpeed: Math.round(p.windSpeed / 0.001),
    gradient: Math.round(p.gradientPct / 0.01),
    crr: Math.round(p.crr / 0.0001),
    cw: Math.round(p.cw / 0.01),
  };
}
