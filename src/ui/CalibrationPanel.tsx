import type { Controller } from '../controller';
import {
  CADENCE_TOLERANCE,
  GRADIENT_CHOICES,
  LEAD_IN_SECONDS,
  MAX_STEP_PCT,
  MIN_STEP_PCT,
  TARGET_CADENCE,
  summarise,
  toCsv,
} from '../calibration';
import { downloadText } from '../download';
import { clock, dash, num } from './format';
import { backdrop } from './backdrop';

export function CalibrationPanel(props: { controller: Controller; onClose: () => void }) {
  const c = props.controller;
  const cal = c.calibration;
  const live = c.state.snapshot();
  const running = cal?.running ?? false;
  const results = cal?.results ?? [];
  const sum = summarise(results);
  const off =
    live.cadence === undefined || Math.abs(live.cadence - TARGET_CADENCE) > CADENCE_TOLERANCE;

  const csv = () => toCsv(results, c.settings, cal?.gradient ?? 0);
  const name = `calibration-mode${c.settings.gearingMode}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '')}.csv`;

  return (
    <div
      class="overlay"
      role="dialog"
      aria-label="Calibration ride"
      {...backdrop(props.onClose, () => !running)}
    >
      <div class="panel wide">
        <h2>Calibration ride</h2>
        {!running && (
          <>
            <p>
              Steps through gears 1 to 24, 25 s each (about 10 minutes after a {LEAD_IN_SECONDS} s
              spin-up in gear 1 to get the flywheel up to speed). Pedal at a steady {TARGET_CADENCE}{' '}
              rpm and do not shift; shifting is locked while it runs. The first 10 s of each gear
              are dropped while the trainer settles. Freewheeling seconds are ignored, and power is
              also shown scaled to {TARGET_CADENCE} rpm. Gearing mode is{' '}
              <strong>{c.settings.gearingMode}</strong>; run it again in the other mode to compare.
            </p>
            <label>
              Gradient for the ride
              <select
                value={c.calibrationGradient}
                onChange={(e) => (c.calibrationGradient = Number(e.currentTarget.value))}
              >
                {GRADIENT_CHOICES.map((g) => (
                  <option key={g} value={g}>
                    {g === 0 ? '0% (matches the acceptance criteria)' : `+${(g * 100).toFixed(0)}%`}
                  </option>
                ))}
              </select>
            </label>
            <p class="hint">
              On the flat the low gears need only a few watts, which is hard to measure. A gradient
              lifts them above the noise. The 5–20% step check is only meaningful at 0%.
            </p>
          </>
        )}

        {running && cal && (
          <div class="cal-live">
            <div>
              {cal.leadIn > 0 ? (
                <>
                  Get up to {TARGET_CADENCE} rpm: gear 1 starts in {cal.leadIn} s ·{' '}
                </>
              ) : (
                <>
                  Gear <strong>{cal.gear}</strong> / 24 · {cal.measuring ? 'measuring' : 'settling'}{' '}
                  ·{' '}
                </>
              )}
              {clock(cal.remainingSeconds)} left
            </div>
            <div class={off ? 'warn' : ''}>
              Cadence {num(live.cadence)} rpm (target {TARGET_CADENCE}) · Power {num(live.power)} W
            </div>
          </div>
        )}
        {cal?.status === 'done' && <p>Done.</p>}
        {cal?.status === 'cancelled' && <p>Cancelled. Gear and gradient were restored.</p>}

        {results.length > 0 && (
          <>
            <table class="cal">
              <thead>
                <tr>
                  <th>Gear</th>
                  <th>Ratio</th>
                  <th>Power W</th>
                  <th>@{TARGET_CADENCE} rpm W</th>
                  <th>Cadence</th>
                  <th>Δ %</th>
                  <th>Model W</th>
                  <th>Meas/model</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r) => (
                  <tr key={r.gear} class={!r.valid ? 'invalid' : r.stepOk === false ? 'bad' : ''}>
                    <td>
                      {r.gear}
                      {r.limited ? ' ⚠' : ''}
                    </td>
                    <td>{r.ratio.toFixed(2)}</td>
                    <td>{num(r.power)}</td>
                    <td>{num(r.powerNorm)}</td>
                    <td class={r.cadenceOk ? '' : 'warn'}>{num(r.cadence)}</td>
                    <td>{r.deltaPct === undefined ? dash : r.deltaPct.toFixed(1)}</td>
                    <td>{num(r.predicted)}</td>
                    <td>{r.vsPredicted === undefined ? dash : r.vsPredicted.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p class="cal-summary">
              {sum.inRange} of {sum.withDelta} steps changed power by {MIN_STEP_PCT}–{MAX_STEP_PCT}%
              · power {sum.rising ? 'rises' : 'does NOT rise'} with every gear
              {sum.medianVsPredicted !== undefined &&
                ` · median measured/model ${sum.medianVsPredicted.toFixed(2)}`}
              {sum.invalid > 0 && ` · ${sum.invalid} steps ignored (freewheeling or off cadence)`}
            </p>
            <p class="hint">
              Measured/model near 1.00 means the trainer applies the simulation as modelled (mode A
              honoured, trainer mass right). Far below 1 in the high gears means c_w is ignored: try
              mode B. A steady offset at all gears suggests adjusting the trainer's built-in rider
              mass. ⚠ = resistance was limited.
            </p>
          </>
        )}

        <div class="row">
          {results.length > 0 && !running && (
            <>
              <button onClick={() => void navigator.clipboard?.writeText(csv())}>Copy CSV</button>
              <button onClick={() => downloadText(name, csv())}>Download CSV</button>
            </>
          )}
          {running ? (
            <button onClick={() => cal?.cancel()}>Cancel</button>
          ) : (
            <>
              <button onClick={props.onClose}>Close</button>
              <button class="primary" onClick={() => c.startCalibration()}>
                {results.length ? 'Run again' : 'Start'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
