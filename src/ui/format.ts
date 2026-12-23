import type { Ride } from '../types';

export const dash = '—';

export function num(v: number | undefined, digits = 0): string {
  return v === undefined ? dash : v.toFixed(digits);
}

export function clock(totalSeconds: number): string {
  const s = Math.floor(totalSeconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}

export function kmh(mps: number | undefined): string {
  return mps === undefined ? dash : (mps * 3.6).toFixed(1);
}

export function km(m: number): string {
  return (m / 1000).toFixed(2);
}

export function pct(fraction: number): string {
  const v = fraction * 100;
  return `${v > 0 ? '+' : ''}${v.toFixed(1)}%`;
}

/** What a ride is called on screen: the route or workout, else "Free ride" */
export function rideTitle(ride: Ride): string {
  return ride.route?.file.name ?? ride.workout?.resolved.name ?? 'Free ride';
}
