/**
 * The rider's ability (FR-28.1 to FR-28.4): threshold power, which is critical power (CP) of the
 * two-parameter model P(T) = CP + W′ / T, how two calibration efforts measure it, how a ride
 * raises it, and how it declines. Pure: no I/O and no clock of its own.
 */

export const THRESHOLD_LIMITS = { min: 40, max: 600 } as const;
/** kJ */
export const WPRIME_LIMITS = { min: 2, max: 50 } as const;
/** W′ of a threshold power that was entered without one, kJ */
export const DEFAULT_WPRIME_KJ = 15;
/** The efforts of a ride that can raise the ability, seconds, applied in this order */
export const RAISE_DURATIONS = [180, 420, 720, 1200] as const;
/** An effort this close to P(T) confirms the ability (FR-28.4) */
export const CONFIRM_SHARE = 0.97;
export const DECLINE_AFTER_DAYS = 90;
/** 1 % for each further period of this many days */
export const DECLINE_STEP_DAYS = 30;
export const PROVISIONAL_AFTER_DAYS = 180;

const DAY = 86_400_000;

/** Where an entered value came from */
export type ValueSource = 'tested' | 'entered' | 'estimated';

export interface Ability {
  /** Critical power, W, not rounded; as of the last confirmation when measured */
  cp: number;
  /** kJ, not rounded */
  wprime: number;
  /** Measured by both calibration races; else entered, and free to change */
  measured: boolean;
  source: ValueSource;
  /** ISO date, YYYY-MM-DD, the value was entered, measured, or last raised */
  date: string;
  /** ISO time the values were last confirmed: the decline counts from here */
  confirmedAt: string;
  /** ISO time of the last recorded ride */
  lastRideAt?: string;
  /** No ride for 180 days: stays so until both calibration races are ridden again */
  provisional?: boolean;
}

export type AbilityState = 'none' | 'entered' | 'measured' | 'provisional';

export interface Effort {
  seconds: number;
  /** Average power, W, zeros included */
  watts: number;
  /** Which number it raises, when its length is not to decide that (a race, FR-29.4) */
  raises?: 'cp' | 'wprime';
}

/** The model holds this long; beyond it power keeps falling, by a power law of the time */
export const LONG_S = 20 * 60;
export const LONG_EXPONENT = 0.11;

/** The share of CP + W′ / T that is left at `seconds` */
export const fadeAt = (seconds: number): number => Math.min(1, (LONG_S / seconds) ** LONG_EXPONENT);

/** The power that can be held for `seconds`, W */
export const powerAt = (v: { cp: number; wprime: number }, seconds: number): number =>
  (v.cp + (v.wprime * 1000) / seconds) * fadeAt(seconds);

const days = (from: string, to: number) => Math.floor((to - Date.parse(from)) / DAY);

export function stateOf(a: Ability | undefined, now: number): AbilityState {
  if (!a) return 'none';
  if (!a.measured) return 'entered';
  const idle = a.lastRideAt !== undefined && days(a.lastRideAt, now) >= PROVISIONAL_AFTER_DAYS;
  return a.provisional || idle ? 'provisional' : 'measured';
}

/** CP and W′ as they are now: a measured ability declines without a confirmation (FR-28.4) */
export function valuesAt(a: Ability, now: number): { cp: number; wprime: number } {
  if (!a.measured) return { cp: a.cp, wprime: a.wprime };
  const over = days(a.confirmedAt, now) - DECLINE_AFTER_DAYS;
  const factor = Math.max(0, 1 - Math.max(0, Math.floor(over / DECLINE_STEP_DAYS)) / 100);
  return {
    cp: Math.max(THRESHOLD_LIMITS.min, a.cp * factor),
    wprime: Math.max(WPRIME_LIMITS.min, a.wprime * factor),
  };
}

// ---- the first measurement (FR-28.2) ----

export type Fit =
  | { ok: true; cp: number; wprime: number }
  | { ok: false; reason: 'order' | 'limits'; message: string };

