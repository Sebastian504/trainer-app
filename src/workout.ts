/**
 * Structured workouts (FR-10.1): parsing, validation, parameter resolution, expansion into
 * flat steps, and the position in a workout from timer seconds and skips. Pure, no I/O.
 */

export const MAX_SEGMENT_S = 21_600;
export const MAX_TOTAL_S = 21_600;
export const MAX_WATTS = 2000;
export const MAX_COUNT = 99;
export const MAX_PARAMS = 8;
export const GRADIENT_PCT_MIN = -5;
export const GRADIENT_PCT_MAX = 15;

// ---- definition (what the file says) ----

export interface ParamRef {
  param: string;
  factor?: number;
}
/** A whole number, or a reference to a parameter */
export type NumOrRef = number | ParamRef;

/** Where a parameter's pre-filled value comes from (FR-13.10) */
export const PARAM_SOURCES = ['ftp', 'cp', 'wprime', 'cpNextEffort'] as const;
export type ParamSource = (typeof PARAM_SOURCES)[number];

export interface ParamDef {
  id: string;
  label: string;
  unit?: string;
  default: number;
  min: number;
  max: number;
  step: number;
  source?: ParamSource;
  /** With source ftp, cp, or wprime: the pre-filled value is the profile value times this */
  scale?: number;
}

/** The workout types, in display order (Workout types) */
export const CATEGORIES = [
  { id: 'test', label: 'Test' },
  { id: 'recovery', label: 'Recovery' },
  { id: 'endurance', label: 'Endurance' },
  { id: 'tempo', label: 'Tempo and sweet spot' },
  { id: 'threshold', label: 'Threshold' },
  { id: 'vo2max', label: 'VO2max' },
  { id: 'sprint', label: 'Sprint' },
  { id: 'strength', label: 'Strength and climbing' },
] as const;
export type Category = (typeof CATEGORIES)[number]['id'];
export const isCategory = (v: unknown): v is Category => CATEGORIES.some((c) => c.id === v);

export const MAX_NOTE_CHARS = 120;
export const CP_EFFORT_MIN_S = 120;
export const CP_EFFORT_MAX_S = 1200;

export type Control = 'erg' | 'sim';

export interface SteadyDef {
  type: 'steady';
  name?: string;
  note?: string;
  seconds: NumOrRef;
  watts: NumOrRef;
  control: Control;
  /** percent, used when control is sim */
  gradient?: number;
}
export interface FreeDef {
  type: 'free';
  name?: string;
  note?: string;
  seconds: NumOrRef;
  /** percent */
  gradient?: number;
}
export interface MaxDef {
  type: 'max';
  name?: string;
  note?: string;
  seconds: NumOrRef;
  gradient?: number;
  ftpEstimate?: boolean;
  cpEffort?: boolean;
}
export interface RampDef {
  type: 'ramp';
  name?: string;
  note?: string;
  seconds: NumOrRef;
  from: NumOrRef;
  /** Exactly one of `to` and `perMinute` */
  to?: NumOrRef;
  perMinute?: NumOrRef;
  control: Control;
  ftpEstimate?: boolean;
}
export type InnerDef = SteadyDef | FreeDef | MaxDef | RampDef;
export interface RepeatDef {
  type: 'repeat';
  count: NumOrRef;
  segments: InnerDef[];
}
export type SegmentDef = InnerDef | RepeatDef;

export interface WorkoutDef {
  name: string;
  description?: string;
  /** Absent when the file has none or one this app does not know */
  category?: Category;
  parameters: ParamDef[];
  segments: SegmentDef[];
}

// ---- resolved (no parameters left) ----

export interface ResolvedInner {
  type: 'steady' | 'free' | 'max' | 'ramp';
  name?: string;
  note?: string;
  seconds: number;
  /** steady: the target; ramp: the start */
  watts?: number;
  /** ramp: the end */
  to?: number;
  control?: Control;
  gradient?: number;
  ftpEstimate?: boolean;
  cpEffort?: boolean;
}
export type ResolvedSegment =
  ResolvedInner | { type: 'repeat'; count: number; segments: ResolvedInner[] };

