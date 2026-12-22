import { routeId } from './routeLibrary';
import { prefillValues, type PowerProfile } from './powerProfile';
import type { Route } from './route';
import type { BuiltInRoute, UserRoute } from './routeLibrary';
import type { LibraryEntry } from './workoutLibrary';
import {
  parseWorkout,
  planWorkout,
  resolveWorkout,
  type ParamValues,
  type ResolvedWorkout,
  type Result,
  type WorkoutDef,
} from './workout';

/**
 * Coach links (FR-16): a link in a chat selects a workout, a route, or a custom workout.
 * It never starts a ride and never writes to the library, the folder, or the stored settings.
 */

export const MAX_LINK_CHARS = 16_000;
export const MAX_CUSTOM_BYTES = 64 * 1024;
/** How much of the link the details for the coach quote */
export const QUOTE_CHARS = 300;
export const SUBJECT_KEYS = ['workout', 'route', 'custom', 'customz'] as const;
export type SubjectKey = (typeof SUBJECT_KEYS)[number];

export type LinkCode =
  | 'link.unknown-workout'
  | 'link.unknown-route'
  | 'link.custom-invalid'
  | 'link.custom-unreadable'
  | 'link.custom-too-large'
  | 'link.params-invalid'
  | 'link.empty'
  | 'link.busy';

// ---- parsing (FR-16.1, FR-16.2) ----

export interface ParsedLink {
  /** The hash as received, without the `#` */
  raw: string;
  /** The first of workout, route, custom, and customz */
  subject?: { key: SubjectKey; value: string; undecodable?: boolean };
  /** `p.<id>` values by id, still as text. The first of a repeated id counts. */
  params: Map<string, string>;
  /** What was ignored, for the details */
  notes: string[];
}

function decode(s: string): string | undefined {
  try {
    return decodeURIComponent(s);
  } catch {
    return undefined;
  }
}

/** A pure function of the hash text. Never throws. */
export function parseLinkHash(hash: string): ParsedLink {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const out: ParsedLink = { raw, params: new Map(), notes: [] };
  const seen = new Set<string>();
  for (const pair of raw.split('&')) {
    if (!pair) continue;
    const eq = pair.indexOf('=');
    const key = decode(eq < 0 ? pair : pair.slice(0, eq));
    if (key === undefined) {
      out.notes.push('A key that could not be read was ignored.');
      continue;
    }
    const value = eq < 0 ? '' : decode(pair.slice(eq + 1));
    if (seen.has(key)) {
      out.notes.push(`${key} appears more than once: only the first one counted.`);
      continue;
    }
    seen.add(key);
    if ((SUBJECT_KEYS as readonly string[]).includes(key)) {
      if (out.subject) {
        out.notes.push(
          `${key} was ignored because ${out.subject.key} came first. A link holds one thing.`,
        );
      } else {
        out.subject = {
          key: key as SubjectKey,
          value: value ?? '',
          ...(value === undefined ? { undecodable: true } : {}),
        };
      }
    } else if (key.startsWith('p.') && key.length > 2) {
      out.params.set(key.slice(2), value ?? '');
    } else {
      out.notes.push(`Unknown key "${key}" was ignored.`);
    }
  }
  return out;
}

// ---- decoding a custom workout (FR-16.5) ----

export type Fail = { code: LinkCode; plain: string; details: string[] };
type Outcome<T> = { ok: true; value: T } | { ok: false; failure: Fail };

const fail = (code: LinkCode, plain: string, details: string[]): { ok: false; failure: Fail } => ({
  ok: false,
  failure: { code, plain, details },
});

