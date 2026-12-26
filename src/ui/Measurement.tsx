import { fitAbility } from '../ability';
import {
  currentCalibration,
  FROM_TEST,
  MONTHS,
  type CalibrationEffort,
  type PowerProfile,
  type RaceKind,
} from '../powerProfile';
import { formatRaceTime } from '../race';

const NAME: Record<RaceKind, string> = { short: 'Short', long: 'Long' };

export const shortDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};

function Slot({ kind, effort }: { kind: RaceKind; effort?: CalibrationEffort }) {
  return (
    <li class={effort ? 'done' : undefined}>
      <span aria-hidden="true">{effort ? '✓' : '○'}</span>
      <strong>{NAME[kind]}</strong>
      {effort ? (
        <span>
          {effort.watts} W for {formatRaceTime(effort.seconds).replace(/\.\d$/, '')} ·{' '}
          {effort.course === FROM_TEST ? 'test' : 'race'} on {shortDate(effort.at)}
        </span>
      ) : (
        <span class="hint">not ridden</span>
      )}
    </li>
  );
}

/**
 * The two efforts that measure the threshold power, a race or a test each (FR-28.2): what is there,
 * and why the two do not fit, if they do not.
 */
export function Measurement({ profile }: { profile: PowerProfile }) {
  const { short, long } = currentCalibration(profile, Date.now());
  const fit = short && long ? fitAbility(short, long) : undefined;
  return (
    <>
      <ul class="pp-slots" aria-label="Measurement">
        <Slot kind="short" effort={short} />
        <Slot kind="long" effort={long} />
      </ul>
      {fit && !fit.ok && profile.ability?.measured !== true && <p class="warn">{fit.message}</p>}
    </>
  );
}