export interface ResolvedWorkout {
  name: string;
  description?: string;
  category?: Category;
  segments: ResolvedSegment[];
}

export interface Step {
  index: number;
  /** Planned start within the workout, seconds */
  start: number;
  seconds: number;
  kind: 'steady' | 'free' | 'max' | 'ramp';
  control: Control;
  name: string;
  note?: string;
  /** The target; for a ramp, the start */
  watts?: number;
  /** Ramp only: the target at the end */
  rampTo?: number;
  /** percent */
  gradient?: number;
  ftpEstimate?: boolean;
  cpEffort?: boolean;
  /** Iteration of a repeat, 1-based */
  round?: { n: number; of: number };
}

export type ParamValues = Record<string, number>;

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

// ---- parsing ----

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const ID_RE = /^[a-z][a-z0-9_]*$/;

// Parameter ids referenced so far in the current parse
let usedRefs = new Set<string>();
// cpEffort steps found so far in the current parse
let cpEfforts = 0;

class Problem extends Error {}
const bad = (path: string, msg: string): never => {
  throw new Problem(`${path}: ${msg}`);
};

/** Parse JSON text or an already-parsed value, and validate it (FR-10 Validation). */
export function parseWorkout(input: unknown): Result<WorkoutDef> {
  let raw = input;
  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input);
    } catch (e) {
      return fail(`Not valid JSON: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  try {
    const def = parseDef(raw);
    checkDef(def);
    return { ok: true, value: def };
  } catch (e) {
    if (e instanceof Problem) return fail(e.message);
    throw e;
  }
}

function parseDef(raw: unknown): WorkoutDef {
  usedRefs = new Set();
  cpEfforts = 0;
  if (!isObj(raw)) return bad('workout', 'must be an object');
  if (typeof raw.name !== 'string' || !raw.name.trim()) bad('name', 'must be a non-empty text');
  if (raw.description !== undefined && typeof raw.description !== 'string') {
    bad('description', 'must be text');
  }
  const params = raw.parameters ?? [];
  if (!Array.isArray(params)) bad('parameters', 'must be a list');
  if ((params as unknown[]).length > MAX_PARAMS) {
    bad('parameters', `at most ${MAX_PARAMS} parameters`);
  }
  const parameters = (params as unknown[]).map((p, i) => parseParam(p, i));
  const seen = new Set<string>();
  parameters.forEach((p, i) => {
    if (seen.has(p.id)) bad(`parameters[${i}].id`, `"${p.id}" is declared twice`);
    seen.add(p.id);
  });
  if (!Array.isArray(raw.segments) || raw.segments.length === 0) {
    bad('segments', 'must be a list with at least one segment');
  }
  const segments = (raw.segments as unknown[]).map((s, i) =>
    parseSegment(s, `segments[${i}]`, true, seen),
  );
  parameters.forEach((p, i) => {
    if (!usedRefs.has(p.id)) bad(`parameters[${i}]`, `"${p.id}" is never used`);
  });
  return {
    name: (raw.name as string).trim(),
    ...(typeof raw.description === 'string' ? { description: raw.description } : {}),
    ...(isCategory(raw.category) ? { category: raw.category } : {}),
    parameters,
    segments,
  };
}

function parseParam(p: unknown, i: number): ParamDef {
  const at = `parameters[${i}]`;
  if (!isObj(p)) return bad(at, 'must be an object');
  if (typeof p.id !== 'string' || !ID_RE.test(p.id)) {
    bad(`${at}.id`, 'must be lower-case letters, digits and _, starting with a letter');
  }
  if (typeof p.label !== 'string' || !p.label.trim())
    bad(`${at}.label`, 'must be a non-empty text');
  if (p.unit !== undefined && typeof p.unit !== 'string') bad(`${at}.unit`, 'must be text');
  for (const k of ['default', 'min', 'max'] as const) {
    if (!isNum(p[k])) bad(`${at}.${k}`, 'must be a number');
  }
  const step = p.step ?? 1;
  if (!isNum(step) || step <= 0) bad(`${at}.step`, 'must be a number greater than 0');
  const d = p.default as number;
  const min = p.min as number;
  const max = p.max as number;
  if (!(min <= d && d <= max)) bad(at, 'needs min ≤ default ≤ max');
  if (p.source !== undefined && !PARAM_SOURCES.includes(p.source as ParamSource)) {
    bad(`${at}.source`, `must be one of ${PARAM_SOURCES.map((x) => `"${x}"`).join(', ')}`);
  }
  if (p.scale !== undefined) {
    if (p.source === undefined || p.source === 'cpNextEffort') {
      bad(`${at}.scale`, 'is only allowed with source "ftp", "cp", or "wprime"');
    }
    if (!isNum(p.scale) || p.scale <= 0) bad(`${at}.scale`, 'must be a number greater than 0');
  }
  return {
    id: p.id as string,
    label: (p.label as string).trim(),
    ...(typeof p.unit === 'string' ? { unit: p.unit } : {}),
    default: d,
    min,
    max,
    step: step as number,
    ...(p.source !== undefined ? { source: p.source as ParamSource } : {}),
    ...(p.scale !== undefined ? { scale: p.scale as number } : {}),
  };
}

function parseNum(v: unknown, path: string, params: Set<string>, used: Set<string>): NumOrRef {
  if (isNum(v)) return v;
  if (isObj(v) && typeof v.param === 'string') {
    if (!params.has(v.param)) bad(path, `"${v.param}" is not a declared parameter`);
    if (v.factor !== undefined && (!isNum(v.factor) || v.factor <= 0)) {
      bad(`${path}.factor`, 'must be a number greater than 0');
    }
    used.add(v.param);
    return { param: v.param, ...(v.factor !== undefined ? { factor: v.factor as number } : {}) };
  }
  return bad(path, 'must be a whole number or { "param": "id" }');
}

function parseSegment(s: unknown, at: string, top: boolean, params: Set<string>): SegmentDef {
  if (!isObj(s)) return bad(at, 'must be an object');
  const num = (k: string) => parseNum(s[k], `${at}.${k}`, params, usedRefs);
  const name = s.name;
  if (name !== undefined && typeof name !== 'string') bad(`${at}.name`, 'must be text');
  const nameField = typeof name === 'string' && name.trim() ? { name: name.trim() } : {};
  if (s.note !== undefined) {
    if (typeof s.note !== 'string') bad(`${at}.note`, 'must be text');
    if ((s.note as string).length > MAX_NOTE_CHARS) {
      bad(`${at}.note`, `must be at most ${MAX_NOTE_CHARS} characters`);
    }
  }
  const noteField =
    typeof s.note === 'string' && s.note.trim()
      ? { note: s.note.trim() }
      : ({} as { note?: string });
  const control = (): Control => {
    const c = s.control ?? 'erg';
    if (c !== 'erg' && c !== 'sim') bad(`${at}.control`, 'must be "erg" or "sim"');
    return c as Control;
  };
  const gradient = () => {
    if (s.gradient === undefined) return {};
    if (!isNum(s.gradient) || s.gradient < GRADIENT_PCT_MIN || s.gradient > GRADIENT_PCT_MAX) {
      bad(`${at}.gradient`, `must be a number from ${GRADIENT_PCT_MIN} to ${GRADIENT_PCT_MAX}`);
    }
    return { gradient: s.gradient as number };
  };
  switch (s.type) {
    case 'steady':
      return {
        type: 'steady',
        ...nameField,
        ...noteField,
        seconds: num('seconds'),
        watts: num('watts'),
        control: control(),
        ...gradient(),
      };
    case 'free':
      return { type: 'free', ...nameField, ...noteField, seconds: num('seconds'), ...gradient() };
    case 'max': {
      for (const k of ['ftpEstimate', 'cpEffort'] as const) {
        if (s[k] !== undefined && typeof s[k] !== 'boolean')
          bad(`${at}.${k}`, 'must be true or false');
      }
      if (s.cpEffort) {
        if (!top) bad(`${at}.cpEffort`, 'is not allowed inside a repeat');
        if (cpEfforts++) bad(`${at}.cpEffort`, 'at most one step of a workout can be a cpEffort');
      }
      return {
        type: 'max',
        ...nameField,
        ...noteField,
        seconds: num('seconds'),
        ...gradient(),
        ...(s.ftpEstimate ? { ftpEstimate: true } : {}),
        ...(s.cpEffort ? { cpEffort: true } : {}),
      };
    }
    case 'ramp': {
      if (s.ftpEstimate !== undefined && typeof s.ftpEstimate !== 'boolean') {
        bad(`${at}.ftpEstimate`, 'must be true or false');
      }
      const hasTo = s.to !== undefined;
      const hasPm = s.perMinute !== undefined;
      if (hasTo === hasPm) bad(at, 'a ramp needs exactly one of "to" and "perMinute"');
      return {
        type: 'ramp',
        ...nameField,
        ...noteField,
        seconds: num('seconds'),
        from: num('from'),
        ...(hasTo ? { to: num('to') } : { perMinute: num('perMinute') }),
        control: control(),
        ...(s.ftpEstimate ? { ftpEstimate: true } : {}),
      };
    }
    case 'repeat': {
      if (!top) return bad(`${at}.type`, 'repeats do not nest');
      if (!Array.isArray(s.segments) || s.segments.length === 0) {
        bad(`${at}.segments`, 'must be a list with at least one segment');
      }
      return {
        type: 'repeat',
        count: num('count'),
        segments: (s.segments as unknown[]).map(
          (x, i) => parseSegment(x, `${at}.segments[${i}]`, false, params) as InnerDef,
        ),
      };
    }
    default:
      return bad(`${at}.type`, 'must be "steady", "free", "max", "ramp" or "repeat"');
  }
}

/** Everything the rider could choose must give a valid workout: defaults, each min, each max. */
function checkDef(def: WorkoutDef): void {
  const base = defaultValues(def);
  const r = resolveWorkout(def, base);
  if (!r.ok) throw new Problem(r.error);
  for (const p of def.parameters) {
    for (const [which, v] of [
      ['minimum', p.min],
      ['maximum', p.max],
    ] as const) {
      const res = resolveWorkout(def, { ...base, [p.id]: v });
      if (!res.ok) throw new Problem(`with "${p.id}" at its ${which} (${v}): ${res.error}`);
    }
  }
}

// ---- parameters ----

export function defaultValues(def: WorkoutDef): ParamValues {
  return Object.fromEntries(def.parameters.map((p) => [p.id, p.default]));
}

/** Per-field problems with a set of values: outside min to max, or off the step. */
export function checkValues(def: WorkoutDef, values: ParamValues): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of def.parameters) {
    const v = values[p.id];
    if (v === undefined || !Number.isFinite(v)) {
      out[p.id] = 'Enter a number.';
    } else if (v < p.min || v > p.max) {
      out[p.id] = `Must be from ${p.min} to ${p.max}.`;
    } else {
      const n = (v - p.min) / p.step;
      if (Math.abs(n - Math.round(n)) > 1e-6) {
        out[p.id] = `Must be ${p.min} plus a multiple of ${p.step}.`;
      }
    }
  }
  return out;
}

// ---- resolution ----

/** Resolve a definition with parameter values into a plain workout, checking every range. */
export function resolveWorkout(def: WorkoutDef, values: ParamValues): Result<ResolvedWorkout> {
  const value = (v: NumOrRef, path: string, lo: number, hi: number): number => {
    const msg = `must be a whole number from ${lo} to ${hi}`;
    let n: number;
    if (typeof v === 'number') {
      if (!Number.isInteger(v)) return bad(path, msg);
      n = v;
    } else {
      const base = values[v.param];
      if (base === undefined) return bad(path, `no value for parameter "${v.param}"`);
      n = Math.round(base * (v.factor ?? 1));
    }
    if (n < lo || n > hi) bad(path, `${msg} (got ${n})`);
    return n;
  };
  const inner = (s: InnerDef, at: string): ResolvedInner => {
    const out: ResolvedInner = {
      type: s.type,
      ...(s.name ? { name: s.name } : {}),
      ...(s.note ? { note: s.note } : {}),
      seconds: value(s.seconds, `${at}.seconds`, 1, MAX_SEGMENT_S),
    };
    if (s.type === 'steady') {
      out.watts = value(s.watts, `${at}.watts`, 1, MAX_WATTS);
      out.control = s.control;
      if (s.gradient !== undefined) out.gradient = s.gradient;
    } else if (s.type === 'ramp') {
      const from = value(s.from, `${at}.from`, 1, MAX_WATTS);
      let to: number;
      if (s.to !== undefined) to = value(s.to, `${at}.to`, 1, MAX_WATTS);
      else {
        const pm = value(s.perMinute as NumOrRef, `${at}.perMinute`, 1, MAX_WATTS);
        to = Math.round(from + (pm * out.seconds) / 60);
        if (to > MAX_WATTS) bad(`${at}.perMinute`, `ends at ${to} W, at most ${MAX_WATTS}`);
      }
      if (to === from)
        bad(at, 'a ramp must end at a different power than it starts: use a steady step');
      out.watts = from;
      out.to = to;
      out.control = s.control;
      if (s.ftpEstimate) out.ftpEstimate = true;
    } else {
      if (s.gradient !== undefined) out.gradient = s.gradient;
      if (s.type === 'max' && s.ftpEstimate) out.ftpEstimate = true;
      if (s.type === 'max' && s.cpEffort) {
        out.cpEffort = true;
        if (out.seconds < CP_EFFORT_MIN_S || out.seconds > CP_EFFORT_MAX_S) {
          bad(`${at}.seconds`, 'a critical power effort must last from 2 to 20 minutes');
        }
      }
    }
    return out;
  };
  try {
    let total = 0;
    const segments = def.segments.map((s, i): ResolvedSegment => {
      const at = `segments[${i}]`;
      if (s.type !== 'repeat') {
        const r = inner(s, at);
        total += r.seconds;
        return r;
      }
      const count = value(s.count, `${at}.count`, 1, MAX_COUNT);
      const segs = s.segments.map((x, j) => inner(x, `${at}.segments[${j}]`));
      total += count * segs.reduce((a, x) => a + x.seconds, 0);
      return { type: 'repeat', count, segments: segs };
    });
    if (total > MAX_TOTAL_S) {
      bad('workout', `is ${formatHours(total)} long, at most ${MAX_TOTAL_S / 3600} hours`);
    }
    return {
      ok: true,
      value: {
        name: def.name,
        ...(def.description ? { description: def.description } : {}),
        ...(def.category ? { category: def.category } : {}),
        segments,
      },
    };
  } catch (e) {
    if (e instanceof Problem) return fail(e.message);
    throw e;
  }
}

const formatHours = (s: number) => `${Math.round((s / 3600) * 10) / 10} hours`;

// ---- expansion ----

const DEFAULT_NAME = {
  steady: 'Steady',
  free: 'Free ride',
  max: 'Max effort',
  ramp: 'Ramp',
} as const;

/** Flat list of steps, repeats unrolled, with start times within the workout. */
export function expandWorkout(w: ResolvedWorkout): Step[] {
  const steps: Step[] = [];
  let start = 0;
  const add = (s: ResolvedInner, round?: Step['round']) => {
    const step: Step = {
      index: steps.length,
      start,
      seconds: s.seconds,
      kind: s.type,
      control: s.type === 'steady' || s.type === 'ramp' ? (s.control ?? 'erg') : 'sim',
      name: s.name ?? DEFAULT_NAME[s.type],
    };
    if (s.note) step.note = s.note;
    if (s.watts !== undefined) step.watts = s.watts;
    if (s.to !== undefined) step.rampTo = s.to;
    if (s.cpEffort) step.cpEffort = true;
    if (s.gradient !== undefined) step.gradient = s.gradient;
    if (s.ftpEstimate) step.ftpEstimate = true;
    if (round) step.round = round;
    steps.push(step);
    start += s.seconds;
  };
  for (const seg of w.segments) {
    if (seg.type !== 'repeat') add(seg);
    else {
      for (let n = 1; n <= seg.count; n++) {
        for (const s of seg.segments) add(s, { n, of: seg.count });
      }
    }
  }
  return steps;
}

/**
 * The target power `secondsIn` seconds into a step, in whole watts: the step's power, or for a
 * ramp the point on its straight line (FR-13.5). Undefined for steps without a target.
 */
export function targetAt(step: Step, secondsIn: number): number | undefined {
  if (step.watts === undefined) return undefined;
  if (step.rampTo === undefined) return step.watts;
  const f = Math.min(1, Math.max(0, secondsIn / step.seconds));
  return Math.round(step.watts + (step.rampTo - step.watts) * f);
}

/** The highest target of a step */
export const peakWatts = (step: Step): number | undefined =>
  step.watts === undefined ? undefined : Math.max(step.watts, step.rampTo ?? 0);

export const totalSeconds = (steps: readonly Step[]): number => {
  const last = steps.at(-1);
  return last ? last.start + last.seconds : 0;
};

/** Resolve and expand in one go; for previews. */
export function planWorkout(def: WorkoutDef, values: ParamValues): Result<Step[]> {
  const r = resolveWorkout(def, values);
  return r.ok ? { ok: true, value: expandWorkout(r.value) } : r;
}

// ---- position (FR-10.4, FR-10.5, FR-10.12) ----

export interface Position {
  /** Index of the current step; equals steps.length when the workout is complete */
  index: number;
  /** Actual start of every step entered so far, plus the end when complete (timer seconds) */
  starts: number[];
  complete: boolean;
}

/**
 * Where a workout is after `seconds` of timer time, given the timer seconds at which the
 * rider skipped. A step ends at its planned length or at a skip, whichever comes first.
 * The same function rebuilds the position after a reload and the laps for the .fit file.
 */
export function positionAt(
  steps: readonly Step[],
  seconds: number,
  skips: readonly number[],
): Position {
  let index = 0;
  let start = 0;
  const starts = steps.length ? [0] : [];
  const enter = (at: number) => {
    index++;
    start = at;
    starts.push(at);
  };
  const advanceTo = (t: number) => {
    while (index < steps.length && start + (steps[index] as Step).seconds <= t) {
      enter(start + (steps[index] as Step).seconds);
    }
  };
  for (const s of skips) {
    if (s > seconds) break;
    advanceTo(s);
    if (index < steps.length) enter(s);
  }
  advanceTo(seconds);
  return { index, starts, complete: index >= steps.length };
}

export interface Lap {
  /** Step index, or -1 for riding after the workout was complete */
  step: number;
  /** Timer seconds [from, to) */
  from: number;
  to: number;
}

/** One lap per executed step, plus one for time ridden after completion (FR-10.11). */
export function lapsFor(steps: readonly Step[], seconds: number, skips: readonly number[]): Lap[] {
  const pos = positionAt(steps, seconds, skips);
  const laps: Lap[] = [];
  const entered = pos.complete ? steps.length : pos.index + 1;
  for (let i = 0; i < entered; i++) {
    const from = pos.starts[i] as number;
    const next = pos.starts[i + 1];
    laps.push({ step: i, from, to: Math.min(seconds, next ?? seconds) });
  }
  const end = pos.starts[steps.length];
  if (pos.complete && end !== undefined && seconds > end) {
    laps.push({ step: -1, from: end, to: seconds });
  }
  return laps.filter((l) => l.to > l.from);
}
