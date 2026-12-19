import type { Settings } from './types';

const KEY = 'trainer-app.ftp';

export interface TestedFtp {
  watts: number;
  /** ISO date of the test ride */
  testedAt: string;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function loadFtp(storage: Store = localStorage): TestedFtp | undefined {
  try {
    const v = JSON.parse(storage.getItem(KEY) ?? 'null');
    return v && Number.isFinite(v.watts) && typeof v.testedAt === 'string' ? v : undefined;
  } catch {
    return undefined;
  }
}

export function saveFtp(v: TestedFtp, storage: Store = localStorage): void {
  storage.setItem(KEY, JSON.stringify(v));
}

/** The facts about the rider a coach wants, written to the coach folder as profile.json */
export function buildProfile(settings: Settings, ftp: TestedFtp | undefined, now = new Date()) {
  return {
    format: 'trainer-app-profile',
    version: 1,
    updatedAt: now.toISOString(),
    ftp: ftp && {
      watts: ftp.watts,
      testedAt: ftp.testedAt,
      source: 'FTP test workout, 95 % of the 20 min average',
    },
    riderMassKg: settings.riderMass,
    bikeMassKg: settings.bikeMass,
    chainringTeeth: settings.chainring,
    cogTeeth: settings.cog,
    gearPreset: settings.gearPreset,
  };
}
