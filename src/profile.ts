import { stateOf } from './ability';
import {
  bandOf,
  currentCalibration,
  FROM_TEST,
  threshold,
  wprimeKj,
  type PowerProfile,
} from './powerProfile';
import type { Settings } from './types';
import { boundaries } from './zones';

/** The facts about the rider a coach wants, written to the coach folder as profile.json */
export function buildProfile(
  settings: Settings,
  profile: PowerProfile,
  now = new Date(),
  /** The address the app is served from, the base of coach links (FR-16.10) */
  appUrl?: string,
) {
  const a = profile.ability;
  const watts = threshold(profile, now.getTime());
  const used = currentCalibration(profile, now.getTime());
  return {
    format: 'trainer-app-profile',
    version: 4,
    updatedAt: now.toISOString(),
    ...(appUrl ? { appUrl } : {}),
    // threshold power: critical power, the one number for training and racing (FR-28)
    ability: a && {
      state: stateOf(a, now.getTime()),
      thresholdWatts: watts,
      wPrimeKj: wprimeKj(profile, now.getTime()),
      source: a.source,
      date: a.date,
    },
    cpEfforts: profile.efforts.map((e) => ({
      minutes: Math.round((e.seconds / 60) * 10) / 10,
      watts: e.watts,
      at: e.at,
      source: e.source,
      band: bandOf(e.seconds),
      counts: [used.short, used.long].some(
        (u) => u?.course === FROM_TEST && u.at === e.at && u.watts === e.watts,
      ),
    })),
    maxHeartRate: settings.maxHr,
    // percentages always; watts and bpm once there is something to take them of
    powerZones: {
      upToPctThreshold: settings.zones.power,
      ...(watts ? { upToW: boundaries(watts, settings.zones.power) } : {}),
    },
    heartRateZones: {
      upToPctMax: settings.zones.hr,
      ...(settings.maxHr ? { upToBpm: boundaries(settings.maxHr, settings.zones.hr) } : {}),
    },
    riderMassKg: settings.riderMass,
    bikeMassKg: settings.bikeMass,
    gearing: settings.gearing,
    ...(settings.gearing === 'physical'
      ? {}
      : {
          chainringTeeth: settings.chainring,
          cogTeeth: settings.cog,
          gearPreset: settings.gearPreset,
        }),
  };
}
