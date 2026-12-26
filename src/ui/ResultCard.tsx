import type { Controller } from '../controller';
import { bandOf, currentCalibration, effortLabel, FROM_TEST } from '../powerProfile';
import { clock, dash } from './format';
import { Measurement } from './Measurement';

/**
 * The result of a 20 min effort, a ramp, or a test effort. A threshold power is set only by the
 * rider's choice (FR-13.12); a test effort fills its half of the measurement (FR-28.2). A measured threshold power is only raised, by the ride itself.
 */
export function ResultCard({ c }: { c: Controller }) {
  const r = c.ftpResult;
  if (!r) return null;
  const profile = c.profile.profile;
  const cp = r.kind === 'cp';
  const effort = r.cp?.effort;
  const kind = effort && bandOf(effort.seconds);
  const counted = kind && currentCalibration(profile, Date.now())[kind];
  const measured = !!profile.ability?.measured;
  const canStore = !measured && !cp && r.estimate !== undefined;
  const current = c.profile.threshold;
  const watts = (v: number | undefined) => (v === undefined ? dash : `${v.toFixed(0)} W`);

  return (
    <div
      class="overlay"
      role="dialog"
      aria-label={cp ? 'Test effort result' : 'Threshold test result'}
    >
      <div class="panel">
        <h2>{r.name}</h2>
        <table class="cal">
          <tbody>
            <tr>
              <th>Duration</th>
              <td>{clock(r.seconds)}</td>
            </tr>
            <tr>
              <th>Average power</th>
              <td>{watts(r.avg)}</td>
            </tr>
            <tr>
              <th>Maximum power</th>
              <td>{watts(r.max)}</td>
            </tr>
            {r.kind === 'ramp' && (
              <tr>
                <th>Best minute</th>
                <td>{watts(r.best60)}</td>
              </tr>
            )}
          </tbody>
        </table>

        {r.kind === 'ftp' &&
          (r.estimate === undefined ? (
            <p class="warn">
              Not completed: the effort did not run its full {clock(r.plannedSeconds)}, so there is
              no estimate.
            </p>
          ) : (
            <p class="ftp">
              Estimated threshold power <strong>{r.estimate} W</strong>
              <span class="hint"> (95 % of the average)</span>
            </p>
          ))}

        {r.kind === 'ramp' &&
          (r.estimate === undefined ? (
            <p class="warn">The ramp ran less than 2 minutes, so there is no estimate.</p>
          ) : (
            <p class="ftp">
              Estimated threshold power <strong>{r.estimate} W</strong>
              <span class="hint"> (75 % of the best minute)</span>
            </p>
          ))}

        {cp && r.cp?.problem && <p class="warn">{r.cp.problem}</p>}
        {effort && (
          <>
            <p>
              Stored: {effortLabel(effort)} at <strong>{effort.watts} W</strong>.
            </p>
            {!kind && (
              <p class="warn">
                This length does not count toward your threshold power: ride 2 to 5, or 10 to 20
                minutes.
              </p>
            )}
            {counted && counted.course === FROM_TEST && counted.watts > effort.watts && (
              <p class="hint">Your stronger effort of {counted.watts} W stands.</p>
            )}
            {!measured && <Measurement profile={profile} />}
            {r.cp?.sameDay && (
              <p class="hint">
                Another effort was ridden today: if you were not rested, ride this one again.
              </p>
            )}
          </>
        )}

        {measured && (
          <p class="hint">
            Your threshold power is measured, so a test can only raise it. That happens by itself
            after the ride.
          </p>
        )}

        <div class="row">
          {canStore ? (
            <>
              <button onClick={() => c.dismissFtpResult()}>
                {current ? `Keep my current value (${current} W)` : 'Close'}
              </button>
              <button class="primary" onClick={() => c.acceptFtpResult()}>
                Set as my threshold power
              </button>
            </>
          ) : (
            <button class="primary" onClick={() => c.dismissFtpResult()}>
              Close
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
