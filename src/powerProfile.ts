/**
 * The rider's power profile (FR-13.8 to FR-13.13, FR-28.1): the ability (threshold power and W′),
 * the efforts of the calibration races, and the efforts of the critical power test series. Pure
 * functions on plain data, plus a small store on top of localStorage at the end.
 */
import {
  bestAverage,
  DEFAULT_WPRIME_KJ,
  fitAbility,
  measuredAbility,
  PROVISIONAL_AFTER_DAYS,
  stateOf,
  THRESHOLD_LIMITS,
  valuesAt,
  withEfforts,
  withRide,
  WPRIME_LIMITS,
  type Ability,
  type AbilityState,
  type Effort,
  type ValueSource,
} from './ability';
import type { ParamDef, ParamValues } from './workout';

export { bestAverage, type ValueSource };

export const LIMITS = {
  threshold: THRESHOLD_LIMITS,
  /** kJ */
  wprime: WPRIME_LIMITS,
} as const;

export const DAY_MS = 86_400_000;
/** An effort older than this, compared with the newest effort, no longer counts (FR-13.13) */
export const EXPIRY_DAYS = 42;
/** A tested or entered number older than this gets a "consider retesting" (FR-13.10) */
export const RETEST_DAYS = 56;
export const RECENT_EFFORT_H = 24;

export interface CpEffort {
  id: string;
  seconds: number;
  /** Average power, W */
  watts: number;
  /** ISO time of the effort */
  at: string;
  source: 'ride' | 'entered';
}

export type RaceKind = 'short' | 'long';

/** A calibration race that counted */
export interface CalibrationEffort extends Effort {
  /** ISO time of its Start */
  at: string;
  /** Library id of the course */
  course: string;
}

export interface Calibrations {
  short?: CalibrationEffort;
  long?: CalibrationEffort;
  /** Tokyo was finished too fast for the model: the short race is on Zurich (FR-28.5) */
  useZurich?: boolean;
  /** ISO time: test efforts up to then gave nothing plausible and no longer count */
  testsAfter?: string;
}

export interface PowerProfile {
  ability?: Ability;
  calibration?: Calibrations;
  /** The threshold power the rider last saw, to say when it declines */
  told?: number;
  efforts: CpEffort[];
}

/** Threshold power in whole watts, as it is now */
export function threshold(p: PowerProfile, now = Date.now()): number | undefined {
  return p.ability && Math.round(valuesAt(p.ability, now).cp);
}

/** W′ in kJ to one decimal, as it is now */
export function wprimeKj(p: PowerProfile, now = Date.now()): number | undefined {
  return p.ability && Math.round(valuesAt(p.ability, now).wprime * 10) / 10;
}

/** The course of a calibration effort that was a test of the series, not a race */
export const FROM_TEST = 'test';

/**
 * The test series effort that stands in for a race: the best one of the band that was ridden in the
 * app, not longer ago than it takes an ability to turn provisional.
 */
function testEffort(p: PowerProfile, kind: RaceKind, now: number): CalibrationEffort | undefined {
  const after = Math.max(
    now - PROVISIONAL_AFTER_DAYS * DAY_MS,
    Date.parse(p.calibration?.testsAfter ?? '') || 0,
  );
  const best = p.efforts
    .filter((e) => e.source === 'ride' && bandOf(e.seconds) === kind && Date.parse(e.at) > after)
    .sort((a, b) => b.watts - a.watts)[0];
  return best && { seconds: best.seconds, watts: best.watts, at: best.at, course: FROM_TEST };
}

/**
 * The efforts that a measurement can use: the counted races, none from before a long break, and
 * while nothing is measured also the tests already ridden, the stronger of the two.
 */
export function currentCalibration(p: PowerProfile, now: number): Calibrations {
  const state = stateOf(p.ability, now);
  const c = p.calibration ?? {};
  const stale = state === 'provisional' && !p.ability?.provisional;
  const out: Calibrations = stale
    ? {
        ...(c.useZurich ? { useZurich: true } : {}),
        ...(c.testsAfter ? { testsAfter: c.testsAfter } : {}),
      }
    : { ...c };
  if (state === 'measured') return out;
  for (const kind of ['short', 'long'] as const) {
    const test = testEffort(p, kind, now);
    if (test && test.watts > (out[kind]?.watts ?? 0)) out[kind] = test;
  }
  return out;
}