/** base64 or base64url, with or without padding, to bytes. Undefined when it is not base64. */
export function fromBase64Url(text: string): Uint8Array | undefined {
  const clean = text.replace(/=+$/, '');
  if (!/^[A-Za-z0-9_+/-]*$/.test(clean) || clean.length % 4 === 1) return undefined;
  const bin = atob(clean.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Raw deflate to text, stopping as soon as the output passes the limit, so a small link
 * cannot expand without bound.
 */
export async function inflateLimited(
  bytes: Uint8Array,
  limit = MAX_CUSTOM_BYTES,
): Promise<
  { ok: true; text: string } | { ok: false; reason: 'too-large' | 'damaged' | 'missing' }
> {
  if (typeof DecompressionStream === 'undefined') return { ok: false, reason: 'missing' };
  try {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(bytes as Uint8Array<ArrayBuffer>).catch(() => undefined);
    writer.close().catch(() => undefined);
    const reader = ds.readable.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > limit) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, reason: 'too-large' };
      }
      chunks.push(value);
    }
    const all = new Uint8Array(total);
    let at = 0;
    for (const c of chunks) {
      all.set(c, at);
      at += c.length;
    }
    return { ok: true, text: new TextDecoder('utf-8', { fatal: true }).decode(all) };
  } catch {
    return { ok: false, reason: 'damaged' };
  }
}

const UNREADABLE = 'The link looks cut off or damaged. Ask your coach for a new one.';
const TOO_LARGE = 'This workout is too big to open from a link.';

/** The JSON of a `custom` or `customz` value, checked for size and parsed */
export async function decodeCustom(
  subject: NonNullable<ParsedLink['subject']>,
  linkLength: number,
): Promise<Outcome<unknown>> {
  const length = `Length of the link: ${linkLength} characters.`;
  if (subject.undecodable) {
    return fail('link.custom-unreadable', UNREADABLE, [
      'The percent-encoding of the workout is broken.',
      length,
    ]);
  }
  let text = subject.value;
  if (subject.key === 'customz') {
    let bytes: Uint8Array | undefined;
    try {
      bytes = fromBase64Url(subject.value);
    } catch {
      bytes = undefined;
    }
    if (!bytes)
      return fail('link.custom-unreadable', UNREADABLE, ['The text is not base64url.', length]);
    const r = await inflateLimited(bytes);
    if (!r.ok) {
      if (r.reason === 'too-large') {
        return fail('link.custom-too-large', TOO_LARGE, [
          `The workout is larger than ${MAX_CUSTOM_BYTES} bytes after decoding, which is the limit.`,
        ]);
      }
      const ua = typeof navigator === 'undefined' ? 'unknown' : navigator.userAgent;
      return fail('link.custom-unreadable', UNREADABLE, [
        r.reason === 'missing'
          ? `This browser cannot unpack compressed links (no DecompressionStream). Browser: ${ua}`
          : 'Unpacking (inflate) failed: the data is cut off or damaged.',
        length,
      ]);
    }
    text = r.text;
  } else {
    const size = new TextEncoder().encode(text).length;
    if (size > MAX_CUSTOM_BYTES) {
      return fail('link.custom-too-large', TOO_LARGE, [
        `The workout is ${size} bytes after decoding. The limit is ${MAX_CUSTOM_BYTES} bytes.`,
      ]);
    }
  }
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch (e) {
    return fail('link.custom-unreadable', UNREADABLE, [
      `The workout is not valid JSON: ${e instanceof Error ? e.message : String(e)}`,
      length,
    ]);
  }
}

// ---- parameters (FR-16.4) ----

/**
 * Starting values for the workout: the rider's power profile, else the file's defaults, with the
 * link's values on top. The rider's saved values are not read. Nothing is stored.
 */
export function linkValues(
  def: WorkoutDef,
  given: ReadonlyMap<string, string>,
  profile: PowerProfile,
  notes: string[],
): ParamValues {
  const values = prefillValues(def.parameters, { profile });
  for (const [id, text] of given) {
    const p = def.parameters.find((x) => x.id === id);
    if (!p) {
      notes.push(`p.${id} was ignored: the workout has no parameter "${id}".`);
      continue;
    }
    const n = text.trim() === '' ? NaN : Number(text);
    if (!Number.isFinite(n)) {
      notes.push(`p.${id}=${text} was ignored: it is not a number.`);
      continue;
    }
    let v = Math.min(p.max, Math.max(p.min, n));
    if (v !== n) notes.push(`p.${id}=${text} was moved to ${v}, the ${n < p.min ? 'min' : 'max'}.`);
    // A value between two steps would fail the check of the parameter dialog
    const onStep = Math.min(
      p.max,
      Math.max(p.min, p.min + Math.round((v - p.min) / p.step) * p.step),
    );
    const clean = Math.round(onStep * 1e6) / 1e6;
    if (Math.abs(clean - v) > 1e-9) {
      notes.push(`p.${id}=${text} was moved to ${clean}, the nearest step of ${p.step}.`);
      v = clean;
    }
    values[id] = v;
  }
  return values;
}

