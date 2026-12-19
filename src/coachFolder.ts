import { buildFit } from './fit';
import { buildProfile, type TestedFtp } from './profile';
import { fileBase, samplesCsv, summarizeRide } from './rideSummary';
import { parseRouteText } from './route';
import type { Ride, Settings } from './types';
import { parseWorkout, type Result } from './workout';
import type { RouteLibrary } from './routeLibrary';
import type { WorkoutLibrary } from './workoutLibrary';

// ---- the part of the File System Access API we use, so tests can bring a fake ----

export interface WritableH {
  write(data: string | Uint8Array): Promise<void>;
  close(): Promise<void>;
}
export interface FileH {
  kind: 'file';
  name: string;
  getFile(): Promise<{ text(): Promise<string> }>;
  createWritable(): Promise<WritableH>;
}
export interface DirH {
  kind: 'directory';
  name: string;
  getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<DirH>;
  getFileHandle(name: string, opts?: { create?: boolean }): Promise<FileH>;
  removeEntry(name: string): Promise<void>;
  values(): AsyncIterable<FileH | DirH>;
}

export const MAX_INBOX_BYTES = 12 * 1024 * 1024;

export interface InboxItem {
  /** File name in inbox/ */
  file: string;
  kind: 'workout' | 'route';
  title: string;
  detail: string;
  text: string;
  /** Already in the library: filed away without asking */
  duplicate: boolean;
}

export interface ScanResult {
  items: InboxItem[];
  /** Files that were not valid, moved to inbox/rejected/ with a .error.txt next to them */
  rejected: { file: string; error: string }[];
}

const stamp = (d = new Date()) => d.toISOString().replace(/[-:]/g, '').slice(0, 15);

async function write(dir: DirH, name: string, data: string | Uint8Array): Promise<void> {
  const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
  await w.write(data);
  await w.close();
}

async function exists(dir: DirH, name: string): Promise<boolean> {
  try {
    await dir.getFileHandle(name);
    return true;
  } catch {
    return false;
  }
}

/** Reads and writes the layout the coach folder SKILL.md describes. */
export class CoachFolder {
  constructor(readonly root: DirH) {}

  get name(): string {
    return this.root.name;
  }

  async layout() {
    const inbox = await this.root.getDirectoryHandle('inbox', { create: true });
    return {
      inbox,
      done: await inbox.getDirectoryHandle('done', { create: true }),
      rejected: await inbox.getDirectoryHandle('rejected', { create: true }),
      rides: await this.root.getDirectoryHandle('rides', { create: true }),
    };
  }

  /** Create the folders and put the instructions for the harness next to them */
  async setup(skill: string): Promise<void> {
    await this.layout();
    await write(this.root, 'SKILL.md', skill);
  }

  // ---- inbox: workouts and routes dropped by a coach or agent ----

  async scan(workouts: WorkoutLibrary, routes: RouteLibrary): Promise<ScanResult> {
    const { inbox, done, rejected } = await this.layout();
    const items: InboxItem[] = [];
    const bad: ScanResult['rejected'] = [];
    const known = workouts.list().map((w) => JSON.stringify(w.source));
    const knownRoutes = routes
      .list()
      .map((r) => `${r.route.name}|${r.route.length}|${r.route.ascent}`);

    for await (const e of inbox.values()) {
      if (e.kind !== 'file' || e.name.startsWith('.')) continue;
      const file = await (e as FileH).getFile();
      const text = await file.text();
      const verdict = classify(e.name, text);
      if (!verdict.ok) {
        bad.push({ file: e.name, error: verdict.error });
        await write(rejected, `${e.name}.error.txt`, `${verdict.error}\n`);
        await write(rejected, e.name, text);
        await inbox.removeEntry(e.name);
        continue;
      }
      const v = verdict.value;
      const duplicate =
        v.kind === 'workout'
          ? known.includes(JSON.stringify(JSON.parse(text)))
          : knownRoutes.includes(v.key);
      const item: InboxItem = {
        file: e.name,
        kind: v.kind,
        title: v.title,
        detail: v.detail,
        text,
        duplicate,
      };
      if (duplicate) await this.fileAway(inbox, done, item);
      else items.push(item);
    }
    return { items, rejected: bad };
  }

