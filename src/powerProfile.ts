/**
 * The rider's power profile (FR-13.8 to FR-13.13): FTP, critical power, W′, and the efforts of the
 * critical power test series. Pure functions on plain data, plus a small store on top of
 * localStorage at the end.
 */
import type { ParamDef, ParamValues } from './workout';

export const LIMITS = {
  ftp: { min: 40, max: 600 },
  cp: { min: 40, max: 600 },
  /** kJ */
  wprime: { min: 2, max: 50 },
} as const;

export const DAY_MS = 86_400_000;
/** An effort older than this, compared with the newest effort, no longer counts (FR-13.13) */
export const EXPIRY_DAYS = 42;
/** A tested or entered number older than this gets a "consider retesting" (FR-13.10) */
export const RETEST_DAYS = 56;
export const RECENT_EFFORT_H = 24;

export type ValueSource = 'tested' | 'entered' | 'estimated';

export interface ProfileValue {
  value: number;
  source: ValueSource;
  /** ISO date, YYYY-MM-DD */
  date: string;
}

export interface CpEffort {
  id: string;
  seconds: number;
  /** Average power, W */
  watts: number;
  /** ISO time of the effort */
  at: string;
  source: 'ride' | 'entered';
}

export interface PowerProfile {
  ftp?: ProfileValue;
  cp?: ProfileValue;
  /** kJ */
  wprime?: ProfileValue;
  efforts: CpEffort[];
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

/** After a ride: 95 % of the best 20 min average, when it beats the current FTP (FR-13.11) */
export function ftpOfferFromRide(
  power: readonly (number | undefined)[],
  current: number | undefined,
): number | undefined {
  if (power.filter((p) => p !== undefined).length < 1200) return undefined;
  const best = bestAverage(power, 1200);
  if (best === undefined) return undefined;
  const offer = Math.round(best * 0.95);
  if (offer < LIMITS.ftp.min || offer > LIMITS.ftp.max) return undefined;
  return current === undefined || offer > current ? offer : undefined;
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
    cpR < LIMITS.cp.min ||
    cpR > LIMITS.cp.max ||
    wprime < LIMITS.wprime.min ||
    wprime > LIMITS.wprime.max
  ) {
    return {
      ok: false,
      reason: 'limits',
      message: `The efforts give CP ${cpR} W and W′ ${wprime} kJ, which is outside what is plausible (CP ${LIMITS.cp.min} to ${LIMITS.cp.max} W, W′ ${LIMITS.wprime.min} to ${LIMITS.wprime.max} kJ). Check that every effort was maximal and evenly paced.`,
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
    if (p.source === 'ftp') v = ctx.profile.ftp?.value;
    else if (p.source === 'cp') v = ctx.profile.cp?.value;
    else if (p.source === 'wprime') v = ctx.profile.wprime?.value;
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

const NAME = { ftp: 'FTP', cp: 'critical power', wprime: 'W′' } as const;

/** What to show next to a pre-filled field (FR-13.10) */
export function sourceNote(
  source: NonNullable<ParamDef['source']>,
  profile: PowerProfile,
  now: Date = new Date(),
): SourceNote {
  if (source === 'cpNextEffort') {
    return { text: 'the next effort of your critical power series', missing: false, link: true };
  }
  const v = profile[source];
  if (!v) {
    return {
      text: `no ${source === 'ftp' ? 'FTP' : NAME[source]} set, easy example value`,
      missing: true,
      link: true,
    };
  }
  const label = `your ${NAME[source]}`;
  if (v.source === 'estimated')
    return { text: `${label}, rough estimate`, missing: false, link: false };
  const d = new Date(v.date);
  const when = `${v.source} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  const old = now.getTime() - d.getTime() > RETEST_DAYS * DAY_MS;
  return {
    text: `${label}, ${when}${old ? ', consider retesting' : ''}`,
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

/** "tested 12 Oct", "entered 3 Jan", or "rough estimate" */
export function describeValue(v: ProfileValue): string {
  if (v.source === 'estimated') return 'rough estimate';
  const d = new Date(v.date);
  return `${v.source} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

// ---- storage ----

const KEY = 'trainer-app.profile';
const KEY_OLD_FTP = 'trainer-app.ftp';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const isValue = (v: unknown, kind: keyof typeof LIMITS): v is ProfileValue => {
  const x = v as ProfileValue | null;
  return (
    !!x &&
    typeof x.value === 'number' &&
    checkLimit(kind, x.value) === undefined &&
    ['tested', 'entered', 'estimated'].includes(x.source) &&
    typeof x.date === 'string'
  );
};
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

/** Parse what is stored, dropping what is not valid. The old FTP key is read as a tested FTP. */
export function readProfile(storage: Store): PowerProfile {
  const out = emptyProfile();
  let raw: Partial<PowerProfile> | null;
  try {
    raw = JSON.parse(storage.getItem(KEY) ?? 'null');
  } catch {
    raw = null;
  }
  if (raw) {
    if (isValue(raw.ftp, 'ftp')) out.ftp = raw.ftp;
    if (isValue(raw.cp, 'cp')) out.cp = raw.cp;
    if (isValue(raw.wprime, 'wprime')) out.wprime = raw.wprime;
    if (Array.isArray(raw.efforts)) out.efforts = raw.efforts.filter(isEffort);
    return out;
  }
  try {
    const old = JSON.parse(storage.getItem(KEY_OLD_FTP) ?? 'null') as {
      watts?: number;
      testedAt?: string;
    } | null;
    if (old && typeof old.watts === 'number' && checkLimit('ftp', old.watts) === undefined) {
      out.ftp = {
        value: old.watts,
        source: 'tested',
        date: typeof old.testedAt === 'string' ? old.testedAt.slice(0, 10) : isoDate(new Date()),
      };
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

  /** Returns an error text when the value is outside the limits */
  set(
    kind: 'ftp' | 'cp' | 'wprime',
    value: number,
    source: ValueSource,
    date?: string,
  ): string | undefined {
    const err = checkLimit(kind, value);
    if (err) return err;
    this.data[kind] = { value, source, date: date ?? isoDate(this.now()) };
    this.commit();
    return undefined;
  }

  clear(kind: 'ftp' | 'cp' | 'wprime'): void {
    delete this.data[kind];
    this.commit();
  }

  /** Both numbers of a critical power estimate at once */
  setCp(cp: number, wprime: number, source: ValueSource): void {
    const date = isoDate(this.now());
    this.data.cp = { value: cp, source, date };
    this.data.wprime = { value: wprime, source, date };
    this.commit();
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
