/** Power zones from the FTP and heart rate zones from the maximum heart rate (FR-22). Pure. */
import type { Sample } from './types';

/** The upper boundary of every zone but the last, in percent of the anchor */
export interface ZoneBounds {
  /** 6 boundaries: 7 zones, % of FTP */
  power: number[];
  /** 4 boundaries: 5 zones, % of maximum heart rate */
  hr: number[];
}

/** Strava's boundaries, so a ride reads the same in both places (FR-22.1) */
export const DEFAULT_ZONES: ZoneBounds = {
  power: [55, 75, 90, 105, 120, 150],
  hr: [65, 81, 89, 97],
};

/** Z1 to Z7; heart rate uses the first five. A set of their own (FR-22.7). */
export const ZONE_COLORS = [
  '#d1d5db',
  '#3b82f6',
  '#22c55e',
  '#facc15',
  '#f97316',
  '#ef4444',
  '#a855f7',
] as const;

export const MAX_HR_LIMITS = { min: 100, max: 230 } as const;

export const isMaxHr = (v: unknown): v is number =>
  Number.isInteger(v) && (v as number) >= MAX_HR_LIMITS.min && (v as number) <= MAX_HR_LIMITS.max;

/** Whole percentages that rise from zone to zone */
export const validBounds = (v: unknown, count: number): v is number[] =>
  Array.isArray(v) &&
  v.length === count &&
  v.every((p, i) => Number.isInteger(p) && p > (i ? (v[i - 1] as number) : 0) && p <= 400);

export function normalizeZones(stored: unknown): ZoneBounds {
  const s = stored as Partial<ZoneBounds> | undefined;
  return {
    power: [...(validBounds(s?.power, 6) ? s.power : DEFAULT_ZONES.power)],
    hr: [...(validBounds(s?.hr, 4) ? s.hr : DEFAULT_ZONES.hr)],
  };
}

/** The zones in force: stored with a ride at Start (FR-22.9) */
export interface RideZones extends ZoneBounds {
  ftp?: number;
  maxHr?: number;
}

/** The boundaries in watts or bpm */
export const boundaries = (anchor: number, pct: readonly number[]): number[] =>
  pct.map((p) => Math.round((anchor * p) / 100));

/** 1 for the lowest zone. A value on a boundary belongs to the lower one. */
export function zoneOf(value: number, bounds: readonly number[]): number {
  const v = Math.round(value);
  return 1 + bounds.filter((b) => v > b).length;
}

export function powerZone(watts: number | undefined, z: RideZones): number | undefined {
  return watts === undefined || !z.ftp ? undefined : zoneOf(watts, boundaries(z.ftp, z.power));
}

export function hrZone(bpm: number | undefined, z: RideZones): number | undefined {
  return bpm === undefined || !z.maxHr ? undefined : zoneOf(bpm, boundaries(z.maxHr, z.hr));
}

/**
 * Seconds in each zone, from the per-second values (FR-22.8). Nothing without the anchor or
 * without a single reading.
 */
export function timeInZone(
  samples: readonly Sample[],
  kind: 'power' | 'hr',
  z: RideZones,
): number[] | undefined {
  const anchor = kind === 'power' ? z.ftp : z.maxHr;
  if (!anchor) return undefined;
  const bounds = boundaries(anchor, z[kind]);
  const out = Array<number>(bounds.length + 1).fill(0);
  let any = false;
  for (const s of samples) {
    const v = kind === 'power' ? s.power : s.heartRate;
    if (v === undefined) continue;
    out[zoneOf(v, bounds) - 1]!++;
    any = true;
  }
  return any ? out : undefined;
}

/** A heart rate must hold this long to count as a maximum, so a strap spike does not (FR-22.4) */
export const HOLD_S = 5;

/** The highest heart rate held for HOLD_S seconds on end */
export function highestHeld(samples: readonly Sample[]): number | undefined {
  let best: number | undefined;
  for (let i = HOLD_S - 1; i < samples.length; i++) {
    let low = Infinity;
    for (let j = i - HOLD_S + 1; j <= i; j++) {
      low = Math.min(low, samples[j]!.heartRate ?? -Infinity);
    }
    if (Number.isFinite(low) && (best === undefined || low > best)) best = low;
  }
  return best;
}
