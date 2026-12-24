import {
  clampDifficulty,
  DIFFICULTY_MAX,
  parseRouteText,
  routeFromFile,
  serializeRoute,
  type Imported,
  type Route,
  type XmlParser,
} from './route';
import { DEFAULT_EFFORT, isEffort, routeFacts, type EffortId, type RouteFacts } from './routeFacts';
import type { Result } from './workout';

const KEY_ROUTES = 'trainer-app.routes';
const KEY_DIFFICULTY = 'trainer-app.difficulty';
const KEY_EFFORT = 'trainer-app.route-effort';
const KEY_FAVORITES = 'trainer-app.route-favorites';
const KEY_RIDDEN = 'trainer-app.route-last-ridden';

/**
 * What the page knows about a built-in route before it is loaded (FR-11.12): its facts
 * (FR-15.1), so the library lists, filters, and times it without fetching the route.
 */
export interface BuiltInRoute extends RouteFacts {
  id: string;
  name: string;
  /** File name under routes/ */
  file: string;
}

export interface UserRoute {
  /** `user:<n>` */
  id: string;
  route: Route;
  facts: RouteFacts;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function loadDifficulty(storage: Store = localStorage): number {
  try {
    const v = Number(JSON.parse(storage.getItem(KEY_DIFFICULTY) ?? 'null'));
    return v ? clampDifficulty(v) : DIFFICULTY_MAX;
  } catch {
    return DIFFICULTY_MAX;
  }
}

export function saveDifficulty(v: number, storage: Store = localStorage): void {
  try {
    storage.setItem(KEY_DIFFICULTY, JSON.stringify(v));
  } catch {
    // a full or blocked storage only loses the preference
  }
}

export function loadEffort(storage: Store = localStorage): EffortId {
  try {
    const v: unknown = JSON.parse(storage.getItem(KEY_EFFORT) ?? 'null');
    return isEffort(v) ? v : DEFAULT_EFFORT;
  } catch {
    return DEFAULT_EFFORT;
  }
}

export function saveEffort(v: EffortId, storage: Store = localStorage): void {
  try {
    storage.setItem(KEY_EFFORT, JSON.stringify(v));
  } catch {
    // a full or blocked storage only loses the preference
  }
}

/** Built-in routes whose file, and so id, was renamed: old id to new */
const RENAMED_ROUTES: Record<string, string> = {
  'builtin:camino-de-st-jaques-from-st-jean': 'builtin:camino-de-st-jacques-from-st-jean',
  'builtin:lancarote': 'builtin:lanzarote',
};
export const routeId = (id: string): string => RENAMED_ROUTES[id] ?? id;

/** Imported routes on the device, as route files in localStorage (FR-11.3) */
export class RouteLibrary {
  private cache?: { raw: string; routes: UserRoute[] };
  private index?: BuiltInRoute[];

  constructor(
    private storage: Store = localStorage,
    private base = import.meta.env.BASE_URL,
    private fetcher: typeof fetch = (...a) => fetch(...a),
  ) {}