/** What a counted calibration race did (FR-28.2) */
export interface CalibrationOutcome {
  /** Threshold power now, W; absent while the other race is missing or the two do not fit */
  now?: number;
  /** Threshold power before this race, when there was one */
  was?: number;
  /** This race completed a measurement */
  measured?: boolean;
  /** An earlier, stronger effort of this race stands */
  kept?: number;
  /** Why the two races give no measurement */
  problem?: string;
}

export const emptyProfile = (): PowerProfile => ({ efforts: [] });

export const isoDate = (d: Date | string | number): string =>
  new Date(d).toISOString().slice(0, 10);

/** Value in range, else a message for the field */
export function checkLimit(kind: keyof typeof LIMITS, v: number): string | undefined {
  const { min, max } = LIMITS[kind];
  const unit = kind === 'wprime' ? 'kJ' : 'W';
  if (!Number.isFinite(v)) return 'Enter a number.';
  if (v < min || v > max) return `Must be from ${min} to ${max} ${unit}.`;
  return undefined;
}

// ---- FTP without a test (FR-13.11) ----

export const FITNESS_LEVELS = [
  { id: 'new', label: 'New to cycling', wkg: 1.5 },
  { id: 'casual', label: 'Casual rider', wkg: 2.0 },
  { id: 'regular', label: 'Regular rider', wkg: 2.5 },
  { id: 'fit', label: 'Fit rider', wkg: 3.0 },
  { id: 'club', label: 'Very fit, club racer', wkg: 3.5 },
  { id: 'racer', label: 'Competitive racer', wkg: 4.0 },
] as const;

/** W per kg times the rider's mass, rounded to 5 W */
export const ftpFromLevel = (wkg: number, massKg: number): number =>
  Math.round((wkg * massKg) / 5) * 5;

/**
 * After a ride: 95 % of the best 20 min average, offered while there is no threshold power
 * (FR-13.11); once there is one, rides raise it by themselves (FR-28.3)
 */
export function thresholdOfferFromRide(power: readonly (number | undefined)[]): number | undefined {
  if (power.filter((p) => p !== undefined).length < 1200) return undefined;
  const best = bestAverage(power, 1200);
  if (best === undefined) return undefined;
  const offer = Math.round(best * 0.95);
  if (offer < LIMITS.threshold.min || offer > LIMITS.threshold.max) return undefined;
  return offer;
}

/** The best average over 60 s, and the FTP estimate of 75 % of it (FR-13.12) */
export function rampEstimate(
  power: readonly (number | undefined)[],
  seconds: number,
): { best60?: number; estimate?: number } {
  const best = bestAverage(power, 60);
  if (best === undefined) return {};
  const shown = Math.round(best);
  return { best60: shown, estimate: seconds >= 120 ? Math.round(shown * 0.75) : undefined };
}

// ---- the CP series (FR-13.13) ----

export type Band = 'short' | 'medium' | 'long';
export const BANDS: readonly Band[] = ['short', 'medium', 'long'];
/** The classic protocol */
export const BAND_MINUTES: Record<Band, number> = { short: 3, medium: 7, long: 12 };
const BAND_LABEL: Record<Band, string> = { short: 'short', medium: 'medium', long: 'long' };
export const bandLabel = (b: Band): string => BAND_LABEL[b];
/** Which band missing efforts are asked for first */
const NEXT_ORDER: readonly Band[] = ['short', 'long', 'medium'];

export function bandOf(seconds: number): Band | undefined {
  const m = seconds / 60;
  if (m >= 2 && m < 5) return 'short';
  if (m >= 5 && m < 10) return 'medium';
  if (m >= 10 && m <= 20) return 'long';
  return undefined;
}