  /** Put the item into its library and move the file to inbox/done/ */
  async accept(
    item: InboxItem,
    workouts: WorkoutLibrary,
    routes: RouteLibrary,
  ): Promise<Result<true>> {
    const added =
      item.kind === 'workout'
        ? workouts.add(item.text)
        : routes.add(item.text, item.file.replace(/\.[^.]+$/, ''));
    if (!added.ok) return added;
    const { inbox, done } = await this.layout();
    await this.fileAway(inbox, done, item);
    return { ok: true, value: true };
  }

  private async fileAway(inbox: DirH, done: DirH, item: InboxItem): Promise<void> {
    await write(done, `${stamp()}-${item.file}`, item.text);
    await inbox.removeEntry(item.file);
  }

  // ---- results: rides and the rider's profile ----

  /** The file name for a ride: the minute and name, with -2, -3 for another ride in the same minute */
  private async slot(rides: DirH, ride: Ride): Promise<{ base: string; present: boolean }> {
    const stem = fileBase(ride);
    for (let n = 1; ; n++) {
      const base = n === 1 ? stem : `${stem}-${n}`;
      if (!(await exists(rides, `${base}.json`))) return { base, present: false };
      try {
        const f = await (await rides.getFileHandle(`${base}.json`)).getFile();
        if ((JSON.parse(await f.text()) as { id?: string }).id === ride.id)
          return { base, present: true };
      } catch {
        // unreadable: treat the name as taken
      }
    }
  }

  async writeRide(ride: Ride, settings: Settings, ftp?: TestedFtp): Promise<string> {
    const { rides } = await this.layout();
    const { base } = await this.slot(rides, ride);
    const summary = summarizeRide(ride, settings, {
      fitFile: `${base}.fit`,
      csvFile: `${base}.csv`,
      ftp: ftp?.watts,
    });
    await write(rides, `${base}.fit`, buildFit(ride, settings));
    await write(rides, `${base}.csv`, samplesCsv(ride));
    // the summary goes last: a summary file means the other two are complete
    await write(rides, `${base}.json`, `${JSON.stringify(summary, null, 2)}\n`);
    return base;
  }

  /** Rides not in the folder yet (by file name), oldest first. Returns how many were written. */
  async writeMissing(list: Ride[], settings: Settings, ftp?: TestedFtp): Promise<number> {
    const { rides } = await this.layout();
    let n = 0;
    for (const ride of [...list].reverse()) {
      if (ride.status !== 'stopped' || ride.samples.length === 0) continue;
      if ((await this.slot(rides, ride)).present) continue;
      await this.writeRide(ride, settings, ftp);
      n++;
    }
    return n;
  }

  async writeProfile(settings: Settings, ftp?: TestedFtp): Promise<void> {
    await write(
      this.root,
      'profile.json',
      `${JSON.stringify(buildProfile(settings, ftp), null, 2)}\n`,
    );
  }
}

/** Decide what a dropped file is. Workouts and routes are checked by the same code as the importers. */
export function classify(
  name: string,
  text: string,
): Result<{ kind: 'workout' | 'route'; title: string; detail: string; key: string }> {
  if (text.length > MAX_INBOX_BYTES) return { ok: false, error: 'The file is larger than 12 MB' };
  const base = name.replace(/\.[^.]+$/, '');
  const trimmed = text.trimStart();
  let route = trimmed.startsWith('<') || /\.gpx$/i.test(name);
  if (!route && trimmed.startsWith('{')) {
    try {
      route = (JSON.parse(text) as { format?: unknown }).format === 'trainer-app-route';
    } catch {
      return { ok: false, error: 'The file is not valid JSON' };
    }
  }
  if (route) {
    const r = parseRouteText(text, base);
    if (!r.ok) return { ok: false, error: `Route: ${r.error}` };
    const x = r.value.route;
    return {
      ok: true,
      value: {
        kind: 'route',
        title: x.name,
        detail: `${(x.length / 1000).toFixed(1)} km, +${Math.round(x.ascent)} m`,
        key: `${x.name}|${x.length}|${x.ascent}`,
      },
    };
  }
  const w = parseWorkout(text);
  if (!w.ok) return { ok: false, error: `Workout: ${w.error}` };
  return {
    ok: true,
    value: {
      kind: 'workout',
      title: w.value.name,
      detail: w.value.description ?? 'Structured workout',
      key: w.value.name,
    },
  };
}
