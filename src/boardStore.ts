/**
 * The boards of your own races (FR-29.5), in IndexedDB, apart from the route times. Beside them,
 * the recordings of the calibration races.
 */
import { beyondBoard, type BoardEntry, type CalibrationRecord } from './score';

export const BOARD_DB = 'trainer-app-board';
/** Mock mode has boards of its own */
export const MOCK_BOARD_DB = 'trainer-app-board-mock';

export interface BoardStore {
  all(): Promise<BoardEntry[]>;
  /** Adds an entry, or replaces that of the same ride, and trims the boards */
  add(entry: BoardEntry): Promise<void>;
  delete(id: string): Promise<void>;
  calibrations(): Promise<CalibrationRecord[]>;
  keepCalibration(record: CalibrationRecord): Promise<void>;
  deleteCalibration(id: string): Promise<void>;
}

export class MemoryBoardStore implements BoardStore {
  entries: BoardEntry[] = [];
  records: CalibrationRecord[] = [];
  async calibrations() {
    return structuredClone(this.records);
  }
  async keepCalibration(record: CalibrationRecord) {
    await this.deleteCalibration(record.id);
    this.records.push(structuredClone(record));
  }
  async deleteCalibration(id: string) {
    this.records = this.records.filter((r) => r.id !== id);
  }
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
const CALIBRATIONS = 'calibrations';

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
      const open = this.factory!.open(this.name, 2);
      open.onupgradeneeded = () => {
        for (const store of [STORE, CALIBRATIONS]) {
          if (!open.result.objectStoreNames.contains(store)) {
            open.result.createObjectStore(store, { keyPath: 'id' });
          }
        }
      };
      open.onsuccess = () => {
        // make way for a newer version of the app in another tab
        open.result.onversionchange = () => open.result.close();
        res(open.result);
      };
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

  async calibrations() {
    const t = (await this.open()).transaction(CALIBRATIONS, 'readonly');
    const all = t.objectStore(CALIBRATIONS).getAll();
    await done(t);
    return all.result as CalibrationRecord[];
  }

  async keepCalibration(record: CalibrationRecord) {
    const t = (await this.open()).transaction(CALIBRATIONS, 'readwrite');
    t.objectStore(CALIBRATIONS).put(record);
    await done(t);
  }

  async deleteCalibration(id: string) {
    const t = (await this.open()).transaction(CALIBRATIONS, 'readwrite');
    t.objectStore(CALIBRATIONS).delete(id);
    await done(t);
  }
}
