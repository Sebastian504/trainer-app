/** The boards of your own races (FR-29.5), in IndexedDB, apart from the route times */
import { beyondBoard, type BoardEntry } from './score';

export const BOARD_DB = 'trainer-app-board';
/** Mock mode has boards of its own */
export const MOCK_BOARD_DB = 'trainer-app-board-mock';

export interface BoardStore {
  all(): Promise<BoardEntry[]>;
  /** Adds an entry, or replaces that of the same ride, and trims the boards */
  add(entry: BoardEntry): Promise<void>;
  delete(id: string): Promise<void>;
}

export class MemoryBoardStore implements BoardStore {
  entries: BoardEntry[] = [];
  async all() {
    return structuredClone(this.entries);
  }
  async add(entry: BoardEntry) {
    this.entries = [...this.entries.filter((e) => e.id !== entry.id), structuredClone(entry)];
    const drop = beyondBoard(this.entries);
    this.entries = this.entries.filter((e) => !drop.includes(e));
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

export class IdbBoardStore implements BoardStore {
  private db: Promise<IDBDatabase> | undefined;

  constructor(
    private name = BOARD_DB,
    private factory: IDBFactory | undefined = globalThis.indexedDB,
  ) {}

  /** Opened on first use, and again after a failure */
  private open(): Promise<IDBDatabase> {
    this.db ??= new Promise<IDBDatabase>((res, rej) => {
      const open = this.factory!.open(this.name, 1);
      open.onupgradeneeded = () => {
        open.result.createObjectStore(STORE, { keyPath: 'id' });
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
    return all.result as BoardEntry[];
  }

  async add(entry: BoardEntry) {
    const t = (await this.open()).transaction(STORE, 'readwrite');
    const store = t.objectStore(STORE);
    store.put(entry);
    const all = store.getAll();
    all.onsuccess = () => {
      for (const e of beyondBoard(all.result as BoardEntry[])) store.delete(e.id);
    };
    await done(t);
  }

  async delete(id: string) {
    const t = (await this.open()).transaction(STORE, 'readwrite');
    t.objectStore(STORE).delete(id);
    await done(t);
  }
}