export const effortLabel = (e: Pick<CpEffort, 'seconds'>): string =>
  `${Math.round((e.seconds / 60) * 10) / 10} min`;

export interface SeriesState {
  /** The newest effort of each band, valid or not */
  newest: Partial<Record<Band, CpEffort>>;
  /** The efforts that count: the newest of each band, not expired */
  used: Partial<Record<Band, CpEffort>>;
  expired: Band[];
  missing: Band[];
}

const atMs = (e: CpEffort) => new Date(e.at).getTime();

export function seriesState(efforts: readonly CpEffort[]): SeriesState {
  const newest: SeriesState['newest'] = {};
  efforts.forEach((e) => {
    const b = bandOf(e.seconds);
    if (!b) return;
    const cur = newest[b];
    if (!cur || atMs(e) >= atMs(cur)) newest[b] = e;
  });
  const all = Object.values(newest);
  const top = Math.max(-Infinity, ...all.map(atMs));
  const used: SeriesState['used'] = {};
  const expired: Band[] = [];
  for (const b of BANDS) {
    const e = newest[b];
    if (!e) continue;
    if (top - atMs(e) > EXPIRY_DAYS * DAY_MS) expired.push(b);
    else used[b] = e;
  }
  return { newest, used, expired, missing: BANDS.filter((b) => !used[b]) };
}

export type Estimate =
  | { ok: true; cp: number; wprime: number; complete: boolean; efforts: CpEffort[] }
  | { ok: false; reason: 'not-enough' | 'order' | 'limits'; message: string; redo?: CpEffort };

/** Work against time is a straight line: slope CP, intercept W′ (least squares for three) */
export function fitCp(points: readonly { seconds: number; watts: number }[]) {
  const n = points.length;
  const xs = points.map((p) => p.seconds);
  const ys = points.map((p) => p.seconds * p.watts);
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
  const sxy = xs.reduce((a, x, i) => a + (x - mx) * (ys[i]! - my), 0);
  const cp = sxy / sxx;
  return { cp, wprimeJ: my - cp * mx };
}

export function estimateCp(efforts: readonly CpEffort[]): Estimate {
  const st = seriesState(efforts);
  const have = BANDS.map((b) => st.used[b]).filter((e): e is CpEffort => !!e);
  const { short, long, medium } = st.used;
  if (!short || !long) {
    return {
      ok: false,
      reason: 'not-enough',
      message: `A short (2 to 4 min) and a long (10 to 20 min) effort are needed${st.expired.length ? '; an older one has expired' : ''}.`,
    };
  }
  const ordered = [...have].sort((a, b) => a.seconds - b.seconds);
  for (let i = 1; i < ordered.length; i++) {
    const a = ordered[i - 1]!;
    const b = ordered[i]!;
    if (b.watts >= a.watts) {
      return {
        ok: false,
        reason: 'order',
        redo: a,
        message: `The ${effortLabel(a)} effort (${a.watts} W) was not harder than the ${effortLabel(b)} effort (${b.watts} W), so it was probably not maximal. Redo the ${effortLabel(a)} effort.`,
      };
    }
  }
  const { cp, wprimeJ } = fitCp(ordered);
  const wprime = Math.round(wprimeJ / 100) / 10;
  const cpR = Math.round(cp);
  if (
    cpR < LIMITS.threshold.min ||
    cpR > LIMITS.threshold.max ||
    wprime < LIMITS.wprime.min ||
    wprime > LIMITS.wprime.max
  ) {
    return {
      ok: false,
      reason: 'limits',
      message: `The efforts give a threshold power of ${cpR} W and W′ ${wprime} kJ, which is outside what is plausible (threshold power ${LIMITS.threshold.min} to ${LIMITS.threshold.max} W, W′ ${LIMITS.wprime.min} to ${LIMITS.wprime.max} kJ). Check that every effort was maximal and evenly paced.`,
    };
  }
  return { ok: true, cp: cpR, wprime, complete: !!medium, efforts: ordered };
}