/** CP and W′ (kJ) from the short and the long calibration effort */
export function fitAbility(short: Effort, long: Effort): Fit {
  if (short.watts <= long.watts) {
    return {
      ok: false,
      reason: 'order',
      message: `Ride the short race again: its ${Math.round(short.watts)} W was not higher than the ${Math.round(long.watts)} W of the long race, so it was probably not all out.`,
    };
  }
  // a long race beyond LONG_S is read without its fade
  const longW = long.watts / fadeAt(long.seconds);
  let cp = (longW * long.seconds - short.watts * short.seconds) / (long.seconds - short.seconds);
  let wprime = ((short.watts - cp) * short.seconds) / 1000;
  if (wprime < WPRIME_LIMITS.min || wprime > WPRIME_LIMITS.max) {
    wprime = Math.min(WPRIME_LIMITS.max, Math.max(WPRIME_LIMITS.min, wprime));
    cp = longW - (wprime * 1000) / long.seconds;
  }
  if (cp < THRESHOLD_LIMITS.min || cp > THRESHOLD_LIMITS.max) {
    return {
      ok: false,
      reason: 'limits',
      message: `The two races give a threshold power of ${Math.round(cp)} W, outside what is plausible (${THRESHOLD_LIMITS.min} to ${THRESHOLD_LIMITS.max} W). Check the trainer and ride both races again.`,
    };
  }
  return { ok: true, cp, wprime };
}

// ---- raising (FR-28.3) ----

/** The best average over any `window` consecutive samples. Missing readings count as zero. */
export function bestAverage(
  power: readonly (number | undefined)[],
  window: number,
): number | undefined {
  if (window < 1 || power.length < window) return undefined;
  let sum = 0;
  for (let i = 0; i < window; i++) sum += power[i] ?? 0;
  let best = sum;
  for (let i = window; i < power.length; i++) {
    sum += (power[i] ?? 0) - (power[i - window] ?? 0);
    if (sum > best) best = sum;
  }
  return best / window;
}

/**
 * One effort against the curve. A short one (under 7 min) raises W′, and what exceeds its limit
 * goes to CP; a longer one raises CP. Neither number ever falls.
 */
export function raiseBy(
  v: { cp: number; wprime: number },
  e: Effort,
): { cp: number; wprime: number } {
  if (e.watts <= powerAt(v, e.seconds)) return v;
  let { cp, wprime } = v;
  // what the effort is worth on the unfaded curve: only efforts beyond LONG_S differ
  const watts = e.watts / fadeAt(e.seconds);
  if (e.raises ? e.raises === 'wprime' : e.seconds < RAISE_DURATIONS[1]) {
    wprime = ((watts - cp) * e.seconds) / 1000;
    if (wprime > WPRIME_LIMITS.max) {
      wprime = WPRIME_LIMITS.max;
      cp = watts - (wprime * 1000) / e.seconds;
    }
  } else {
    cp = watts - (wprime * 1000) / e.seconds;
  }
  return { cp: Math.max(v.cp, Math.min(THRESHOLD_LIMITS.max, cp)), wprime };
}

/** The best efforts of a ride that count for raising, shortest first */
export function rideEfforts(power: readonly (number | undefined)[]): Effort[] {
  return RAISE_DURATIONS.flatMap((seconds) => {
    const watts = bestAverage(power, seconds);
    return watts === undefined ? [] : [{ seconds, watts }];
  });
}

/**
 * The ability after efforts ridden at `at`: raised by those above the curve, and confirmed by
 * those close to it.
 */
export function withEfforts(a: Ability, efforts: readonly Effort[], at: number): Ability {
  const before = valuesAt(a, at);
  const after = efforts.reduce(raiseBy, before);
  const raised = after.cp > before.cp || after.wprime > before.wprime;
  const confirmed = efforts.some((e) => e.watts >= CONFIRM_SHARE * powerAt(before, e.seconds));
  const iso = new Date(at).toISOString();
  return {
    ...a,
    ...(raised || (a.measured && confirmed) ? { ...after, confirmedAt: iso } : {}),
    ...(raised ? { date: iso.slice(0, 10) } : {}),
  };
}

/** After every recorded ride of any kind (FR-28.3, FR-28.4) */
export function withRide(
  a: Ability,
  power: readonly (number | undefined)[],
  at: number,
  extra: readonly Effort[] = [],
): Ability {
  return {
    ...withEfforts(a, [...rideEfforts(power), ...extra], at),
    ...(stateOf(a, at) === 'provisional' ? { provisional: true } : {}),
    lastRideAt: new Date(at).toISOString(),
  };
}

/** A new measurement replaces whatever there was */
export function measuredAbility(v: { cp: number; wprime: number }, at: number): Ability {
  const iso = new Date(at).toISOString();
  return {
    cp: v.cp,
    wprime: v.wprime,
    measured: true,
    source: 'tested',
    date: iso.slice(0, 10),
    confirmedAt: iso,
    lastRideAt: iso,
  };
}
