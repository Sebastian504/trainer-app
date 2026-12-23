import type { Controller } from '../controller';
import { effortLabel, estimateCp } from '../powerProfile';
import { clock, dash } from './format';
import { SeriesProgress } from './PowerProfileDialog';

/** The result of an FTP effort, a ramp, or a CP effort. Nothing is stored without the rider's choice (FR-13.12). */
export function ResultCard({ c }: { c: Controller }) {
  const r = c.ftpResult;
  if (!r) return null;
  const profile = c.profile.profile;
  const cp = r.kind === 'cp';
  const est = cp ? estimateCp(profile.efforts) : undefined;
  const canStore = cp ? !!est?.ok && !!r.cp?.effort : r.estimate !== undefined;
  const current = cp ? profile.cp : profile.ftp;
  const what = cp ? 'critical power' : 'FTP';
  const watts = (v: number | undefined) => (v === undefined ? dash : `${v.toFixed(0)} W`);

  return (
    <div
      class="overlay"
      role="dialog"
      aria-label={cp ? 'Critical power effort result' : 'FTP test result'}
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
              no FTP estimate.
            </p>
          ) : (
            <p class="ftp">
              Estimated FTP <strong>{r.estimate} W</strong>
              <span class="hint"> (95 % of the average)</span>
            </p>
          ))}

        {r.kind === 'ramp' &&
          (r.estimate === undefined ? (
            <p class="warn">The ramp ran less than 2 minutes, so there is no FTP estimate.</p>
          ) : (
            <p class="ftp">
              Estimated FTP <strong>{r.estimate} W</strong>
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
                {est.complete ? 'Critical power' : 'Provisional critical power'}{' '}
                <strong>{est.cp} W</strong>, W′ <strong>{est.wprime} kJ</strong>
                {!est.complete && <span class="hint"> (the 7 min effort improves it)</span>}
              </p>
            ) : (
              est && <p class={est.reason === 'not-enough' ? 'hint' : 'warn'}>{est.message}</p>
            )}
          </>
        )}

        <div class="row">
          {canStore ? (
            <>
              <button onClick={() => c.dismissFtpResult()}>
                {current ? `Keep my current value (${current.value} W)` : 'Close'}
              </button>
              <button class="primary" onClick={() => c.acceptFtpResult()}>
                Set as my {what === 'FTP' ? 'FTP' : 'critical power'}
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