// ---- resolving a link into a selection (FR-16.3) ----

export type LinkSelection =
  | {
      kind: 'workout';
      /** Absent for a custom workout */
      id?: string;
      resolved: ResolvedWorkout;
      values: ParamValues;
      origin?: 'link';
    }
  | { kind: 'route'; id: string; route: Route };

export interface ResolveContext {
  workouts: { list(): LibraryEntry[] };
  routes: {
    list(): UserRoute[];
    builtIns(): Promise<BuiltInRoute[]>;
    loadBuiltIn(b: BuiltInRoute): Promise<Result<Route>>;
  };
  profile: PowerProfile;
  /** The coach folder is set up, so an unknown id may be a file in inbox/ not added yet */
  folderReady: boolean;
}

export interface Resolved {
  selection: LinkSelection;
  /** What the banner says: the workout, route, or custom workout name */
  name: string;
  /** Changes and things ignored, for the banner's Details */
  notes: string[];
}

const INBOX_HINT =
  ' Press Start to add what your coach put in the folder, then open the link again.';
const hint = (id: string, ctx: ResolveContext) =>
  ctx.folderReady && !id.startsWith('builtin:') ? INBOX_HINT : '';

const PARAMS_PLAIN = 'These values do not work together, so nothing was selected.';

function planned(
  def: WorkoutDef,
  values: ParamValues,
): Outcome<{ resolved: ResolvedWorkout; values: ParamValues }> {
  const shown = Object.entries(values)
    .map(([k, v]) => `${k}=${v}`)
    .join(', ');
  const plan = planWorkout(def, values);
  if (!plan.ok) {
    return fail('link.params-invalid', PARAMS_PLAIN, [`Values: ${shown || 'none'}`, plan.error]);
  }
  const r = resolveWorkout(def, values);
  if (!r.ok) {
    return fail('link.params-invalid', PARAMS_PLAIN, [`Values: ${shown || 'none'}`, r.error]);
  }
  return { ok: true, value: { resolved: r.value, values } };
}

/** Never throws: every problem is a failure with a code */
export async function resolveLink(
  link: ParsedLink,
  ctx: ResolveContext,
): Promise<Outcome<Resolved>> {
  try {
    return await resolveUnsafe(link, ctx);
  } catch (e) {
    return fail('link.custom-unreadable', UNREADABLE, [
      `Unexpected problem: ${e instanceof Error ? e.message : String(e)}`,
      `Length of the link: ${link.raw.length} characters.`,
    ]);
  }
}

