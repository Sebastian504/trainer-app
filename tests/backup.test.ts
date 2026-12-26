import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { makeBackup, parseBackup, restoreBackup, type Stores } from '../src/backup';
import { IdbBoardStore } from '../src/boardStore';
import type { RaceEntry } from '../src/race';
import { IdbRaceStore } from '../src/raceStore';
import { DEVICES_KEY } from '../src/rememberedDevices';
import type { BoardEntry, CalibrationRecord } from '../src/score';
import { IdbStore } from '../src/storage';
import type { Ride } from '../src/types';

const ride: Ride = {
  id: 'ride-1',
  startedAt: 1000,
  samples: [{ t: 1000, power: 200, heartRate: 140, distance: 8, gear: 12, gradient: 1 }],
  events: [{ t: 1000, type: 'start' }],
  status: 'stopped',
};
const time = { id: 'ride-1', course: 'abc', seconds: 60, trace: [1], model: 1, date: 1 };
const entry = { id: 'ride-1', course: 'abc', date: 1, trace: [1], parTimes: [0] };
const record = { id: 'ride-2', recording: { power: [200], heartRate: [null] } };

/** A browser of its own: empty databases, and the one localStorage of the test */
const browser = (): Stores => ({
  store: new IdbStore(new IDBFactory()),
  races: new IdbRaceStore('races', new IDBFactory()),
  boards: new IdbBoardStore('board', new IDBFactory()),
});

async function filled(): Promise<Stores> {
  const s = browser();
  await s.store.addToHistory(ride);
  await s.races.add(time as unknown as RaceEntry);
  await s.boards.add({ ...entry, model: 1, parVersion: 1 } as unknown as BoardEntry);
  await s.boards.keepCalibration(record as unknown as CalibrationRecord);
  localStorage.setItem('trainer-app.settings', '{"riderMass":70}');
  localStorage.setItem('trainer-app.profile', '{"efforts":[]}');
  localStorage.setItem(DEVICES_KEY, '{"trainer":"x"}');
  localStorage.setItem('other-app.key', 'theirs');
  return s;
}

beforeEach(() => localStorage.clear());

describe('backup', () => {
  it('carries everything to an empty browser, but neither devices nor foreign keys', async () => {
    const from = await filled();
    const backup = await makeBackup(from);
    expect(Object.keys(backup.local).sort()).toEqual([
      'trainer-app.profile',
      'trainer-app.settings',
    ]);
    const parsed = parseBackup(JSON.stringify(backup));
    expect(parsed.ok).toBe(true);

    localStorage.clear();
    localStorage.setItem('other-app.key', 'kept');
    localStorage.setItem(DEVICES_KEY, '{"trainer":"here"}');
    localStorage.setItem('trainer-app.difficulty', '50'); // not in the backup: replaced
    const to = browser();
    if (parsed.ok) await restoreBackup(parsed.value, to);

    expect(await to.store.listHistory()).toEqual([ride]);
    expect(await to.races.all()).toEqual([time]);
    expect(await to.boards.all()).toHaveLength(1);
    expect(await to.boards.calibrations()).toEqual([record]);
    expect(localStorage.getItem('trainer-app.settings')).toBe('{"riderMass":70}');
    expect(localStorage.getItem('trainer-app.difficulty')).toBeNull();
    expect(localStorage.getItem('other-app.key')).toBe('kept');
    expect(localStorage.getItem(DEVICES_KEY)).toBe('{"trainer":"here"}');
  });

  it('adds rides to those already there', async () => {
    const backup = await makeBackup(await filled());
    const to = browser();
    await to.store.addToHistory({ ...ride, id: 'newer', startedAt: 2000 });
    await restoreBackup(backup, to);
    expect((await to.store.listHistory()).map((r) => r.id)).toEqual(['newer', 'ride-1']);
  });

  it('takes the place of the rides, times, and boards here when asked to', async () => {
    const backup = await makeBackup(await filled());
    const to = browser();
    for (let i = 0; i < 30; i++) {
      await to.store.addToHistory({ ...ride, id: `test-${i}`, startedAt: 2000 + i });
    }
    await to.races.add({ ...time, id: 'test', course: 'def' } as unknown as RaceEntry);
    await to.boards.add({ ...entry, id: 'test', model: 1, parVersion: 1 } as unknown as BoardEntry);
    await to.boards.keepCalibration({ ...record, id: 'test' } as unknown as CalibrationRecord);
    await restoreBackup(backup, to, { replace: true });
    // older than all that was there, and still kept
    expect((await to.store.listHistory()).map((r) => r.id)).toEqual(['ride-1']);
    expect((await to.races.all()).map((r) => r.id)).toEqual(['ride-1']);
    expect((await to.boards.all()).map((r) => r.id)).toEqual(['ride-1']);
    expect((await to.boards.calibrations()).map((r) => r.id)).toEqual(['ride-2']);
  });

  it.each([
    ['not JSON', 'hello'],
    ['another file', '{"format":"trainer-app-route"}'],
  ])('refuses %s', (_, text) => {
    expect(parseBackup(text)).toEqual({ ok: false, error: 'This is not a Parborne backup file.' });
  });

  it('refuses a damaged file, a newer one, and foreign keys', async () => {
    const good = await makeBackup(await filled());
    const bad = (change: object) => parseBackup(JSON.stringify({ ...good, ...change }));
    expect(bad({ history: [{ id: 1 }] })).toMatchObject({ error: 'The backup file is damaged.' });
    expect(bad({ local: { 'other-app.key': 'x' } })).toMatchObject({ ok: false });
    expect(bad({ local: { [DEVICES_KEY]: 'x' } })).toMatchObject({ ok: false });
    expect(bad({ version: 2 })).toMatchObject({ error: expect.stringContaining('newer') });
  });
});