  private stored(): { id: string; file: unknown }[] {
    try {
      const v = JSON.parse(this.storage.getItem(KEY_ROUTES) ?? '[]');
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  }

  /** The same array until the stored text changes, so facts are worked out once (FR-15.1) */
  list(): UserRoute[] {
    let raw: string;
    try {
      raw = this.storage.getItem(KEY_ROUTES) ?? '';
    } catch {
      raw = '';
    }
    if (this.cache?.raw === raw) return this.cache.routes;
    const out: UserRoute[] = [];
    for (const s of this.stored()) {
      const r = routeFromFile(s.file);
      if (r.ok) out.push({ id: s.id, route: r.value.route, facts: routeFacts(r.value.route) });
    }
    this.cache = { raw, routes: out };
    return out;
  }

  /** Validate and store. Nothing changes if the text is not a valid route (FR-11.2). */
  add(text: string, fileName?: string, parser?: XmlParser): Result<Imported & { id: string }> {
    const r = parseRouteText(text, fileName, parser);
    if (!r.ok) return r;
    const stored = this.stored();
    const n = Math.max(0, ...stored.map((s) => Number(s.id.split(':')[1]) || 0)) + 1;
    const id = `user:${n}`;
    try {
      this.storage.setItem(
        KEY_ROUTES,
        JSON.stringify([...stored, { id, file: JSON.parse(serializeRoute(r.value.route)) }]),
      );
    } catch {
      return { ok: false, error: 'The device storage is full: delete a route first' };
    }
    return { ok: true, value: { ...r.value, id } };
  }

  /** Also forgets the favorite and the last-ridden time (FR-15.10) */
  remove(id: string): void {
    if (id.startsWith('builtin:')) return;
    this.storage.setItem(KEY_ROUTES, JSON.stringify(this.stored().filter((s) => s.id !== id)));
    this.save(
      KEY_FAVORITES,
      this.favorites().filter((f) => f !== id),
    );
    const ridden = this.lastRidden();
    delete ridden[id];
    this.save(KEY_RIDDEN, ridden);
  }

  // ---- favorites and recents (FR-15.10) ----

  private save(key: string, value: unknown): void {
    try {
      this.storage.setItem(key, JSON.stringify(value));
    } catch {
      // a full or blocked storage only loses the preference
    }
  }

  favorites(): string[] {
    try {
      const v: unknown = JSON.parse(this.storage.getItem(KEY_FAVORITES) ?? '[]');
      return Array.isArray(v)
        ? v.filter((x): x is string => typeof x === 'string').map(routeId)
        : [];
    } catch {
      return [];
    }
  }

  /** Returns whether the route is a favorite now */
  toggleFavorite(id: string): boolean {
    const all = this.favorites();
    const on = !all.includes(id);
    this.save(KEY_FAVORITES, on ? [...all, id] : all.filter((f) => f !== id));
    return on;
  }

  /** Route id to the Unix ms when a ride on it last started */
  lastRidden(): Record<string, number> {
    try {
      const v: unknown = JSON.parse(this.storage.getItem(KEY_RIDDEN) ?? '{}');
      if (typeof v !== 'object' || v === null || Array.isArray(v)) return {};
      return Object.fromEntries(
        Object.entries(v)
          .filter((e): e is [string, number] => typeof e[1] === 'number')
          .map(([id, at]) => [routeId(id), at]),
      );
    } catch {
      return {};
    }
  }

  markRidden(id: string, at = Date.now()): void {
    this.save(KEY_RIDDEN, { ...this.lastRidden(), [id]: at });
  }

  /**
   * The built-in routes with their facts, from the index served with the page (FR-11.12).
   * An index from before the facts existed lists the route without thumbnail and time.
   */
  async builtIns(): Promise<BuiltInRoute[]> {
    if (this.index) return this.index;
    try {
      const res = await this.fetcher(`${this.base}routes/index.json`);
      if (!res.ok) return [];
      const v: unknown = await res.json();
      if (!Array.isArray(v)) return [];
      this.index = (v as Partial<BuiltInRoute>[]).map((b) => ({
        thumb: [],
        bands: [],
        gradient: b.length ? Math.round(((b.ascent ?? 0) / b.length) * 1000) / 10 : 0,
        ...b,
      })) as BuiltInRoute[];
      return this.index;
    } catch {
      return [];
    }
  }

  async loadBuiltIn(b: BuiltInRoute): Promise<Result<Route>> {
    try {
      const res = await this.fetcher(`${this.base}routes/${b.file}`);
      if (!res.ok) return { ok: false, error: `Could not load ${b.name} (${res.status})` };
      const r = routeFromFile(await res.json());
      return r.ok ? { ok: true, value: r.value.route } : r;
    } catch {
      return { ok: false, error: `Could not load ${b.name}: is the device offline?` };
    }
  }
}
