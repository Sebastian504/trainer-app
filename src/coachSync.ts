import { CoachFolder, type DirH, type InboxItem } from './coachFolder';
import { logFileName } from './diagnostics';
import type { ProfileStore } from './powerProfile';
import type { RouteLibrary } from './routeLibrary';
import type { Ride, Settings } from './types';
import type { WorkoutLibrary } from './workoutLibrary';

const DB = 'trainer-app-coach';
const STORE = 'handle';

/** The browser's directory handle, with the permission calls of the File System Access API */
interface PermHandle extends DirH {
  queryPermission(d: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission(d: { mode: 'readwrite' }): Promise<PermissionState>;
}

export type CoachState = 'unsupported' | 'none' | 'needs-permission' | 'ready';

/** Chromium browsers (Chrome, Edge, Chromium) on a computer have this; Firefox, Safari, and phones do not */
export function folderSupported(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onsuccess = () => res(open.result);
    open.onerror = () => rej(open.error);
  });
}
async function idbOp<T>(
  mode: IDBTransactionMode,
  f: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await idb();
  return new Promise((res, rej) => {
    const r = f(db.transaction(STORE, mode).objectStore(STORE));
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export interface CoachDeps {
  workouts: WorkoutLibrary;
  routes: RouteLibrary;
  profile: ProfileStore;
  getSettings: () => Settings;
  getHistory: () => Promise<Ride[]>;
  /** SKILL.md written into the folder */
  skill: string;
  /** coach-links/SKILL.md written into the folder */
  linksSkill?: string;
  /** The address the app is served from, written to profile.json for coach links */
  appUrl?: string;
}

/**
 * The shared folder between the app and a local harness (coach folder): holds the chosen
 * directory and its permission, looks for new workouts and routes, and writes rides.
 */
export class CoachSync {
  state: CoachState = folderSupported() ? 'none' : 'unsupported';
  folder?: CoachFolder;
  private handle?: PermHandle;
  /** New items waiting for the rider's answer */
  pending: InboxItem[] = [];
  /** Shown once, e.g. "Added 2 items" or what went wrong */
  message?: string;
  private dismissed = new Set<string>();
  private busy = false;
  private listeners = new Set<() => void>();

  constructor(private deps: CoachDeps) {}

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit(): void {
    this.listeners.forEach((f) => f());
  }
  private say(m: string): void {
    this.message = m;
    this.emit();
  }
  clearMessage(): void {
    this.message = undefined;
    this.emit();
  }

  /** At launch: pick up the folder chosen earlier, if the browser still lets us in */
  async init(): Promise<void> {
    if (this.state === 'unsupported') return;
    try {
      const h = (await idbOp('readonly', (s) => s.get('dir'))) as PermHandle | undefined;
      if (!h) return;
      this.handle = h;
      this.folder = new CoachFolder(h);
      this.state =
        (await h.queryPermission({ mode: 'readwrite' })) === 'granted'
          ? 'ready'
          : 'needs-permission';
    } catch {
      this.state = 'none';
    }
    this.emit();
    if (this.state === 'ready') {
      await this.refreshFiles();
      await this.check();
      await this.writeLibrary();
    }
  }

  /** SKILL.md and profile.json of an existing folder follow the app (a changed skill, a new FTP) */
  private async refreshFiles(): Promise<void> {
    try {
      await this.folder?.writeSkill(this.deps.skill, this.deps.linksSkill);
      await this.folder?.writeProfile(
        this.deps.getSettings(),
        this.deps.profile.profile,
        this.deps.appUrl,
      );
    } catch (e) {
      this.lostAccess(e);
    }
  }

  /** Must run from a click */
  async choose(): Promise<void> {
    try {
      const picker = (window as unknown as { showDirectoryPicker(o: object): Promise<PermHandle> })
        .showDirectoryPicker;
      const h = await picker.call(window, { id: 'trainer-coach', mode: 'readwrite' });
      await this.adopt(h);
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return; // the rider cancelled
      this.say(`Could not use that folder: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /** Use this directory as the coach folder: remember it, set it up, and write the history to it */
  async adopt(h: PermHandle): Promise<void> {
    await idbOp('readwrite', (s) => s.put(h, 'dir'));
    this.handle = h;
    this.folder = new CoachFolder(h);
    this.state = 'ready';
    this.dismissed.clear();
    await this.folder.setup(this.deps.skill, this.deps.linksSkill);
    const settings = this.deps.getSettings();
    const ftp = this.deps.profile.profile.ftp?.value;
    // Rides from before the folder was chosen go in at once
    const n = await this.folder.writeMissing(await this.deps.getHistory(), settings, ftp);
    await this.folder.writeProfile(settings, this.deps.profile.profile, this.deps.appUrl);
    await this.writeLibrary();
    this.say(
      n > 0
        ? `Coach folder ready. ${n} earlier ${n === 1 ? 'ride was' : 'rides were'} written to it.`
        : 'Coach folder ready.',
    );
    await this.check();
  }

  /** Must run from a click: the browser asks again after a restart */
  async reconnect(): Promise<void> {
    if (!this.handle) return;
    const ok = (await this.handle.requestPermission({ mode: 'readwrite' })) === 'granted';
    this.state = ok ? 'ready' : 'needs-permission';
    this.emit();
    if (ok) await this.check();
  }

  async forget(): Promise<void> {
    await idbOp('readwrite', (s) => s.delete('dir')).catch(() => undefined);
    this.handle = undefined;
    this.folder = undefined;
    this.pending = [];
    this.state = folderSupported() ? 'none' : 'unsupported';
    this.emit();
  }

  /** Start was pressed: the click lets us ask the browser for access again, then look in inbox/ */
  async beforeStart(): Promise<void> {
    if (this.state === 'needs-permission') await this.reconnect().catch(() => undefined);
    else {
      await this.check();
      await this.writeLibrary();
    }
  }

  /** library.json: what the rider can ride. Only rewritten when it changed. */
  private async writeLibrary(): Promise<void> {
    if (this.state !== 'ready' || !this.folder) return;
    try {
      await this.folder.writeLibrary(this.deps.workouts, this.deps.routes);
    } catch (e) {
      this.lostAccess(e);
    }
  }

  /** Look in inbox/ for new workouts and routes */
  async check(): Promise<void> {
    if (this.state !== 'ready' || !this.folder || this.busy) return;
    this.busy = true;
    try {
      const scan = await this.folder.scan(this.deps.workouts, this.deps.routes);
      this.pending = scan.items.filter((i) => !this.dismissed.has(i.file));
      if (scan.rejected.length > 0) {
        this.message = `${scan.rejected.length} file${scan.rejected.length === 1 ? '' : 's'} in the coach folder could not be read: see inbox/rejected/.`;
      }
    } catch (e) {
      this.lostAccess(e);
    } finally {
      this.busy = false;
      this.emit();
    }
  }

  /** Add the waiting items to the libraries */
  async addPending(): Promise<void> {
    const folder = this.folder;
    if (!folder) return;
    let added = 0;
    const failed: string[] = [];
    for (const item of this.pending) {
      try {
        const r = await folder.accept(item, this.deps.workouts, this.deps.routes);
        if (r.ok) added++;
        else failed.push(`${item.title}: ${r.error}`);
      } catch (e) {
        this.lostAccess(e);
        return;
      }
    }
    this.pending = [];
    await this.writeLibrary();
    this.say(
      failed.length
        ? `Added ${added}. Not added: ${failed.join('; ')}`
        : `Added ${added} to your library.`,
    );
  }

  /** "Later": do not ask again until the app is reloaded */
  later(): void {
    for (const i of this.pending) this.dismissed.add(i.file);
    this.pending = [];
    this.emit();
  }

  /** After Stop: the ride, as .fit, .csv, and .json, and the current profile.json */
  async onRideSaved(ride: Ride): Promise<void> {
    if (this.state !== 'ready' || !this.folder) return;
    try {
      const settings = this.deps.getSettings();
      await this.folder.writeRide(ride, settings, this.deps.profile.profile.ftp?.value);
      await this.folder.writeProfile(settings, this.deps.profile.profile, this.deps.appUrl);
    } catch (e) {
      this.lostAccess(e);
    }
  }

  /** The power profile changed (FTP, CP, W′, or an effort): keep profile.json current */
  async onProfileChanged(): Promise<void> {
    if (this.state !== 'ready' || !this.folder) return;
    try {
      await this.folder.writeProfile(
        this.deps.getSettings(),
        this.deps.profile.profile,
        this.deps.appUrl,
      );
    } catch (e) {
      this.lostAccess(e);
    }
  }

  /** Connection events and errors of this app session, for the coach to read in logs/ */
  async onDiagnostics(text: string, startedAt: Date): Promise<void> {
    if (this.state !== 'ready' || !this.folder) return;
    try {
      await this.folder.writeLog(logFileName(startedAt), text);
    } catch {
      // A log is a courtesy: never bother the rider about it
    }
  }

  /** The "Save history to folder" button, and what the first connection does */
  async writeHistory(): Promise<void> {
    if (this.state !== 'ready' || !this.folder) return;
    try {
      const n = await this.folder.writeMissing(
        await this.deps.getHistory(),
        this.deps.getSettings(),
        this.deps.profile.profile.ftp?.value,
      );
      this.say(
        n > 0
          ? `${n} ride${n === 1 ? '' : 's'} written to the coach folder.`
          : 'The folder already has all your rides.',
      );
    } catch (e) {
      this.lostAccess(e);
    }
  }

  /** The folder was moved or access was withdrawn */
  private lostAccess(e: unknown): void {
    this.state = 'needs-permission';
    this.say(
      `The coach folder is not reachable (${e instanceof Error ? e.message : String(e)}). Open ☰ → Coach folder to reconnect.`,
    );
  }
}
