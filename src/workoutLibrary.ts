import { prefillValues, type PowerProfile } from './powerProfile';
import {
  defaultValues,
  parseWorkout,
  planWorkout,
  totalSeconds,
  type Category,
  type ParamValues,
  type Result,
  type Step,
  type WorkoutDef,
} from './workout';

/**
 * Built-in workouts are the files in workouts/, bundled with the page, in file-name order.
 * Defaults are placeholders the rider confirms.
 */
const BUILT_IN_FILES = import.meta.glob<unknown>('../workouts/*.json', {
  eager: true,
  import: 'default',
});

/** Facts worked out once per entry, not once per render (FR-13.2) */
export interface DerivedFacts {
  /** `other` when the file has none or an unknown one */
  category: Category | 'other';
  /** With the default parameter values; undefined when the workout does not plan */
  seconds?: number;
  /** erg if every step is ERG, sim if none is, otherwise mixed */
  control?: 'erg' | 'sim' | 'mixed';
  /** Has a parameter with a `source`: it uses the rider's numbers */
  needsNumbers: boolean;
  /** Does not plan with its default values */
  attention: boolean;
  /** The plan with the default values, for thumbnails */
  steps?: Step[];
}

export interface LibraryEntry extends DerivedFacts {
  /** `builtin:<name>` or `user:<n>` */
  id: string;
  builtIn: boolean;
  def: WorkoutDef;
  /** The file as imported, kept so unknown fields survive a round trip */
  source?: unknown;
}

export function deriveFacts(def: WorkoutDef): DerivedFacts {
  const plan = planWorkout(def, defaultValues(def));
  const base = {
    category: def.category ?? ('other' as const),
    needsNumbers: def.parameters.some((p) => p.source !== undefined),
  };
  if (!plan.ok) return { ...base, attention: true };
  const ergSteps = plan.value.filter((s) => s.control === 'erg').length;
  return {
    ...base,
    attention: false,
    seconds: totalSeconds(plan.value),
    control: ergSteps === plan.value.length ? 'erg' : ergSteps === 0 ? 'sim' : 'mixed',
    steps: plan.value,
  };
}

/** `../workouts/03-sweet-spot.json` gives `builtin:sweet-spot` (FR-13.3) */
export function builtInId(file: string): string {
  const base = (file.split('/').pop() ?? file).replace(/\.json$/, '').replace(/^\d+-/, '');
  return `builtin:${base}`;
}

export const BUILT_INS: LibraryEntry[] = Object.entries(BUILT_IN_FILES)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([file, json]) => {
    const r = parseWorkout(json);
    if (!r.ok) throw new Error(`Built-in workout ${file} is invalid: ${r.error}`);
    return { id: builtInId(file), builtIn: true, def: r.value, ...deriveFacts(r.value) };
  });

const KEY_WORKOUTS = 'trainer-app.workouts';
const KEY_VALUES = 'trainer-app.workout-values';
const KEY_FAVORITES = 'trainer-app.favorites';
const KEY_RIDDEN = 'trainer-app.last-ridden';

/** Imported workouts and last-used parameter values, in localStorage (FR-10.2, FR-10.14). */
export class WorkoutLibrary {
  private cache?: { raw: string; entries: LibraryEntry[] };

  constructor(private storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
    this.dropOldBuiltInValues();
  }

  /** Values saved under the old position-based ids point at other workouts now (FR-13.3) */
  private dropOldBuiltInValues(): void {
    const all = this.read<Record<string, ParamValues>>(KEY_VALUES, {});
    const old = Object.keys(all).filter((k) => /^builtin:\d+$/.test(k));
    if (!old.length) return;
    old.forEach((k) => delete all[k]);
    this.storage.setItem(KEY_VALUES, JSON.stringify(all));
  }

  private read<T>(key: string, fallback: T): T {
    try {
      const v = JSON.parse(this.storage.getItem(key) ?? 'null');
      return v ?? fallback;
    } catch {
      return fallback;
    }
  }

  private stored(): { id: string; source: unknown }[] {
    const v = this.read<unknown>(KEY_WORKOUTS, []);
    return Array.isArray(v) ? v : [];
  }