async function resolveUnsafe(link: ParsedLink, ctx: ResolveContext): Promise<Outcome<Resolved>> {
  const { subject } = link;
  if (!subject) {
    return fail('link.empty', 'This link does not say what to open.', [
      `The hash as received: ${link.raw || '(empty)'}`,
    ]);
  }
  if (link.raw.length > MAX_LINK_CHARS) {
    return fail('link.custom-too-large', TOO_LARGE, [
      `The link is ${link.raw.length} characters long. The limit is ${MAX_LINK_CHARS}.`,
    ]);
  }
  const notes = [...link.notes];

  if (subject.key === 'route') {
    if (link.params.size) notes.push('p. values were ignored: a route has no parameters.');
    const id = routeId(subject.value);
    const built = await ctx.routes.builtIns();
    const mine = ctx.routes.list();
    const b = built.find((x) => x.id === id);
    if (b) {
      const r = await ctx.routes.loadBuiltIn(b);
      if (!r.ok) {
        return fail('link.unknown-route', `The route could not be loaded: ${r.error}`, [
          `Route id in the link: ${id}`,
          r.error,
        ]);
      }
      return {
        ok: true,
        value: { selection: { kind: 'route', id, route: r.value }, name: b.name, notes },
      };
    }
    const u = mine.find((x) => x.id === id);
    if (u) {
      return {
        ok: true,
        value: { selection: { kind: 'route', id, route: u.route }, name: u.route.name, notes },
      };
    }
    const ids = [...built.map((x) => x.id), ...mine.map((x) => x.id)];
    return fail(
      'link.unknown-route',
      `This link points to a route that is not in your library.${hint(id, ctx)}`,
      [
        `Route id in the link: ${id || '(empty)'}`,
        `Route ids in the library: ${ids.join(', ') || 'none'}`,
      ],
    );
  }

  if (subject.key === 'workout') {
    const id = subject.value;
    const all = ctx.workouts.list();
    const entry = all.find((e) => e.id === id);
    if (!entry) {
      return fail(
        'link.unknown-workout',
        `This link points to a workout that is not in your library.${hint(id, ctx)}`,
        [
          `Workout id in the link: ${id || '(empty)'}`,
          `Workout ids in the library: ${all.map((e) => e.id).join(', ') || 'none'}`,
        ],
      );
    }
    const values = linkValues(entry.def, link.params, ctx.profile, notes);
    const p = planned(entry.def, values);
    if (!p.ok) return p;
    return {
      ok: true,
      value: { selection: { kind: 'workout', id, ...p.value }, name: p.value.resolved.name, notes },
    };
  }

  // custom and customz
  const json = await decodeCustom(subject, link.raw.length);
  if (!json.ok) return json;
  const def = parseWorkout(json.value);
  if (!def.ok) {
    return fail(
      'link.custom-invalid',
      'Your coach’s workout is not valid, so nothing was selected.',
      [def.error],
    );
  }
  const values = linkValues(def.value, link.params, ctx.profile, notes);
  const p = planned(def.value, values);
  if (!p.ok) return p;
  return {
    ok: true,
    value: {
      selection: { kind: 'workout', ...p.value, origin: 'link' },
      name: p.value.resolved.name,
      notes,
    },
  };
}

// ---- the text for the rider (FR-16.9) ----

export interface LinkNotice {
  kind: 'ok' | 'busy' | 'error';
  code?: LinkCode;
  /** Banner text, or the plain message of a dialog */
  text: string;
  /** Lines for Details */
  details: string[];
  /** What the Copy button copies: for the coach to read */
  report: string;
}

/** The block of plain text the rider pastes into the chat with the coach */
export function buildReport(code: LinkCode, details: string[], raw: string): string {
  return [
    'Trainer app: a coach link did not work.',
    `Problem: ${code}`,
    ...details,
    `Link as received (first ${QUOTE_CHARS} characters): ${raw.slice(0, QUOTE_CHARS)}${raw.length > QUOTE_CHARS ? '…' : ''}`,
    `Link length: ${raw.length} characters`,
  ].join('\n');
}

export function failureNotice(f: Fail, raw: string): LinkNotice {
  return {
    kind: 'error',
    code: f.code,
    text: f.plain,
    details: f.details,
    report: buildReport(f.code, f.details, raw),
  };
}

export function busyNotice(raw: string): LinkNotice {
  const details = [`What the link said: ${raw.slice(0, QUOTE_CHARS)}`];
  return {
    kind: 'busy',
    code: 'link.busy',
    text: 'A coach link was ignored because a ride is on.',
    details,
    report: buildReport('link.busy', details, raw),
  };
}

export function okNotice(r: Resolved): LinkNotice {
  return { kind: 'ok', text: `Opened from a link: ${r.name}`, details: r.notes, report: '' };
}

// ---- applying links, one at a time (FR-16.7) ----

export interface LinkHost {
  /** A ride is on: started and not stopped, including paused */
  rideOn(): boolean;
  /** A dialog is open, or the first-run onboarding is not finished */
  blocked(): boolean;
  /** Select it without starting. Returns what is selected now, to see when it changes. */
  select(selection: LinkSelection): unknown;
  /** What is selected now */
  current(): unknown;
  /** The session log in the coach folder */
  log(line: string): void;
}

export class CoachLinks {
  /** A banner (ok and busy) or a dialog (error) */
  private shown?: LinkNotice;
  private token: unknown;
  private queue: string[] = [];
  private working = false;
  private listeners = new Set<() => void>();

  constructor(
    private host: LinkHost,
    private context: () => ResolveContext,
  ) {}

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit(): void {
    this.listeners.forEach((f) => f());
  }

