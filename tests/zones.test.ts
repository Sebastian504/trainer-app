import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Recorder } from '../src/recorder';
import { buildProfile } from '../src/profile';
import { emptyProfile } from '../src/powerProfile';
import { summarizeRide } from '../src/rideSummary';
import { loadSettings } from '../src/settings';
import { RideState } from '../src/state';
import { MemoryStore } from '../src/storage';
import { DEFAULT_SETTINGS, type Ride, type Sample } from '../src/types';
import {
  boundaries,
  DEFAULT_ZONES,
  highestHeld,
  hrZone,
  powerZone,
  timeInZone,
  zoneOf,
  type RideZones,
} from '../src/zones';

const z: RideZones = { ...DEFAULT_ZONES, ftp: 200, maxHr: 183 };

const samples = (values: Partial<Sample>[]): Sample[] =>
  values.map((v, i) => ({ t: (i + 1) * 1000, distance: 0, gear: 12, gradient: 0, ...v }));

beforeEach(() => localStorage.clear());

describe('zone boundaries (FR-22.1)', () => {
  it('are the percentages of the anchor, rounded', () => {
    expect(boundaries(200, DEFAULT_ZONES.power)).toEqual([110, 150, 180, 210, 240, 300]);
    expect(boundaries(183, DEFAULT_ZONES.hr)).toEqual([119, 148, 163, 178]);
  });

  it('put a value on a boundary in the lower zone', () => {
    expect(zoneOf(0, [110, 150])).toBe(1);
    expect(zoneOf(110, [110, 150])).toBe(1);
    expect(zoneOf(111, [110, 150])).toBe(2);
    expect(zoneOf(151, [110, 150])).toBe(3);
    expect(powerZone(301, z)).toBe(7);
    expect(hrZone(179, z)).toBe(5);
  });

  it('do not exist without their anchor', () => {
    const none = { ...DEFAULT_ZONES };
    expect(powerZone(200, none)).toBeUndefined();
    expect(hrZone(150, none)).toBeUndefined();
    expect(timeInZone(samples([{ power: 1 }]), 'power', none)).toBeUndefined();
  });
});

describe('time in zone (FR-22.8)', () => {
  it('counts the readings, with 0 W in Z1', () => {
    const s = samples([{ power: 0 }, { power: 100 }, {}, { power: 250 }]);
    expect(timeInZone(s, 'power', z)).toEqual([2, 0, 0, 0, 0, 1, 0]);
    expect(timeInZone(s, 'hr', z)).toBeUndefined();
  });
});

describe('a higher maximum heart rate (FR-22.4)', () => {
  const hr = (...v: (number | undefined)[]) => samples(v.map((heartRate) => ({ heartRate })));

  it('counts only what was held for 5 s', () => {
    expect(highestHeld(hr(150, 150, 210, 150, 150, 150))).toBe(150);
    expect(highestHeld(hr(186, 188, 187, 189, 190))).toBe(186);
    expect(highestHeld(hr(190, 190, undefined, 190, 190))).toBeUndefined();
  });
});

describe('the zones of a ride (FR-22.9)', () => {
  it('are stored at Start and used for the summary, whatever changes later', () => {
    vi.useFakeTimers();
    const rec = new Recorder(new RideState(DEFAULT_SETTINGS), new MemoryStore(), () => ({
      ...DEFAULT_SETTINGS,
    }));
    let now = z;
    rec.getZones = () => now;
    rec.start(0);
    now = { ...z, ftp: 400 };
    expect(rec.ride!.zones).toEqual(z);
    vi.useRealTimers();
  });

  const ride = (zones?: RideZones): Ride => ({
    id: 'r',
    startedAt: 0,
    samples: samples([{ power: 120, heartRate: 160 }]),
    events: [
      { t: 0, type: 'start' },
      { t: 1000, type: 'stop' },
    ],
    status: 'stopped',
    ...(zones ? { zones } : {}),
  });

  it('go into the ride summary, and are absent from older rides', () => {
    const doc = summarizeRide(ride(z), DEFAULT_SETTINGS);
    expect(doc.zones?.power?.seconds).toEqual([0, 1, 0, 0, 0, 0, 0]);
    expect(doc.zones?.heartRate?.upToBpm).toEqual([119, 148, 163, 178]);
    expect(summarizeRide(ride(), DEFAULT_SETTINGS).zones).toBeUndefined();
  });

  it('go into profile.json', () => {
    const doc = buildProfile(
      { ...DEFAULT_SETTINGS, maxHr: 183 },
      {
        ...emptyProfile(),
        ability: {
          cp: 200,
          wprime: 15,
          measured: false,
          source: 'entered',
          date: '2026-12-01',
          confirmedAt: '2026-12-01T00:00:00.000Z',
        },
      },
    );
    expect(doc.maxHeartRate).toBe(183);
    expect(doc.powerZones.upToW).toEqual([110, 150, 180, 210, 240, 300]);
    expect(doc.heartRateZones.upToBpm).toEqual([119, 148, 163, 178]);
  });
});

describe('stored zones', () => {
  it('load from settings without them, and drop what is not usable', () => {
    expect(loadSettings().zones).toEqual(DEFAULT_ZONES);
    localStorage.setItem(
      'trainer-app.settings',
      JSON.stringify({ maxHr: 20, zones: { power: [1, 2], hr: [60, 70, 80, 90] } }),
    );
    const s = loadSettings();
    expect(s.maxHr).toBeUndefined();
    expect(s.zones).toEqual({ power: DEFAULT_ZONES.power, hr: [60, 70, 80, 90] });
  });
});
