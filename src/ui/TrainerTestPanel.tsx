import type { Controller } from '../controller';
import {
  GRADIENT_STEP_PCT,
  LEAD_IN_S,
  MASS_STEPS,
  MASS_STEP_S,
  TARGET_SPEED_KMH,
} from '../trainerTest';
import { backdrop } from './backdrop';
import { clock, num } from './format';

/** The test ride of the connected trainer (FR-26.4, FR-26.5) */
export function TrainerTestPanel(props: { controller: Controller; onClose: () => void }) {
  const c = props.controller;
  const test = c.trainerTest;
  const phase = test?.phase;
  const running = test?.running ?? false;
  const speed = c.state.realSpeed();
  const kmh = speed === undefined ? undefined : speed * 3.6;
  const power = c.state.snapshot().power;
  const connected = c.status.trainer === 'connected';
  const mass = test?.mass;
  const max = test?.maxGradient;
  const offSpeed = kmh === undefined || Math.abs(kmh - TARGET_SPEED_KMH) > 2;
  const minutes = Math.ceil((LEAD_IN_S + MASS_STEPS.length * MASS_STEP_S) / 60);

  return (
    <div
      class="overlay"
      role="dialog"
      aria-label="Trainer test"
      // a result waits for the rider's answer
      {...backdrop(props.onClose, () => !running && !mass?.ok)}
    >
      <div class="panel">
        <h2>Trainer test</h2>
        {(!test || phase === 'cancelled') && (
          <>
            {phase === 'cancelled' && <p>The test was stopped. Nothing changed.</p>}
            <p>
              The test measures the trainer mass of {c.trainerName}, in about {minutes} minutes.
              Shift your bike to an easy gear and keep the wheel at about {TARGET_SPEED_KMH} km/h.
              The app raises the gradient from 1 to 4 % and lowers it again. It is not recorded as a
              ride.
            </p>
            {!connected && <p class="warn">Connect the trainer first.</p>}
          </>
        )}

        {phase === 'mass' && test && (
          <div class="cal-live">
            <div>
              {test.leadIn ? 'Get up to speed' : `Gradient ${test.gradient} %`} ·{' '}
              {clock(test.remainingSeconds)} left
            </div>
            <div class={offSpeed ? 'warn' : ''}>
              Speed {num(kmh, 1)} km/h (keep about {TARGET_SPEED_KMH}) · Power {num(power)} W
            </div>
          </div>
        )}

        {phase === 'gradient' && test && (
          <>
            <div class="cal-live">
              <div>Gradient {test.gradient} %</div>
              <div>
                Speed {num(kmh, 1)} km/h · Power {num(power)} W
              </div>
            </div>
            <p class="warn">
              The steps get hard. Pedal slowly in your easiest gear, and press Stop when it is
              enough.
            </p>
          </>
        )}

        {(phase === 'massDone' || phase === 'done') && mass && (
          <>
            {mass.ok ? (
              <p>
                Trainer mass: <strong>{mass.mass} kg</strong> (before: {c.settings.trainerMass} kg).
              </p>
            ) : (
              <p class="warn">No result. {mass.reason} Nothing changed.</p>
            )}
            {phase === 'done' && (
              <p>
                {max ? (
                  <>
                    Highest gradient:{' '}
                    <strong>
                      {max.atLeast ? 'at least ' : ''}
                      {max.pct} %
                    </strong>
                    .
                  </>
                ) : (
                  'Highest gradient: not measured.'
                )}
              </p>
            )}
            {phase === 'massDone' && mass.ok && (
              <p class="hint">
                You can also find the steepest gradient the trainer really gives. Shift to your
                easiest gear and pedal slowly. The app raises the gradient in steps of{' '}
                {GRADIENT_STEP_PCT} % until the resistance stops rising. The steps get hard.
              </p>
            )}
          </>
        )}

        {running ? (
          <button class="danger test-stop" onClick={() => test?.stop()}>
            Stop
          </button>
        ) : (
          <div class="row">
            <button onClick={props.onClose}>{mass?.ok ? 'Discard' : 'Close'}</button>
            {phase === 'massDone' && mass?.ok && (
              <button disabled={!connected} onClick={() => test?.startGradient()}>
                Test highest gradient
              </button>
            )}
            {mass?.ok && (phase === 'massDone' || phase === 'done') ? (
              <button class="primary" onClick={() => (c.saveTrainerTest(), props.onClose())}>
                Save
              </button>
            ) : (
              <button class="primary" disabled={!connected} onClick={() => c.startTrainerTest()}>
                {test ? 'Run again' : 'Start'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
