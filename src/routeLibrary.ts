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
import type { Result } from './workout';

const KEY_ROUTES = 'trainer-app.routes';
const KEY_DIFFICULTY = 'trainer-app.difficulty';

/** What the page knows about a built-in route before it is loaded (FR-11.12) */
export interface BuiltInRoute {
  id: string;
  name: string;
  length: number;
  ascent: number;
  descent: number;
  /** File name under routes/ */
  file: string;
}

export interface UserRoute {
  /** `user:<n>` */
  id: string;
  route: Route;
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

/** Imported routes on the device, as route files in localStorage (FR-11.3) */
export class RouteLibrary {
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

  list(): UserRoute[] {
    const out: UserRoute[] = [];
    for (const s of this.stored()) {
      const r = routeFromFile(s.file);
      if (r.ok) out.push({ id: s.id, route: r.value.route });
    }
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

  remove(id: string): void {
    if (id.startsWith('builtin:')) return;
    this.storage.setItem(KEY_ROUTES, JSON.stringify(this.stored().filter((s) => s.id !== id)));
  }

  /** The built-in routes, from the index served with the page (FR-11.12) */
  async builtIns(): Promise<BuiltInRoute[]> {
    try {
      const res = await this.fetcher(`${this.base}routes/index.json`);
      if (!res.ok) return [];
      const v: unknown = await res.json();
      return Array.isArray(v) ? (v as BuiltInRoute[]) : [];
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
