import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { IdbBoardStore, MemoryBoardStore, type BoardStore } from '../src/boardStore';
import type { CalibrationRecord } from '../src/score';

const record: CalibrationRecord = {
  id: 'ride-1',
  course: 'abc',
  route: 'builtin:tokyo',
  date: 1,
  seconds: 2,
  model: 1,
  riderMass: 75,
  bikeMass: 9,
  cda: 0.32,
  crr: 0.004,
  recording: { power: [200, null], heartRate: [120, 121] },
};

describe.each<[string, () => BoardStore]>([
  ['memory', () => new MemoryBoardStore()],
  ['IndexedDB', () => new IdbBoardStore('board', new IDBFactory())],
])('the %s board store', (_, make) => {
  it('keeps and deletes calibration recordings', async () => {
    const store = make();
    await store.keepCalibration(record);
    await store.keepCalibration(record);
    expect(await store.calibrations()).toEqual([record]);
    expect(await store.all()).toEqual([]);
    await store.deleteCalibration(record.id);
    expect(await store.calibrations()).toEqual([]);
  });
});

describe('the board database', () => {
  it('keeps the races of the version without recordings', async () => {
    const factory = new IDBFactory();
    await new Promise<void>((res, rej) => {
      const open = factory.open('board', 1);
      open.onupgradeneeded = () => {
        open.result.createObjectStore('entries', { keyPath: 'id' }).put({ id: 'old' });
      };
      open.onsuccess = () => {
        open.result.close();
        res();
      };
      open.onerror = () => rej(open.error);
    });
    const store = new IdbBoardStore('board', factory);
    expect(await store.all()).toEqual([{ id: 'old' }]);
    expect(await store.calibrations()).toEqual([]);
  });
});
