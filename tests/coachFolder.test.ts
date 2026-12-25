import { beforeEach, describe, expect, it } from 'vitest';
import { CoachFolder, classify, type DirH, type FileH } from '../src/coachFolder';
import { fileBase, normalizedPower, samplesCsv, summarizeRide } from '../src/rideSummary';
import { RouteLibrary } from '../src/routeLibrary';
import { DEFAULT_SETTINGS, type Ride, type Sample } from '../src/types';
import { WorkoutLibrary } from '../src/workoutLibrary';

// ---- an in-memory directory with the parts of the File System Access API we use ----

class MemFile implements FileH {
  kind = 'file' as const;
  data: string | Uint8Array = '';
  constructor(public name: string) {}
  async getFile() {
    const d = this.data;
    return { text: async () => (typeof d === 'string' ? d : new TextDecoder().decode(d)) };
  }
  async createWritable() {
    let buf: string | Uint8Array = '';
    return {
      write: async (d: string | Uint8Array) => {
        buf = d;
      },
      close: async () => {
        this.data = buf;
      },
    };
  }
}
class MemDir implements DirH {
  kind = 'directory' as const;
  entries = new Map<string, MemFile | MemDir>();
  constructor(public name: string) {}
  async getDirectoryHandle(name: string, opts?: { create?: boolean }) {
    let e = this.entries.get(name);
    if (!e && opts?.create) this.entries.set(name, (e = new MemDir(name)));
    if (!(e instanceof MemDir)) throw new Error(`no folder ${name}`);
    return e;
  }
  async getFileHandle(name: string, opts?: { create?: boolean }) {
    let e = this.entries.get(name);
    if (!e && opts?.create) this.entries.set(name, (e = new MemFile(name)));
    if (!(e instanceof MemFile)) throw new Error(`no file ${name}`);
    return e;
  }
  async removeEntry(name: string) {
    this.entries.delete(name);
  }
  async *values() {
    yield* [...this.entries.values()];
  }
  names(): string[] {
    return [...this.entries.keys()].sort();
  }
  put(name: string, data: string) {
    const f = new MemFile(name);
    f.data = data;
    this.entries.set(name, f);
  }
}
const sub = (d: MemDir, n: string) => d.entries.get(n) as MemDir;
const text = async (d: MemDir, n: string) => (await (d.entries.get(n) as MemFile).getFile()).text();

const WORKOUT = {
  name: 'Sweet spot',
  description: 'Two blocks',
  parameters: [{ id: 'ftp', label: 'FTP', unit: 'W', default: 200, min: 100, max: 400 }],
  segments: [
    { type: 'steady', name: 'Block', seconds: 600, watts: { param: 'ftp', factor: 0.9 } },
    { type: 'free', name: 'Cool-down', seconds: 300 },
  ],
};

function gpx(): string {
  const pts = Array.from({ length: 40 }, (_, i) => {
    const lat = (47 + i * 0.0003).toFixed(5);
    return `<trkpt lat="${lat}" lon="8.0"><ele>${(1000 + i * 3).toFixed(1)}</ele></trkpt>`;
  }).join('');
  return `<?xml version="1.0"?><gpx version="1.1"><trk><name>Test hill</name><trkseg>${pts}</trkseg></trk></gpx>`;
}

function libs() {
  const mem = new Map<string, string>();
  const storage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
  };
  return { workouts: new WorkoutLibrary(storage), routes: new RouteLibrary(storage, '/', fetch) };
}

const T0 = Date.parse('2026-12-19T15:22:00Z');
function ride(seconds = 120, extra: Partial<Ride> = {}): Ride {
  const samples: Sample[] = Array.from({ length: seconds }, (_, i) => ({
    t: T0 + i * 1000,
    power: 200,
    cadence: 90,
    heartRate: 140,
    speed: 8,
    distance: (i + 1) * 8,
    gear: 12,
    gradient: 0.02,
  }));
  return {
    id: 'r1',
    startedAt: T0,
    samples,
    events: [
      { t: T0, type: 'start' },
      { t: T0 + seconds * 1000, type: 'stop' },
    ],
    status: 'stopped',
    endedAt: T0 + seconds * 1000,
    ...extra,
  };
}

let root: MemDir;
let folder: CoachFolder;
beforeEach(() => {
  root = new MemDir('trainer');
  folder = new CoachFolder(root);
});

