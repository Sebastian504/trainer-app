import { stateOf } from './ability';
import {
  bandOf,
  estimateCp,
  seriesState,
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
  const state = seriesState(profile.efforts);
  const est = estimateCp(profile.efforts);
  return {
    format: 'trainer-app-profile',
    version: 3,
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
      counts: Object.values(state.used).some((u) => u.id === e.id),
    })),
    cpSeries: {
      estimate: est.ok
        ? { cpWatts: est.cp, wPrimeKj: est.wprime, complete: est.complete }
        : { problem: est.message },
    },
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
