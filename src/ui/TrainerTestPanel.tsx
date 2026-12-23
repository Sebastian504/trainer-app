import { useState } from 'preact/hooks';
import type { Controller } from '../controller';
import {
  GRADIENT_STEP_PCT,
  LEAD_IN_S,
  MASS_STEPS,
  MASS_STEP_S,
  TARGET_SPEED_KMH,
  type TestKind,
} from '../trainerTest';
import { backdrop } from './backdrop';
import { clock, num } from './format';

/** The two tests of the connected trainer (FR-26.4, FR-26.5): choose one, ride it, keep it */
export function TrainerTestPanel(props: { controller: Controller; onClose: () => void }) {
  const c = props.controller;
  const test = c.trainerTest;
  const [chosen, setChosen] = useState<TestKind>();
  const kind = test?.kind ?? chosen;
  const phase = test?.phase;
  const running = test?.running ?? false;
  const speed = c.state.realSpeed();
  const kmh = speed === undefined ? undefined : speed * 3.6;
  const power = c.state.snapshot().power;
  const connected = c.status.trainer === 'connected';
  const mass = test?.mass;
  const max = test?.maxGradient;
  const saved = c.trainerProfile?.maxGradient;
  const offSpeed = kmh === undefined || Math.abs(kmh - TARGET_SPEED_KMH) > 2;
  const minutes = Math.ceil((LEAD_IN_S + MASS_STEPS.length * MASS_STEP_S) / 60);
  const back = () => {
    c.closeTrainerTest();
    setChosen(undefined);
  };

  return (
    <div
      class="overlay"
      role="dialog"
      aria-label="Trainer test"
      // a result waits for the rider's answer
      {...backdrop(props.onClose, () => !running && !test?.hasResult)}
    >
      <div class="panel">
        <h2>
          {kind === 'mass'
            ? 'Trainer mass test'
            : kind === 'gradient'
              ? 'Highest gradient test'
              : 'Trainer test'}
        </h2>
        {!kind && (
          <>
            <p class="hint">{c.trainerName}. Each test can be run on its own.</p>
            <button class="test-choice" onClick={() => setChosen('mass')}>
              <strong>Trainer mass</strong>
              <span class="hint">
                Makes the resistance fit. About {minutes} minutes, easy. Now{' '}
                {c.settings.trainerMass} kg.
              </span>
            </button>
            <button class="test-choice" onClick={() => setChosen('gradient')}>
              <strong>Highest gradient</strong>
              <span class="hint">
                Finds the steepest the trainer really gives. Gets hard. Now{' '}
                {saved
                  ? `${saved.atLeast ? 'at least ' : ''}${saved.pct} %, measured`
                  : `${c.trainer?.inclinationRange.maxPct} %, as reported`}
                .
              </span>
            </button>
          </>
        )}

        {kind && (!test || phase === 'cancelled') && (
          <>
            {phase === 'cancelled' && <p>The test was stopped. Nothing changed.</p>}
            {kind === 'mass' ? (
              <p>
                Shift your bike to an easy gear and keep the wheel at about {TARGET_SPEED_KMH} km/h.
                The app raises the gradient from 1 to 4 % and lowers it again, in about {minutes}{' '}
                minutes. It is not recorded as a ride.
              </p>
            ) : (
              <p>
                Shift to your easiest gear and pedal slowly. The app raises the gradient in steps of{' '}
                {GRADIENT_STEP_PCT} % until the resistance stops rising. The steps get hard; press
                Stop when it is enough. It is not recorded as a ride.
              </p>
            )}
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

        {phase === 'done' && kind === 'mass' && mass?.ok && (
          <p>
            Trainer mass: <strong>{mass.mass} kg</strong> (before: {c.settings.trainerMass} kg).
          </p>
        )}
        {phase === 'done' && mass && !mass.ok && (
          <p class="warn">No result. {mass.reason} Nothing changed.</p>
        )}
        {phase === 'done' && kind === 'gradient' && (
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
              'No result: the test ended too early. Nothing changed.'
            )}
          </p>
        )}

        {running ? (
          <button class="danger test-stop" onClick={() => test?.stop()}>
            Stop
          </button>
        ) : (
          <div class="row">
            {!kind ? (
              <button onClick={props.onClose}>Close</button>
            ) : test?.hasResult ? (
              <>
                <button onClick={back}>Discard</button>
                <button class="primary" onClick={() => (c.saveTrainerTest(), back())}>
                  Save
                </button>
              </>
            ) : (
              <>
                <button onClick={back}>Back</button>
                <button
                  class="primary"
                  disabled={!connected}
                  onClick={() => c.startTrainerTest(kind)}
                >
                  {test ? 'Run again' : 'Start'}
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