describe('coach folder: inbox', () => {
  it('writes the coach links skill next to it, and rewrites it only when it changed', async () => {
    await folder.setup('# skill', '# links');
    expect(await text(sub(root, 'coach-links'), 'SKILL.md')).toBe('# links');
    await folder.writeSkill('# skill', '# links 2');
    expect(await text(sub(root, 'coach-links'), 'SKILL.md')).toBe('# links 2');
  });

  it('sets up the folders and SKILL.md', async () => {
    await folder.setup('# skill');
    expect(root.names()).toEqual(['SKILL.md', 'inbox', 'rides']);
    expect(sub(root, 'inbox').names()).toEqual(['done', 'rejected']);
    expect(await text(root, 'SKILL.md')).toBe('# skill');
  });

  it('finds workouts and routes, then files them away when they are added', async () => {
    await folder.setup('x');
    const inbox = sub(root, 'inbox');
    inbox.put('ss.json', JSON.stringify(WORKOUT));
    inbox.put('hill.gpx', gpx());
    const { workouts, routes } = libs();
    const scan = await folder.scan(workouts, routes);
    expect(scan.rejected).toEqual([]);
    expect(scan.items.map((i) => [i.kind, i.title]).sort()).toEqual([
      ['route', 'Test hill'],
      ['workout', 'Sweet spot'],
    ]);
    expect(inbox.names()).toContain('ss.json'); // nothing moves before the rider says yes

    for (const item of scan.items)
      expect((await folder.accept(item, workouts, routes)).ok).toBe(true);
    expect(workouts.list().some((w) => w.def.name === 'Sweet spot')).toBe(true);
    expect(routes.list().map((r) => r.route.name)).toEqual(['Test hill']);
    expect(inbox.names()).toEqual(['done', 'rejected']);
    expect(sub(inbox, 'done').names()).toHaveLength(2);
  });

  it('files an item that is already in the library without asking', async () => {
    await folder.setup('x');
    const { workouts, routes } = libs();
    workouts.add(JSON.stringify(WORKOUT));
    sub(root, 'inbox').put('again.json', JSON.stringify(WORKOUT));
    const scan = await folder.scan(workouts, routes);
    expect(scan.items).toEqual([]);
    expect(sub(sub(root, 'inbox'), 'done').names()).toHaveLength(1);
  });

  it('moves a bad file to rejected/ with the reason', async () => {
    await folder.setup('x');
    const inbox = sub(root, 'inbox');
    inbox.put(
      'bad.json',
      JSON.stringify({ name: 'Bad', segments: [{ type: 'steady', seconds: 0, watts: 5 }] }),
    );
    inbox.put('notes.json', '{ nope');
    const scan = await folder.scan(libs().workouts, libs().routes);
    expect(scan.items).toEqual([]);
    expect(scan.rejected.map((r) => r.file).sort()).toEqual(['bad.json', 'notes.json']);
    const rej = sub(inbox, 'rejected');
    expect(rej.names()).toEqual([
      'bad.json',
      'bad.json.error.txt',
      'notes.json',
      'notes.json.error.txt',
    ]);
    expect(await text(rej, 'bad.json.error.txt')).toMatch(/segments\[0\]/);
    expect(inbox.names()).toEqual(['done', 'rejected']);
  });

  it('reports a GPX without elevation', () => {
    const r = classify('flat.gpx', gpx().replace(/<ele>[^<]*<\/ele>/g, ''));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/elevation/);
  });
});

