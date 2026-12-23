/**
 * What the app knows about each trainer (FR-26), kept on the device under the trainer's Bluetooth
 * name. Two trainers with the same name share a profile.
 */
import type { InclinationRange } from './gearing';

export const DEFAULT_TRAINER_MASS = 75;
export const TRAINERS_KEY = 'trainer-app.trainers';
export const UNNAMED_TRAINER = 'Unnamed trainer';

/** From the Device Information service, where the trainer offers it */
export interface DeviceInfo {
  manufacturer?: string;
  model?: string;
  firmware?: string;
}

export interface MaxGradient {
  /** Percent */
  pct: number;
  /** The rider stopped the test first: the trainer delivers this or more */
  atLeast?: boolean;
}

export interface TrainerProfile extends DeviceInfo {
  /** kg */
  trainerMass: number;
  maxGradient?: MaxGradient;
  /** Unix ms of the test */
  testedAt?: number;
}

interface Stored {
  /** The trainer mass setting from before profiles, until the first profile takes it */
  initialMass?: number;
  profiles: Record<string, TrainerProfile>;
}

export type ProfileStorage = Pick<Storage, 'getItem' | 'setItem'>;

export class TrainerProfiles {
  private data: Stored;

  /** @param oldSetting the trainer mass setting, taken over once when the app is updated */
  constructor(
    private storage: ProfileStorage,
    oldSetting?: number,
    private key = TRAINERS_KEY,
  ) {
    const saved = read(storage, key);
    this.data = saved ?? {
      profiles: {},
      ...(oldSetting !== undefined && oldSetting > 0 ? { initialMass: oldSetting } : {}),
    };
    if (!saved) this.save();
  }

  get(name: string): TrainerProfile | undefined {
    return this.data.profiles[name];
  }

  /** The profile of a trainer that connects; a new one gets the defaults */
  connect(name: string, info: DeviceInfo = {}): { profile: TrainerProfile; isNew: boolean } {
    const old = this.get(name);
    const profile = {
      ...(old ?? { trainerMass: this.data.initialMass ?? DEFAULT_TRAINER_MASS }),
      ...info,
    };
    delete this.data.initialMass;
    this.data.profiles[name] = profile;
    this.save();
    return { profile, isNew: !old };
  }

  update(name: string, change: Partial<TrainerProfile>): TrainerProfile {
    const profile = { ...(this.get(name) ?? { trainerMass: DEFAULT_TRAINER_MASS }), ...change };
    this.data.profiles[name] = profile;
    this.save();
    return profile;
  }

  delete(name: string): void {
    delete this.data.profiles[name];
    this.save();
  }

  private save(): void {
    try {
      this.storage.setItem(this.key, JSON.stringify(this.data));
    } catch {
      // full or blocked: the profiles last until the app is closed
    }
  }
}

function read(storage: ProfileStorage, key: string): Stored | undefined {
  try {
    const v = JSON.parse(storage.getItem(key) ?? 'null') as Stored | null;
    if (!v || typeof v.profiles !== 'object') return undefined;
    for (const p of Object.values(v.profiles)) {
      if (!(p.trainerMass > 0)) p.trainerMass = DEFAULT_TRAINER_MASS;
    }
    return v;
  } catch {
    return undefined;
  }
}

/**
 * The range the resistance is limited to: a measured highest gradient replaces the reported one.
 * A test the rider stopped only says "this or more", so it never lowers the reported maximum.
 */
export function effectiveRange(
  reported: InclinationRange,
  profile: TrainerProfile | undefined,
): InclinationRange {
  const max = profile?.maxGradient;
  if (!max) return reported;
  return {
    minPct: reported.minPct,
    maxPct: max.atLeast ? Math.max(reported.maxPct, max.pct) : max.pct,
  };
}