/** The length in minutes the CP test should be pre-filled with (FR-13.13) */
export function nextEffortMinutes(efforts: readonly CpEffort[]): number {
  const st = seriesState(efforts);
  for (const b of NEXT_ORDER) if (!st.used[b]) return BAND_MINUTES[b];
  const oldest = BANDS.map((b) => st.used[b]!).sort((a, b) => atMs(a) - atMs(b))[0]!;
  return BAND_MINUTES[bandOf(oldest.seconds)!];
}

/** An effort of the series ridden in the last 24 hours */
export function recentEffort(efforts: readonly CpEffort[], now: number): CpEffort | undefined {
  return efforts.find((e) => now - atMs(e) < RECENT_EFFORT_H * 3_600_000 && now >= atMs(e));
}

/** The band is already done, so a new effort replaces that one (FR-13.13) */
export function replacedBy(efforts: readonly CpEffort[], minutes: number): CpEffort | undefined {
  const b = bandOf(minutes * 60);
  return b ? seriesState(efforts).used[b] : undefined;
}

/** Why an effort does not count, or undefined when it does (FR-13.13 Checks) */
export function checkEffort(
  power: readonly (number | undefined)[],
  plannedSeconds: number,
  seconds: number,
): string | undefined {
  if (seconds < plannedSeconds) {
    return `The effort was stopped after ${fmtMin(seconds)} of ${fmtMin(plannedSeconds)}. Only a full-length effort counts, so nothing was stored.`;
  }
  const readings = power.filter((p) => p !== undefined).length;
  if (readings < 0.9 * seconds) {
    return 'The trainer sent power for less than 90 % of the effort, so nothing was stored.';
  }
  return undefined;
}
const fmtMin = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/** Work out the effort from the samples of the step: whole seconds with readings count */
export function averagePower(power: readonly (number | undefined)[]): number | undefined {
  const r = power.filter((p): p is number => p !== undefined);
  return r.length ? r.reduce((a, b) => a + b, 0) / r.length : undefined;
}

// ---- pre-filling parameters (FR-13.10) ----

export interface PrefillContext {
  profile: PowerProfile;
  /** Values last used for this workout */
  lastUsed?: ParamValues;
}

const roundToStep = (p: ParamDef, v: number) => {
  const r = p.min + Math.round((v - p.min) / p.step) * p.step;
  // avoid 0.30000000000000004
  return Math.min(p.max, Math.max(p.min, Math.round(r * 1e6) / 1e6));
};

/** Profile (times scale), else the value last used, else the file's default */
export function prefillValues(params: readonly ParamDef[], ctx: PrefillContext): ParamValues {
  const out: ParamValues = {};
  for (const p of params) {
    let v: number | undefined;
    if (p.source === 'ftp' || p.source === 'cp') v = threshold(ctx.profile);
    else if (p.source === 'wprime') v = wprimeKj(ctx.profile);
    else if (p.source === 'cpNextEffort') v = nextEffortMinutes(ctx.profile.efforts);
    if (v !== undefined && p.source !== 'cpNextEffort') v *= p.scale ?? 1;
    if (v === undefined) {
      const saved = ctx.lastUsed?.[p.id];
      v = typeof saved === 'number' && Number.isFinite(saved) ? saved : p.default;
    }
    out[p.id] = p.source ? roundToStep(p, v) : v;
  }
  return out;
}

export interface SourceNote {
  text: string;
  /** No value in the profile: the file's example value is used */
  missing: boolean;
  /** Offer a link to the Power profile */
  link: boolean;
}

/** What to show next to a pre-filled field (FR-13.10) */
export function sourceNote(
  source: NonNullable<ParamDef['source']>,
  profile: PowerProfile,
  now: Date = new Date(),
): SourceNote {
  if (source === 'cpNextEffort') {
    return { text: 'the next effort of your test series', missing: false, link: true };
  }
  const name = source === 'wprime' ? 'W′' : 'threshold power';
  const a = profile.ability;
  if (!a) return { text: `no ${name} set, easy example value`, missing: true, link: true };
  const label = `your ${name}`;
  if (a.measured) return { text: `${label}, measured`, missing: false, link: false };
  if (a.source === 'estimated')
    return { text: `${label}, rough estimate`, missing: false, link: false };
  const old = now.getTime() - new Date(a.date).getTime() > RETEST_DAYS * DAY_MS;
  return {
    text: `${label}, ${describeValue(a)}${old ? ', consider retesting' : ''}`,
    missing: false,
    link: false,
  };
}