describe('coach folder: rides and profile', () => {
  it('writes .fit, .csv, and .json for a ride', async () => {
    await folder.setup('x');
    const base = await folder.writeRide(ride(), DEFAULT_SETTINGS);
    expect(base).toMatch(/^2026-12-19-\d{4}-ride$/);
    const rides = sub(root, 'rides');
    expect(rides.names()).toEqual([`${base}.csv`, `${base}.fit`, `${base}.json`]);
    const summary = JSON.parse(await text(rides, `${base}.json`));
    expect(summary).toMatchObject({
      format: 'trainer-app-ride',
      kind: 'free',
      timerSeconds: 120,
      distanceM: 960,
      power: { avg: 200, max: 200 },
      files: { fit: `${base}.fit`, samplesCsv: `${base}.csv` },
    });
    const csv = (await text(rides, `${base}.csv`)).trim().split('\n');
    expect(csv).toHaveLength(121);
    expect(csv[0]).toContain('power_w');
    expect(csv[1]).toMatch(/^0,2026-12-19T15:22:00.000Z,200,90,140,28.8,8,12,2,/);
  });

  it('writes only the rides that are not in the folder yet, oldest first', async () => {
    await folder.setup('x');
    const older = ride(60, { id: 'a', startedAt: T0 - 86_400_000 });
    older.samples.forEach((s) => (s.t -= 86_400_000));
    const newer = ride(60, { id: 'b' });
    await folder.writeRide(newer, DEFAULT_SETTINGS);
    const n = await folder.writeMissing([newer, older], DEFAULT_SETTINGS); // history is newest first
    expect(n).toBe(1);
    expect(
      sub(root, 'rides')
        .names()
        .filter((x) => x.endsWith('.json')),
    ).toHaveLength(2);
    expect(await folder.writeMissing([newer, older], DEFAULT_SETTINGS)).toBe(0);
  });

  it('keeps two rides from the same minute apart', async () => {
    await folder.setup('x');
    const a = await folder.writeRide(ride(60, { id: 'a' }), DEFAULT_SETTINGS);
    const b = await folder.writeRide(ride(60, { id: 'b' }), DEFAULT_SETTINGS);
    expect(b).toBe(`${a}-2`);
    expect(sub(root, 'rides').names()).toHaveLength(6);
    // the same ride again overwrites its own files
    expect(await folder.writeRide(ride(60, { id: 'a' }), DEFAULT_SETTINGS)).toBe(a);
    expect(
      await folder.writeMissing([ride(60, { id: 'b' }), ride(60, { id: 'a' })], DEFAULT_SETTINGS),
    ).toBe(0);
    expect(sub(root, 'rides').names()).toHaveLength(6);
  });

  it('skips a ride that is not finished', async () => {
    await folder.setup('x');
    expect(await folder.writeMissing([ride(30, { status: 'running' })], DEFAULT_SETTINGS)).toBe(0);
  });

  it('writes the app address to profile.json, for coach links', async () => {
    await folder.writeProfile(
      DEFAULT_SETTINGS,
      { efforts: [] },
      'https://example.org/trainer-app/',
    );
    expect(JSON.parse(await text(root, 'profile.json')).appUrl).toBe(
      'https://example.org/trainer-app/',
    );
  });

  it('writes profile.json with the threshold power', async () => {
    await folder.writeProfile(
      { ...DEFAULT_SETTINGS, riderMass: 78 },
      {
        efforts: [],
        ability: {
          cp: 232,
          wprime: 15,
          measured: false,
          source: 'tested',
          date: '2026-12-12',
          confirmedAt: '2026-12-12T00:00:00.000Z',
        },
      },
    );
    const p = JSON.parse(await text(root, 'profile.json'));
    expect(p).toMatchObject({
      format: 'trainer-app-profile',
      riderMassKg: 78,
      ability: { state: 'entered', thresholdWatts: 232, wPrimeKj: 15, source: 'tested' },
    });
  });
});

describe('coach folder: logs', () => {
  it('writes a session log into logs/ and keeps only the newest 20', async () => {
    for (let i = 0; i < 22; i++) {
      await folder.writeLog(`202612${String(i + 1).padStart(2, '0')}T100000.log`, `log ${i}`);
    }
    const names = sub(root, 'logs').names();
    expect(names).toHaveLength(20);
    expect(names).not.toContain('20261201T100000.log');
    expect(await text(sub(root, 'logs'), '20261222T100000.log')).toBe('log 21');
  });
});

describe('coach folder: library', () => {
  it('lists workouts and routes for the coach, and only rewrites on a change', async () => {
    const { workouts, routes } = libs();
    workouts.add(JSON.stringify(WORKOUT));
    routes.add(gpx(), 'hill');
    expect(await folder.writeLibrary(workouts, routes)).toBe(true);
    const lib = JSON.parse(await text(root, 'library.json'));
    expect(lib.format).toBe('trainer-app-library');
    const ss = lib.workouts.find((w: { name: string }) => w.name === 'Sweet spot');
    expect(ss).toMatchObject({ builtIn: false, minutes: 15 });
    expect(ss.parameters[0]).toMatchObject({ id: 'ftp', default: 200, min: 100, max: 400 });
    expect(lib.workouts.some((w: { builtIn: boolean }) => w.builtIn)).toBe(true);
    expect(lib.routes).toEqual([
      expect.objectContaining({ id: 'user:1', name: 'Test hill', builtIn: false, lengthKm: 1.3 }),
    ]);
    expect(await folder.writeLibrary(workouts, routes)).toBe(false);
    workouts.add(JSON.stringify({ ...WORKOUT, name: 'Other' }));
    expect(await folder.writeLibrary(workouts, routes)).toBe(true);
  });
});

