import { useEffect, useState } from 'preact/hooks';
import { valuesAt, type Effort } from '../ability';
import type { Controller } from '../controller';
import { bestEfforts } from '../powerCurve';
import {
  LIMITS,
  FITNESS_LEVELS,
  checkLimit,
  currentCalibration,
  describeValue,
  ftpFromLevel,
  nextCalibration,
  wprimeKj,
} from '../powerProfile';
import type { Ride } from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { backdrop, noFieldsOpen } from './backdrop';
import { useBoards } from './Board';
import { Measurement, shortDate } from './Measurement';
import { PowerCurve } from './PowerCurve';

/** The best efforts of the rides in the history, the races, and the tests */
function useBestEfforts(c: Controller): Effort[] {
  const [rides, setRides] = useState<Ride[]>([]);
  const boards = useBoards(c);
  useEffect(() => {
    let live = true;
    c.history()
      .then((h) => live && setRides(h))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [c]);
  const p = c.profile.profile;
  const { short, long } = currentCalibration(p, Date.now());
  const known = [
    ...(short ? [short] : []),
    ...(long ? [long] : []),
    ...p.efforts.filter((e) => e.source === 'ride'),
    ...(boards ?? []).flatMap((e) => (e.power ? [{ seconds: e.seconds, watts: e.power }] : [])),
  ];
  return bestEfforts(
    rides.map((r) => r.samples.map((s) => s.power)),
    known,
  );
}

/** "I don't know my threshold power": a rough number from a fitness level and the mass (FR-13.11) */
function ThresholdGuess({
  c,
  readOnly,
  onDone,
}: {
  c: Controller;
  readOnly: boolean;
  onDone: () => void;
}) {
  const [level, setLevel] = useState<string>('regular');
  const [mass, setMass] = useState(String(c.settings.riderMass));
  const kg = Number(mass);
  const wkg = FITNESS_LEVELS.find((l) => l.id === level)?.wkg ?? 2.5;
  const massOk = Number.isFinite(kg) && kg >= 30 && kg <= 200;
  const watts = massOk ? ftpFromLevel(wkg, kg) : undefined;
  const ok = watts !== undefined && checkLimit('threshold', watts) === undefined;
  return (
    <fieldset class="pp-guess">
      <legend>Estimate your threshold power</legend>
      <p class="hint">
        Pick the description that fits you best. This is a rough guide, not a test.
      </p>
      {FITNESS_LEVELS.map((l) => (
        <label key={l.id} class="check">
          <input
            type="radio"
            name="pp-level"
            checked={level === l.id}
            onChange={() => setLevel(l.id)}
          />
          {l.label} <span class="hint">· {l.wkg} W/kg</span>
        </label>
      ))}
      <label for="pp-mass">
        <span>Your mass (kg)</span>
        <input
          id="pp-mass"
          type="number"
          inputMode="decimal"
          value={mass}
          onInput={(e) => setMass(e.currentTarget.value)}
        />
      </label>
      <p class="pp-result" aria-live="polite">
        {ok ? (
          <>
            Estimated threshold power <strong>{watts} W</strong>{' '}
            <span class="hint">(rough estimate)</span>
          </>
        ) : (
          <span class="error">Enter a mass from 30 to 200 kg.</span>
        )}
      </p>
      <div class="row">
        <button onClick={onDone}>Cancel</button>
        <button
          class="primary"
          disabled={!ok || readOnly}
          onClick={() => {
            if (!ok || watts === undefined) return;
            if (kg !== c.settings.riderMass) c.updateSettings({ ...c.settings, riderMass: kg });
            c.profile.enter(watts, 'estimated');
            onDone();
          }}
        >
          Use {watts ?? '…'} W
        </button>
      </div>
    </fieldset>
  );
}

/** The Power profile dialog (FR-13.9): your numbers, your curve, and how they are measured */
export function PowerProfileDialog(props: {
  c: Controller;
  onClose: () => void;
  /** Open the calibration races (FR-28.9); absent where the dialog sits over another one */
  onRaces?: () => void;
}) {
  const { c, onClose } = props;
  const readOnly = c.recorder.status === 'running' || c.recorder.status === 'paused';
  const [editing, setEditing] = useState(false);
  const [guess, setGuess] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();
  const [confirm, setConfirm] = useState<'clear' | 'again'>();
  const efforts = useBestEfforts(c);
  const p = c.profile.profile;
  const a = p.ability;
  const watts = c.profile.threshold;
  const state = c.profile.state;
  const done = currentCalibration(p, Date.now());
  const next = nextCalibration(done);

  const stopEditing = () => {
    setEditing(false);
    setGuess(false);
    setError(undefined);
  };
  const save = () => {
    const v = Number(text);
    const err = text.trim() === '' ? 'Enter a number.' : c.profile.enter(Math.round(v), 'entered');
    if (err) return setError(err);
    stopEditing();
  };

  return (
    <div
      class="overlay"
      role="dialog"
      aria-label="Power profile"
      {...backdrop(onClose, noFieldsOpen)}
    >
      <div class="panel wide pp">
        <h2>Power profile</h2>
        {readOnly && <p class="hint">Read-only during a ride.</p>}

        <div class="pp-head">
          {watts === undefined ? (
            <span class="pp-big">Not measured</span>
          ) : (
            <>
              <span class="pp-big">{watts} W</span>
              <span>{(watts / c.settings.riderMass).toFixed(2)} W/kg</span>
              <span title="The work you can do above your threshold power before you ease off">
                W′ {wprimeKj(p)} kJ
              </span>
            </>
          )}
        </div>
        <p class="hint">
          {!a && 'No value is needed to ride: every workout starts with an easy example value.'}
          {state === 'entered' && `Threshold power, ${describeValue(a!)}`}
          {state === 'measured' &&
            `Threshold power, measured, last confirmed or raised ${shortDate(a!.confirmedAt)}`}
          {state === 'provisional' && 'Provisional: no ride for a long time. Measure it again.'}
        </p>

        <PowerCurve values={a && valuesAt(a, Date.now())} efforts={efforts} />

        {state !== 'measured' && (
          <section>
            <h3>Measurement</h3>
            <p class="hint">
              Two all-out efforts measure your threshold power: one of 2 to 5 minutes, and one of 10
              to 20.
            </p>
            <Measurement profile={p} />
            {props.onRaces && next && (
              <div class="row start">
                <button class="primary" disabled={readOnly} onClick={props.onRaces}>
                  Ride the {next} race…
                </button>
              </div>
            )}
          </section>
        )}

        {editing && (
          <div class="pp-row">
            <label for="pp-threshold">
              <span>
                Threshold power (W)
                <span class="hint">
                  {' '}
                  · {LIMITS.threshold.min} to {LIMITS.threshold.max}
                </span>
              </span>
              <input
                id="pp-threshold"
                type="number"
                inputMode="decimal"
                value={text}
                autofocus
                onInput={(e) => setText(e.currentTarget.value)}
                aria-invalid={error ? 'true' : undefined}
              />
            </label>
            {error && (
              <span class="error" role="alert">
                {error}
              </span>
            )}
            <span class="row">
              {a && (
                <button onClick={() => setConfirm('clear')} disabled={readOnly}>
                  Clear
                </button>
              )}
              <button onClick={stopEditing}>Cancel</button>
              <button class="primary" onClick={save} disabled={readOnly}>
                Save
              </button>
            </span>
          </div>
        )}
        {editing &&
          (guess ? (
            <ThresholdGuess c={c} readOnly={readOnly} onDone={stopEditing} />
          ) : (
            <p>
              <button class="link" onClick={() => setGuess(true)}>
                I don't know my threshold power
              </button>
            </p>
          ))}

        <div class="row">
          {!editing && !a?.measured && (
            <button
              disabled={readOnly}
              onClick={() => {
                setText(watts === undefined ? '' : String(watts));
                setEditing(true);
              }}
            >
              {a ? 'Change' : 'Enter a value'}
            </button>
          )}
          {(a?.measured || done.short || done.long) && (
            <button class="link" disabled={readOnly} onClick={() => setConfirm('again')}>
              Measure again
            </button>
          )}
          {/* one primary action: the race to ride, when there is one */}
          <button
            class={state !== 'measured' && next && props.onRaces ? undefined : 'primary'}
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
      {confirm === 'clear' && (
        <ConfirmDialog
          title="Clear your threshold power?"
          message="Workouts go back to their easy example values until you set it again."
          confirmLabel="Clear"
          danger
          onConfirm={() => {
            c.profile.clearEntered();
            setConfirm(undefined);
            stopEditing();
          }}
          onCancel={() => setConfirm(undefined)}
        />
      )}
      {confirm === 'again' && (
        <ConfirmDialog
          title="Measure again?"
          message="Both efforts of the measurement are emptied. Your threshold power stays as a value you can change, and scores are unofficial until you have measured it again."
          confirmLabel="Measure again"
          onConfirm={() => {
            c.profile.measureAgain();
            setConfirm(undefined);
          }}
          onCancel={() => setConfirm(undefined)}
        />
      )}
    </div>
  );
}