export const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const dayLabel = (iso: string) => {
  const d = new Date(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};

/** "tested 12 Oct", "entered 3 Jan", or "rough estimate" */
export function describeValue(v: { source: ValueSource; date: string }): string {
  return v.source === 'estimated' ? 'rough estimate' : `${v.source} ${dayLabel(v.date)}`;
}

const STATE_NAME: Record<AbilityState, string> = {
  none: 'Not measured',
  entered: 'entered',
  measured: 'measured',
  provisional: 'provisional',
};

/** "232 W · measured", or "Not measured" */
export function abilityLabel(p: PowerProfile, now = Date.now()): string {
  const w = threshold(p, now);
  const state = STATE_NAME[stateOf(p.ability, now)];
  return w === undefined ? state : `${w} W · ${state}`;
}

// ---- storage ----

const KEY = 'trainer-app.profile';
const KEY_OLD_FTP = 'trainer-app.ftp';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** A number with its source, as FTP, CP, and W′ were stored before FR-28 */
interface OldValue {
  value: number;
  source: ValueSource;
  date: string;
}

const SOURCES: readonly string[] = ['tested', 'entered', 'estimated'];

const isOld = (v: unknown, kind: keyof typeof LIMITS): v is OldValue => {
  const x = v as OldValue | null;
  return (
    !!x &&
    typeof x.value === 'number' &&
    checkLimit(kind, x.value) === undefined &&
    SOURCES.includes(x.source) &&
    typeof x.date === 'string'
  );
};
const isTime = (t: unknown) => typeof t === 'string' && Number.isFinite(Date.parse(t));
const isAbility = (v: unknown): v is Ability => {
  const x = v as Ability | null;
  return (
    !!x &&
    Number.isFinite(x.cp) &&
    Number.isFinite(x.wprime) &&
    x.cp >= LIMITS.threshold.min &&
    x.cp <= LIMITS.threshold.max &&
    x.wprime >= LIMITS.wprime.min &&
    x.wprime <= LIMITS.wprime.max &&
    typeof x.measured === 'boolean' &&
    SOURCES.includes(x.source) &&
    typeof x.date === 'string' &&
    isTime(x.confirmedAt) &&
    (x.lastRideAt === undefined || isTime(x.lastRideAt))
  );
};
const isCalibrationEffort = (v: unknown): v is CalibrationEffort => {
  const x = v as CalibrationEffort | null;
  return (
    !!x &&
    Number.isFinite(x.seconds) &&
    x.seconds > 0 &&
    Number.isFinite(x.watts) &&
    typeof x.course === 'string' &&
    isTime(x.at)
  );
};

/** An entered ability from the old values: the CP, else the FTP (FR-28 "Entered value") */
function takeOver(cp: unknown, ftp: unknown, wprime: unknown): Ability | undefined {
  const v = isOld(cp, 'threshold') ? cp : isOld(ftp, 'threshold') ? ftp : undefined;
  if (!v) return undefined;
  return {
    cp: v.value,
    wprime: isOld(wprime, 'wprime') ? wprime.value : DEFAULT_WPRIME_KJ,
    measured: false,
    source: v.source,
    date: v.date,
    confirmedAt: isTime(v.date) ? new Date(v.date).toISOString() : new Date(0).toISOString(),
  };
}

const isEffort = (e: unknown): e is CpEffort => {
  const x = e as CpEffort | null;
  return (
    !!x &&
    typeof x.id === 'string' &&
    Number.isFinite(x.seconds) &&
    Number.isFinite(x.watts) &&
    typeof x.at === 'string' &&
    Number.isFinite(new Date(x.at).getTime())
  );
};

/** Parse what is stored, dropping what is not valid. Older FTP and CP values are taken over. */
export function readProfile(storage: Store): PowerProfile {
  const out = emptyProfile();
  let raw: (Partial<PowerProfile> & { ftp?: unknown; cp?: unknown; wprime?: unknown }) | null;
  try {
    raw = JSON.parse(storage.getItem(KEY) ?? 'null');
  } catch {
    raw = null;
  }
  if (raw) {
    const ability = isAbility(raw.ability) ? raw.ability : takeOver(raw.cp, raw.ftp, raw.wprime);
    if (ability) out.ability = ability;
    const c = raw.calibration;
    if (c) {
      out.calibration = {
        ...(isCalibrationEffort(c.short) ? { short: c.short } : {}),
        ...(isCalibrationEffort(c.long) ? { long: c.long } : {}),
        ...(c.useZurich === true ? { useZurich: true } : {}),
        ...(isTime(c.testsAfter) ? { testsAfter: c.testsAfter } : {}),
      };
    }
    if (typeof raw.told === 'number') out.told = raw.told;
    if (Array.isArray(raw.efforts)) out.efforts = raw.efforts.filter(isEffort);
    return out;
  }
  try {
    const old = JSON.parse(storage.getItem(KEY_OLD_FTP) ?? 'null') as {
      watts?: number;
      testedAt?: string;
    } | null;
    if (old) {
      const ftp = {
        value: old.watts,
        source: 'tested',
        date: typeof old.testedAt === 'string' ? old.testedAt.slice(0, 10) : isoDate(new Date()),
      };
      const ability = takeOver(undefined, ftp, undefined);
      if (ability) out.ability = ability;
    }
  } catch {
    // nothing to migrate
  }
  return out;
}

/** The profile on the device, with change notification */
export class ProfileStore {
  private data: PowerProfile;
  private listeners = new Set<() => void>();
  private nextId = 1;

  constructor(
    private storage: Store = localStorage,
    private now: () => Date = () => new Date(),
  ) {
    this.data = readProfile(storage);
  }

  get profile(): PowerProfile {
    return this.data;
  }

  /** Threshold power now, W */
  get threshold(): number | undefined {
    return threshold(this.data, this.now().getTime());
  }

  get state(): AbilityState {
    return stateOf(this.data.ability, this.now().getTime());
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private commit(): void {
    this.data = { ...this.data };
    try {
      this.storage.setItem(KEY, JSON.stringify(this.data));
    } catch {
      // storage full or blocked: the values stay for this session
    }
    this.listeners.forEach((f) => f());
  }

  private setAbility(a: Ability | undefined): void {
    if (a) this.data.ability = a;
    else delete this.data.ability;
    const w = this.threshold;
    if (w === undefined) delete this.data.told;
    else this.data.told = w;
  }

  /**
   * A starting point from the rider or a test. Returns an error text when it cannot be set: a
   * measured value is not edited (FR-28 "Entered value").
   */
  enter(watts: number, source: ValueSource, wprime?: number): string | undefined {
    const err =
      checkLimit('threshold', watts) ??
      (wprime === undefined ? undefined : checkLimit('wprime', wprime));
    if (err) return err;
    if (this.data.ability?.measured) return 'A measured threshold power cannot be edited.';
    const now = this.now();
    this.setAbility({
      cp: watts,
      wprime: wprime ?? this.data.ability?.wprime ?? DEFAULT_WPRIME_KJ,
      measured: false,
      source,
      date: isoDate(now),
      confirmedAt: now.toISOString(),
    });
    this.commit();
    return undefined;
  }

  /** Forget an entered value */
  clearEntered(): void {
    if (this.data.ability?.measured) return;
    this.setAbility(undefined);
    this.commit();
  }

  /** Before anything changes an ability that turned provisional: note it, drop the old efforts */
  private settleProvisional(at: number): void {
    const a = this.data.ability;
    if (!a || a.provisional || stateOf(a, at) !== 'provisional') return;
    this.data.calibration = currentCalibration(this.data, at);
    this.data.ability = { ...a, provisional: true };
  }

  /** After a recorded ride: raise, confirm, and remember when it was (FR-28.3, FR-28.4) */
  recordRide(
    power: readonly (number | undefined)[],
    at: number,
    extra: readonly Effort[] = [],
  ): void {
    this.settleProvisional(at);
    const a = this.data.ability;
    if (!a || !power.length) return;
    this.setAbility(withRide(a, power, at, extra));
    this.commit();
  }

  /** A calibration race that counted: measure, or raise what is measured (FR-28.2) */
  addCalibration(kind: RaceKind, effort: CalibrationEffort): CalibrationOutcome {
    const at = Date.parse(effort.at);
    this.settleProvisional(at);
    const before = threshold(this.data, at);
    const was = before === undefined ? {} : { was: before };
    const calibration = currentCalibration(this.data, at);
    const earlier = calibration[kind];
    const kept = earlier && earlier.watts >= effort.watts ? { kept: earlier.watts } : {};
    if (!('kept' in kept)) calibration[kind] = effort;
    this.data.calibration = calibration;
    const a = this.data.ability;
    if (a && stateOf(a, at) === 'measured') {
      this.setAbility(withEfforts(a, [effort], at));
      this.commit();
      return { ...was, now: threshold(this.data, at), ...kept };
    }
    const { short, long } = calibration;
    if (!short || !long) {
      this.commit();
      return { ...was, ...kept };
    }
    const fit = fitAbility(short, long);
    if (!fit.ok) {
      // an implausible pair would block every weaker, honest repeat
      if (fit.reason === 'limits') {
        this.data.calibration = {
          ...(calibration.useZurich ? { useZurich: true } : {}),
          testsAfter: effort.at,
        };
      }
      this.commit();
      return { ...was, ...kept, problem: fit.message };
    }
    this.setAbility(measuredAbility(fit, at));
    this.commit();
    return { ...was, now: threshold(this.data, at), measured: true, ...kept };
  }

  /**
   * A rider who has ridden a short and a long test needs no race (FR-28.2): measure from those.
   * Returns the threshold power when it did.
   */
  measureFromTests(): { now: number } | undefined {
    const at = this.now().getTime();
    const state = stateOf(this.data.ability, at);
    if (state === 'measured') return undefined;
    const { short, long } = currentCalibration(this.data, at);
    // two races were already tried when they were ridden
    if (!short || !long || (short.course !== FROM_TEST && long.course !== FROM_TEST)) {
      return undefined;
    }
    const fit = fitAbility(short, long);
    if (!fit.ok) return undefined;
    this.data.calibration = { ...currentCalibration(this.data, at), short, long };
    // the decline counts from the day of the efforts, not from today
    const ridden = Math.max(Date.parse(short.at), Date.parse(long.at));
    this.setAbility(measuredAbility(fit, ridden));
    this.commit();
    return { now: this.threshold! };
  }

  useZurich(): void {
    this.data.calibration = { ...this.data.calibration, useZurich: true };
    this.commit();
  }

  /** The message for a threshold power that declined since the rider last saw it, once */
  takeDecline(): { was: number; now: number } | undefined {
    const was = this.data.told;
    const now = this.threshold;
    if (was === undefined || now === undefined || now >= was) return undefined;
    this.data.told = now;
    this.commit();
    return { was, now };
  }

  addEffort(e: Omit<CpEffort, 'id'>): CpEffort {
    const id = `${Date.parse(e.at) || Date.now()}-${this.nextId++}-${Math.round(Math.random() * 1e6)}`;
    const effort = { ...e, id };
    this.data.efforts = [...this.data.efforts, effort];
    this.commit();
    return effort;
  }

  removeEffort(id: string): void {
    this.data.efforts = this.data.efforts.filter((e) => e.id !== id);
    this.commit();
  }

  /** "Start the series again" */
  clearEfforts(): void {
    this.data.efforts = [];
    this.commit();
  }
}
