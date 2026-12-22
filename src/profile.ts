import { bandOf, estimateCp, seriesState, type PowerProfile } from './powerProfile';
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
  const { ftp, cp, wprime } = profile;
  const state = seriesState(profile.efforts);
  const est = estimateCp(profile.efforts);
  return {
    format: 'trainer-app-profile',
    version: 2,
    updatedAt: now.toISOString(),
    ...(appUrl ? { appUrl } : {}),
    ftp: ftp && {
      watts: ftp.value,
      source: ftp.source,
      date: ftp.date,
      ...(ftp.source === 'tested' ? { testedAt: ftp.date } : {}),
    },
    criticalPower: cp && { watts: cp.value, source: cp.source, date: cp.date },
    wPrimeKj: wprime && { kj: wprime.value, source: wprime.source, date: wprime.date },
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
      upToPctFtp: settings.zones.power,
      ...(ftp ? { upToW: boundaries(ftp.value, settings.zones.power) } : {}),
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