  /** The notice, unless it no longer holds: the selection changed or a ride started */
  get notice(): LinkNotice | undefined {
    const n = this.shown;
    if (n?.kind === 'ok' && (this.host.rideOn() || this.host.current() !== this.token)) {
      return undefined;
    }
    return n;
  }

  /** The banner of a selection is showing: Start rides it without asking again */
  get selected(): boolean {
    return this.notice?.kind === 'ok';
  }

  dismiss(): void {
    this.shown = undefined;
    this.token = undefined;
    this.emit();
  }

  /** Queue a link (the hash text). flush() applies it when nothing is in the way. */
  submit(hash: string): void {
    this.queue.push(hash);
    this.emit();
  }

  /** Apply the waiting links. The UI calls it often: it does nothing while a dialog is open. */
  async flush(): Promise<void> {
    if (this.working || !this.queue.length) return;
    this.working = true;
    try {
      while (this.queue.length && !this.host.blocked()) {
        await this.apply(this.queue.shift()!);
      }
    } finally {
      this.working = false;
    }
  }

  private async apply(hash: string): Promise<void> {
    const link = parseLinkHash(hash);
    const busy = () => {
      this.host.log('coach link ignored (link.busy): a ride is on');
      return busyNotice(link.raw);
    };
    let notice: LinkNotice;
    if (this.host.rideOn()) {
      notice = busy();
    } else {
      const r = await resolveLink(link, this.context());
      if (!r.ok) {
        notice = failureNotice(r.failure, link.raw);
        this.host.log(`coach link failed (${r.failure.code}): ${r.failure.details[0] ?? ''}`);
      } else if (this.host.rideOn()) {
        notice = busy(); // a ride started while a route was loading
      } else {
        this.token = this.host.select(r.value.selection);
        notice = okNotice(r.value);
        this.host.log(`coach link applied: ${link.subject?.key} ${r.value.name}`);
      }
    }
    this.shown = notice;
    this.emit();
  }
}

// ---- one app tab (FR-16.8) ----

/** The part of BroadcastChannel that is used, so tests can bring a fake */
export interface TabChannel {
  post(message: unknown): void;
  subscribe(fn: (message: unknown) => void): () => void;
}

export const CHANNEL_NAME = 'trainer-app-tabs';
export const HANDOVER_WAIT_MS = 400;

export function browserChannel(): TabChannel | undefined {
  if (typeof BroadcastChannel === 'undefined') return undefined;
  const ch = new BroadcastChannel(CHANNEL_NAME);
  return {
    post: (m) => ch.postMessage(m),
    subscribe: (fn) => {
      const h = (e: MessageEvent) => fn(e.data);
      ch.addEventListener('message', h);
      return () => ch.removeEventListener('message', h);
    },
  };
}

interface Msg {
  t?: string;
  n?: string;
  tab?: string;
  to?: string;
  hash?: string;
}
const asMsg = (m: unknown): Msg => (typeof m === 'object' && m !== null ? (m as Msg) : {});
const newId = () => Math.random().toString(36).slice(2);

/**
 * A tab opened with a link asks the other app tabs. If one answers in time, the link goes to it
 * and this returns true: this tab must then do nothing else.
 */
export function handOver(
  channel: TabChannel,
  hash: string,
  waitMs = HANDOVER_WAIT_MS,
): Promise<boolean> {
  const n = newId();
  return new Promise((resolve) => {
    let off: () => void = () => undefined;
    const timer = setTimeout(() => {
      off();
      resolve(false);
    }, waitMs);
    off = channel.subscribe((m) => {
      const msg = asMsg(m);
      if (msg.t !== 'here' || msg.n !== n || !msg.tab) return;
      clearTimeout(timer);
      off();
      channel.post({ t: 'link', to: msg.tab, hash });
      resolve(true);
    });
    channel.post({ t: 'ping', n });
  });
}

/** A tab that is a working app answers pings and takes the links sent to it */
export function acceptHandOvers(channel: TabChannel, onLink: (hash: string) => void): () => void {
  const tab = newId();
  return channel.subscribe((m) => {
    const msg = asMsg(m);
    if (msg.t === 'ping' && msg.n) channel.post({ t: 'here', n: msg.n, tab });
    else if (msg.t === 'link' && msg.to === tab && typeof msg.hash === 'string') onLink(msg.hash);
  });
}
