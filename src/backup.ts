/**
 * A backup of everything the rider has in this browser, as one file: to move to another address of
 * the app, or to another computer. What the browser only grants itself (the coach folder and the
 * remembered devices) cannot be taken along.
 */
import type { BoardStore } from './boardStore';
import type { RaceEntry } from './race';
import type { RaceStore } from './raceStore';
import { DEVICES_KEY } from './rememberedDevices';
import type { BoardEntry, CalibrationRecord } from './score';
import type { RideStore } from './storage';
import type { Ride } from './types';

export const BACKUP_FORMAT = 'parborne-backup';
export const BACKUP_VERSION = 1;
/** The app's keys in localStorage; the name from before it was Parborne stays (renaming loses data) */
const PREFIX = 'trainer-app.';

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: number;
  /** ISO time */
  made: string;
  /** Settings, profile, libraries, favourites, and trainer profiles, as stored */
  local: Record<string, string>;
  history: Ride[];
  races: RaceEntry[];
  board: BoardEntry[];
  calibrations: CalibrationRecord[];
}

export interface Stores {
  store: RideStore;
  races: RaceStore;
  boards: BoardStore;
  local?: Storage;
}

export const backupFilename = (at: number): string =>
  `parborne-backup-${new Date(at).toISOString().slice(0, 10)}.json`;

const ownKey = (key: string) => key.startsWith(PREFIX) && key !== DEVICES_KEY;

function localKeys(storage: Storage): string[] {
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i)!);
  return keys.filter(ownKey);
}

export async function makeBackup(stores: Stores, now = Date.now()): Promise<Backup> {
  const storage = stores.local ?? localStorage;
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    made: new Date(now).toISOString(),
    local: Object.fromEntries(localKeys(storage).map((k) => [k, storage.getItem(k)!])),
    history: await stores.store.listHistory(),
    races: await stores.races.all(),
    board: await stores.boards.all(),
    calibrations: await stores.boards.calibrations(),
  };
}

type Check = Record<string, 'string' | 'number' | 'array' | 'object'>;

const isA = (v: unknown, type: Check[string]) =>
  type === 'array'
    ? Array.isArray(v)
    : type === 'object'
      ? !!v && typeof v === 'object' && !Array.isArray(v)
      : typeof v === type;

const allHave = (list: unknown, check: Check) =>
  Array.isArray(list) &&
  list.every(
    (e) =>
      isA(e, 'object') &&
      Object.entries(check).every(([k, t]) => isA((e as Record<string, unknown>)[k], t)),
  );

const NOT_A_BACKUP = 'This is not a Parborne backup file.';

/** Reads a backup file, and refuses it as a whole if any part of it is not as expected */
export function parseBackup(
  text: string,
): { ok: true; value: Backup } | { ok: false; error: string } {
  let v: Partial<Backup>;
  try {
    v = JSON.parse(text) as Partial<Backup>;
  } catch {
    return { ok: false, error: NOT_A_BACKUP };
  }
  if (v?.format !== BACKUP_FORMAT) return { ok: false, error: NOT_A_BACKUP };
  if (v.version !== BACKUP_VERSION) {
    return { ok: false, error: 'This backup is from a newer version of the app. Update the app.' };
  }
  const sound =
    isA(v.local, 'object') &&
    Object.entries(v.local!).every(([k, s]) => ownKey(k) && typeof s === 'string') &&
    allHave(v.history, { id: 'string', startedAt: 'number', samples: 'array', events: 'array' }) &&
    allHave(v.races, { id: 'string', course: 'string', seconds: 'number', trace: 'array' }) &&
    allHave(v.board, { id: 'string', course: 'string', trace: 'array', parTimes: 'array' }) &&
    allHave(v.calibrations, { id: 'string', recording: 'object' });
  return sound
    ? { ok: true, value: v as Backup }
    : { ok: false, error: 'The backup file is damaged.' };
}

/** Deletes every ride, time, board entry, and recording here that the backup does not hold */
async function dropOthers(backup: Backup, stores: Stores): Promise<void> {
  const drop = async (
    here: readonly { id: string }[],
    kept: readonly { id: string }[],
    remove: (id: string) => Promise<void>,
  ) => {
    const ids = new Set(kept.map((e) => e.id));
    for (const e of here) if (!ids.has(e.id)) await remove(e.id);
  };
  const { store, races, boards } = stores;
  await drop(await store.listHistory(), backup.history, (id) => store.deleteFromHistory(id));
  await drop(await races.all(), backup.races, (id) => races.delete(id));
  await drop(await boards.all(), backup.board, (id) => boards.delete(id));
  await drop(await boards.calibrations(), backup.calibrations, (id) =>
    boards.deleteCalibration(id),
  );
}

/**
 * Rides, times, and board entries are added to those here, or take their place with `replace`.
 * Settings, profile, and libraries are always replaced by those of the file. Reload the app
 * afterwards, as it holds the old values in memory.
 */
export async function restoreBackup(
  backup: Backup,
  stores: Stores,
  options: { replace?: boolean } = {},
): Promise<void> {
  // before the file's are added: the history holds only so many, and the old ones must not count
  if (options.replace) await dropOthers(backup, stores);
  for (const ride of backup.history) await stores.store.addToHistory(ride);
  for (const entry of backup.races) await stores.races.add(entry);
  for (const entry of backup.board) await stores.boards.add(entry);
  for (const record of backup.calibrations) await stores.boards.keepCalibration(record);
  // last, and all or nothing: the storage is small and may be full
  const storage = stores.local ?? localStorage;
  const before = localKeys(storage).map((k) => [k, storage.getItem(k)!] as const);
  const write = (entries: readonly (readonly [string, string])[]) => {
    for (const k of localKeys(storage)) storage.removeItem(k);
    for (const [k, v] of entries) storage.setItem(k, v);
  };
  try {
    write(Object.entries(backup.local));
  } catch (e) {
    write(before);
    throw e;
  }
}
