import type { Controller } from '../controller';
import { effortLabel, estimateCp } from '../powerProfile';
import { clock, dash } from './format';
import { SeriesProgress } from './PowerProfileDialog';

/**
 * The result of a 20 min effort, a ramp, or an effort of the test series. Nothing is stored without
 * the rider's choice (FR-13.12). A measured threshold power is only raised, by the ride itself.
 */
export function ResultCard({ c }: { c: Controller }) {
  const r = c.ftpResult;
  if (!r) return null;
  const profile = c.profile.profile;
  const cp = r.kind === 'cp';
  const est = cp ? estimateCp(profile.efforts) : undefined;
  const measured = !!profile.ability?.measured;
  const canStore = !measured && (cp ? !!est?.ok && !!r.cp?.effort : r.estimate !== undefined);
  const current = c.profile.threshold;
  const watts = (v: number | undefined) => (v === undefined ? dash : `${v.toFixed(0)} W`);

  return (
    <div
      class="overlay"
      role="dialog"
      aria-label={cp ? 'Test series effort result' : 'Threshold test result'}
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
        {cp && r.cp?.effort && (
          <>
            <p>
              Stored: {effortLabel(r.cp.effort)} at <strong>{r.cp.effort.watts} W</strong>.
            </p>
            <SeriesProgress efforts={profile.efforts} />
            {r.cp.sameDay && (
              <p class="hint">
                Another effort was ridden today, so the estimate is less reliable if you were not
                rested.
              </p>
            )}
            {est?.ok ? (
              <p class="ftp">
                {est.complete ? 'Threshold power' : 'Provisional threshold power'}{' '}
                <strong>{est.cp} W</strong>, W′ <strong>{est.wprime} kJ</strong>
                {!est.complete && <span class="hint"> (the 7 min effort improves it)</span>}
              </p>
            ) : (
              est && <p class={est.reason === 'not-enough' ? 'hint' : 'warn'}>{est.message}</p>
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
