import {
  defaultValues,
  parseWorkout,
  type ParamValues,
  type Result,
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

export interface LibraryEntry {
  /** `builtin:<n>` or `user:<n>` */
  id: string;
  builtIn: boolean;
  def: WorkoutDef;
  /** The file as imported, kept so unknown fields survive a round trip */
  source?: unknown;
}

export const BUILT_INS: LibraryEntry[] = Object.entries(BUILT_IN_FILES)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([file, json], i) => {
    const r = parseWorkout(json);
    if (!r.ok) throw new Error(`Built-in workout ${file} is invalid: ${r.error}`);
    return { id: `builtin:${i + 1}`, builtIn: true, def: r.value };
  });

const KEY_WORKOUTS = 'trainer-app.workouts';
const KEY_VALUES = 'trainer-app.workout-values';

/** Imported workouts and last-used parameter values, in localStorage (FR-10.2, FR-10.14). */
export class WorkoutLibrary {
  constructor(private storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {}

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

  list(): LibraryEntry[] {
    const mine: LibraryEntry[] = [];
    for (const s of this.stored()) {
      const r = parseWorkout(s.source);
      if (r.ok) mine.push({ id: s.id, builtIn: false, def: r.value, source: s.source });
    }
    return [...BUILT_INS, ...mine];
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
    return { ok: true, value: { id, builtIn: false, def: r.value, source } };
  }

  /** Built-ins cannot be deleted. Also forgets the workout's last-used values. */
  remove(id: string): void {
    if (id.startsWith('builtin:')) return;
    this.storage.setItem(KEY_WORKOUTS, JSON.stringify(this.stored().filter((s) => s.id !== id)));
    const values = this.read<Record<string, ParamValues>>(KEY_VALUES, {});
    delete values[id];
    this.storage.setItem(KEY_VALUES, JSON.stringify(values));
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

  saveValues(id: string, values: ParamValues): void {
    const all = this.read<Record<string, ParamValues>>(KEY_VALUES, {});
    all[id] = values;
    this.storage.setItem(KEY_VALUES, JSON.stringify(all));
  }
}