describe('ride summary', () => {
  it('computes normalised power from the 30 s rolling average', () => {
    const steady = ride(120).samples;
    expect(normalizedPower(steady)).toBeCloseTo(200, 5);
    expect(normalizedPower(steady.slice(0, 20))).toBeUndefined();
    // alternating 100/300 W: NP is above the 200 W average
    const hard = steady.map((s, i) => ({ ...s, power: i % 60 < 30 ? 100 : 300 }));
    expect(normalizedPower(hard)!).toBeGreaterThan(200);
  });

  it('derives intensity factor and TSS from the FTP', () => {
    const s = summarizeRide(ride(3600), DEFAULT_SETTINGS, { ftp: 200 });
    expect(s.power.intensityFactor).toBe(1);
    expect(s.power.tss).toBe(100);
  });

  it('names a route ride after its route and gives per-step workout stats', () => {
    const r = ride(900);
    r.route = {
      file: {
        format: 'trainer-app-route',
        version: 1,
        name: 'Col des Bordères',
        step: 25,
        elevation: [],
        lat: [],
        lon: [],
      },
      difficulty: 80,
      skipped: 123.4,
    };
    expect(fileBase(r)).toMatch(/-col-des-borderes$/);
    expect(summarizeRide(r, DEFAULT_SETTINGS).route).toMatchObject({
      name: 'Col des Bordères',
      difficultyPct: 80,
      skippedM: 123,
    });

    const w = ride(900);
    w.workout = {
      resolved: {
        name: 'Sweet spot',
        segments: [
          { type: 'steady', name: 'Block', seconds: 600, watts: 180, control: 'erg' },
          { type: 'free', name: 'Cool-down', seconds: 300 },
        ],
      },
      values: { ftp: 200 },
      skips: [],
    };
    const sw = summarizeRide(w, DEFAULT_SETTINGS).workout!;
    expect(sw.steps.map((x) => [x.name, x.seconds, x.targetWatts])).toEqual([
      ['Block', 600, 180],
      ['Cool-down', 300, undefined],
    ]);
    expect(sw.steps[0]!.power.avg).toBe(200);
  });

  it('writes empty cells for missing readings', () => {
    const r = ride(2);
    delete r.samples[1]!.heartRate;
    expect(samplesCsv(r).split('\n')[2]).toMatch(/^1,[^,]+,200,90,,/);
  });
});

describe('coach folder: workout library fields and the skill', () => {
  it('lists id, type, control, and whether the workout needs the rider’s numbers', async () => {
    const { workouts, routes } = libs();
    await folder.writeLibrary(workouts, routes);
    const lib = JSON.parse(await text(root, 'library.json'));
    const sweet = lib.workouts.find((w: { id: string }) => w.id === 'builtin:sweet-spot-blocks');
    expect(sweet).toMatchObject({
      name: 'Sweet spot blocks',
      type: 'tempo',
      builtIn: true,
      control: 'mixed',
      needsRidersNumbers: true,
    });
    expect(sweet.parameters[0]).toMatchObject({ id: 'ftp', source: 'ftp', default: 150 });
    const byFeel = lib.workouts.find((w: { id: string }) => w.id === 'builtin:endurance-by-feel');
    expect(byFeel.needsRidersNumbers).toBe(false);
    expect(lib.workouts).toHaveLength(17);
  });

  it('classifies an inbox file and shows its type, or Other', () => {
    const w = (extra: object) =>
      JSON.stringify({ name: 'x', segments: [{ type: 'free', seconds: 5 }], ...extra });
    const a = classify('a.json', w({ category: 'sprint' }));
    const b = classify('b.json', w({ category: 'nonsense' }));
    expect(a.ok && a.value.detail).toMatch(/^Sprint:/);
    expect(b.ok && b.value.detail).toMatch(/^Other:/);
  });

  it('writes profile.json with the ability and the efforts, and rewrites SKILL.md only when it changed', async () => {
    await folder.writeProfile(DEFAULT_SETTINGS, {
      efforts: [
        { id: 'a', seconds: 180, watts: 400, at: '2026-12-01T10:00:00Z', source: 'ride' },
        { id: 'b', seconds: 720, watts: 300, at: '2026-12-03T10:00:00Z', source: 'entered' },
      ],
      ability: {
        cp: 266,
        wprime: 25,
        measured: false,
        source: 'tested',
        date: '2026-12-03',
        confirmedAt: '2026-12-03T00:00:00.000Z',
      },
    });
    const p = JSON.parse(await text(root, 'profile.json'));
    expect(p.ability).toMatchObject({ thresholdWatts: 266, wPrimeKj: 25, date: '2026-12-03' });
    expect(p.cpEfforts).toHaveLength(2);
    expect(p.cpEfforts[0]).toMatchObject({ minutes: 3, band: 'short', counts: true });
    expect(p.cpSeries.estimate).toMatchObject({ complete: false });
    await folder.setup('old skill');
    await folder.writeSkill('new skill');
    expect(await text(root, 'SKILL.md')).toBe('new skill');
  });
});
