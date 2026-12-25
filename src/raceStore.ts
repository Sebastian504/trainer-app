/** The times of the courses (FR-25.4), in IndexedDB, apart from the ride history */
import { rankEntries, TABLE_SIZE, type RaceEntry } from './race';

export const RACE_DB = 'trainer-app-races';
/** Mock mode has tables of its own */
export const MOCK_RACE_DB = 'trainer-app-races-mock';

export interface RaceStore {
  list(course: string): Promise<RaceEntry[]>;
  /** Every course, for a backup */
  all(): Promise<RaceEntry[]>;
  /** Adds an entry, or replaces that of the same ride, and keeps the 10 best of its course */
  add(entry: RaceEntry): Promise<void>;
  delete(id: string): Promise<void>;
}

/** The entries beyond the best 10 of each speed model */
function beyondTable(entries: readonly RaceEntry[]): RaceEntry[] {
  return [...new Set(entries.map((e) => e.model))].flatMap((m) =>
    rankEntries(entries, m).ranked.slice(TABLE_SIZE),
  );
}

export class MemoryRaceStore implements RaceStore {
  entries: RaceEntry[] = [];
  async all() {
    return structuredClone(this.entries);
  }
  async list(course: string) {
    return structuredClone(this.entries.filter((e) => e.course === course));
  }
  async add(entry: RaceEntry) {
    this.entries = [...this.entries.filter((e) => e.id !== entry.id), structuredClone(entry)];
    const drop = beyondTable(this.entries.filter((e) => e.course === entry.course));
    this.entries = this.entries.filter((e) => !drop.some((d) => d.id === e.id));
  }
  async delete(id: string) {
    this.entries = this.entries.filter((e) => e.id !== id);
  }
}

const STORE = 'entries';

function done(t: IDBTransaction): Promise<void> {
  return new Promise((res, rej) => {
    t.oncomplete = () => res();
    t.onerror = t.onabort = () => rej(t.error);
  });
}

export class IdbRaceStore implements RaceStore {
  private db: Promise<IDBDatabase> | undefined;

  constructor(
    private name = RACE_DB,
    private factory: IDBFactory | undefined = globalThis.indexedDB,
  ) {}

  /** Opened on first use, and again after a failure */
  private open(): Promise<IDBDatabase> {
    this.db ??= new Promise<IDBDatabase>((res, rej) => {
      const open = this.factory!.open(this.name, 1);
      open.onupgradeneeded = () => {
        open.result.createObjectStore(STORE, { keyPath: 'id' }).createIndex('course', 'course');
      };
      open.onsuccess = () => res(open.result);
      open.onerror = () => rej(open.error);
    }).catch((e: unknown) => {
      this.db = undefined;
      throw e;
    });
    return this.db;
  }

  async all() {
    const t = (await this.open()).transaction(STORE, 'readonly');
    const all = t.objectStore(STORE).getAll();
    await done(t);
    return all.result as RaceEntry[];
  }

  async list(course: string) {
    const t = (await this.open()).transaction(STORE, 'readonly');
    const all = t.objectStore(STORE).index('course').getAll(course);
    await done(t);
    return all.result as RaceEntry[];
  }

  async add(entry: RaceEntry) {
    const t = (await this.open()).transaction(STORE, 'readwrite');
    const store = t.objectStore(STORE);
    store.put(entry);
    const all = store.index('course').getAll(entry.course);
    all.onsuccess = () => {
      for (const e of beyondTable(all.result as RaceEntry[])) store.delete(e.id);
    };
    await done(t);
  }

  async delete(id: string) {
    const t = (await this.open()).transaction(STORE, 'readwrite');
    t.objectStore(STORE).delete(id);
    await done(t);
  }
}