  /** The same array until the library changes, so derived facts are computed once (FR-13.2) */
  list(): LibraryEntry[] {
    const raw = this.storage.getItem(KEY_WORKOUTS) ?? '';
    if (this.cache?.raw === raw) return this.cache.entries;
    const mine: LibraryEntry[] = [];
    for (const s of this.stored()) {
      const r = parseWorkout(s.source);
      if (r.ok) {
        mine.push({
          id: s.id,
          builtIn: false,
          def: r.value,
          source: s.source,
          ...deriveFacts(r.value),
        });
      }
    }
    const entries = [...BUILT_INS, ...mine];
    this.cache = { raw, entries };
    return entries;
  }

  /** Validate and store. Nothing changes if the text is not a valid workout. */
  add(text: string): Result<LibraryEntry> {
    const r = parseWorkout(text);
    if (!r.ok) return r;
    const source: unknown = JSON.parse(text);
    const stored = this.stored();
    const n = Math.max(0, ...stored.map((s) => Number(s.id.split(':')[1]) || 0)) + 1;
    const id = `user:${n}`;
    this.storage.setItem(KEY_WORKOUTS, JSON.stringify([...stored, { id, source }]));
    return {
      ok: true,
      value: { id, builtIn: false, def: r.value, source, ...deriveFacts(r.value) },
    };
  }

  /** Built-ins cannot be deleted. Also forgets the favorite, the last-ridden time, and the values. */
  remove(id: string): void {
    if (id.startsWith('builtin:')) return;
    this.storage.setItem(KEY_WORKOUTS, JSON.stringify(this.stored().filter((s) => s.id !== id)));
    const values = this.read<Record<string, ParamValues>>(KEY_VALUES, {});
    delete values[id];
    this.storage.setItem(KEY_VALUES, JSON.stringify(values));
    this.storage.setItem(KEY_FAVORITES, JSON.stringify(this.favorites().filter((f) => f !== id)));
    const ridden = this.lastRidden();
    delete ridden[id];
    this.storage.setItem(KEY_RIDDEN, JSON.stringify(ridden));
  }

  // ---- favorites and recents (FR-13.17) ----

  favorites(): string[] {
    const v = this.read<unknown>(KEY_FAVORITES, []);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  }

  /** Returns whether the workout is a favorite now */
  toggleFavorite(id: string): boolean {
    const all = this.favorites();
    const on = !all.includes(id);
    this.storage.setItem(
      KEY_FAVORITES,
      JSON.stringify(on ? [...all, id] : all.filter((f) => f !== id)),
    );
    return on;
  }

  /** Workout id to the Unix ms when a ride with it last started */
  lastRidden(): Record<string, number> {
    const v = this.read<Record<string, unknown>>(KEY_RIDDEN, {});
    return Object.fromEntries(
      Object.entries(v).filter((e): e is [string, number] => typeof e[1] === 'number'),
    );
  }

  markRidden(id: string, at = Date.now()): void {
    this.storage.setItem(KEY_RIDDEN, JSON.stringify({ ...this.lastRidden(), [id]: at }));
  }

  /** Last values used for this workout, or the file's defaults. Stale ids are ignored. */
  valuesFor(entry: LibraryEntry): ParamValues {
    const base = defaultValues(entry.def);
    const saved = this.read<Record<string, ParamValues>>(KEY_VALUES, {})[entry.id];
    if (!saved) return base;
    for (const p of entry.def.parameters) {
      const v = saved[p.id];
      if (typeof v === 'number' && Number.isFinite(v)) base[p.id] = v;
    }
    return base;
  }

  /** The values the parameter dialog starts with: profile, else last used, else default (FR-13.10) */
  prefilled(entry: LibraryEntry, profile: PowerProfile): ParamValues {
    const lastUsed = this.read<Record<string, ParamValues>>(KEY_VALUES, {})[entry.id];
    return prefillValues(entry.def.parameters, { profile, lastUsed });
  }

  saveValues(id: string, values: ParamValues): void {
    const all = this.read<Record<string, ParamValues>>(KEY_VALUES, {});
    all[id] = values;
    this.storage.setItem(KEY_VALUES, JSON.stringify(all));
  }
}
