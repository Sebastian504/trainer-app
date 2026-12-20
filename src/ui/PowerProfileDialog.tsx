import { useState } from 'preact/hooks';
import type { Controller } from '../controller';
import {
  BANDS,
  BAND_MINUTES,
  FITNESS_LEVELS,
  LIMITS,
  MONTHS,
  checkLimit,
  describeValue,
  effortLabel,
  estimateCp,
  ftpFromLevel,
  nextEffortMinutes,
  seriesState,
  type CpEffort,
  type ProfileValue,
} from '../powerProfile';
import { ConfirmDialog } from './ConfirmDialog';
import { backdrop, noFieldsOpen } from './backdrop';

const shortDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};

type Kind = 'ftp' | 'cp' | 'wprime';
const LABEL: Record<Kind, { name: string; unit: string }> = {
  ftp: { name: 'FTP', unit: 'W' },
  cp: { name: 'Critical power (CP)', unit: 'W' },
  wprime: { name: 'W′', unit: 'kJ' },
};

/** One number with its source and date, and buttons to change and clear it (FR-13.9) */
function ValueRow(props: { kind: Kind; value?: ProfileValue; c: Controller; readOnly: boolean }) {
  const { kind, value, c, readOnly } = props;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string>();
  const { name, unit } = LABEL[kind];
  const id = `pp-${kind}`;

  const save = () => {
    const v = Number(text);
    const err = text.trim() === '' ? 'Enter a number.' : checkLimit(kind, v);
    if (err) return setError(err);
    c.profile.set(kind, kind === 'wprime' ? Math.round(v * 10) / 10 : Math.round(v), 'entered');
    setEditing(false);
    setError(undefined);
  };

  return (
    <div class="pp-row">
      {editing ? (
        <>
          <label for={id}>
            <span>
              {name} ({unit})
              <span class="hint">
                {' '}
                · {LIMITS[kind].min} to {LIMITS[kind].max}
              </span>
            </span>
            <input
              id={id}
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
            <button
              onClick={() => {
                setEditing(false);
                setError(undefined);
              }}
            >
              Cancel
            </button>
            <button class="primary" onClick={save}>
              Save
            </button>
          </span>
        </>
      ) : (
        <>
          <span>
            <strong>{name}</strong>:{' '}
            {value ? (
              <>
                <strong class="pp-value">
                  {value.value} {unit}
                </strong>
                <span class="hint"> · {describeValue(value)}</span>
              </>
            ) : (
              <span class="hint">not set</span>
            )}
          </span>
          <span class="row">
            <button
              disabled={readOnly}
              onClick={() => {
                setText(value ? String(value.value) : '');
                setEditing(true);
              }}
            >
              {value ? 'Change' : 'Set'}
            </button>
            {value && (
              <button disabled={readOnly} onClick={() => setClearing(true)}>
                Clear
              </button>
            )}
          </span>
        </>
      )}
      {clearing && (
        <ConfirmDialog
          title={`Clear your ${name}?`}
          message="Workouts go back to their easy example values until you set it again."
          confirmLabel="Clear"
          danger
          onConfirm={() => {
            c.profile.clear(kind);
            setClearing(false);
          }}
          onCancel={() => setClearing(false)}
        />
      )}
    </div>
  );
}

/** "I don't know my FTP": a rough number from a fitness level and the rider mass (FR-13.11) */
function FtpGuess({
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
  const ok = watts !== undefined && checkLimit('ftp', watts) === undefined;
  return (
    <fieldset class="pp-guess">
      <legend>Estimate your FTP</legend>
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
            Estimated FTP <strong>{watts} W</strong> <span class="hint">(rough estimate)</span>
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
            c.profile.set('ftp', watts, 'estimated');
            onDone();
          }}
        >
          Use {watts ?? '…'} W
        </button>
      </div>
    </fieldset>
  );
}

function AddEffort({ c, onDone }: { c: Controller; onDone: () => void }) {
  const [minutes, setMinutes] = useState('');
  const [watts, setWatts] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [error, setError] = useState<string>();
  const add = () => {
    const m = Number(minutes);
    const w = Number(watts);
    if (!Number.isInteger(m) || m < 2 || m > 20)
      return setError('Length: a whole number of minutes, 2 to 20.');
    if (!Number.isFinite(w) || w < 40 || w > 2000) return setError('Average power: 40 to 2000 W.');
    const t = new Date(`${date}T12:00:00Z`);
    if (Number.isNaN(t.getTime()) || t.getTime() > Date.now() + 86_400_000) {
      return setError('Pick the date of the effort, not in the future.');
    }
    c.profile.addEffort({
      seconds: m * 60,
      watts: Math.round(w),
      at: t.toISOString(),
      source: 'entered',
    });
    onDone();
  };
  return (
    <fieldset class="pp-guess">
      <legend>Add an effort from another app</legend>
      <label for="pp-e-min">
        <span>Length (min)</span>
        <input
          id="pp-e-min"
          type="number"
          inputMode="numeric"
          min={2}
          max={20}
          value={minutes}
          onInput={(e) => setMinutes(e.currentTarget.value)}
        />
      </label>
      <label for="pp-e-w">
        <span>Average power (W)</span>
        <input
          id="pp-e-w"
          type="number"
          inputMode="numeric"
          value={watts}
          onInput={(e) => setWatts(e.currentTarget.value)}
        />
      </label>
      <label for="pp-e-d">
        <span>Date</span>
        <input
          id="pp-e-d"
          type="date"
          value={date}
          onInput={(e) => setDate(e.currentTarget.value)}
        />
      </label>
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      <div class="row">
        <button onClick={onDone}>Cancel</button>
        <button class="primary" onClick={add}>
          Add effort
        </button>
      </div>
    </fieldset>
  );
}

/** Progress of the CP test series, in words (FR-13.13) */
export function SeriesProgress({ efforts }: { efforts: readonly CpEffort[] }) {
  const st = seriesState(efforts);
  const done = BANDS.filter((b) => st.used[b]).length;
  const parts = [...BANDS]
    .sort((a, b) => BAND_MINUTES[a] - BAND_MINUTES[b])
    .map((b) => {
      const e = st.used[b];
      return e
        ? `${effortLabel(e)} on ${shortDate(e.at)} ✓`
        : `${BAND_MINUTES[b]} min${st.expired.includes(b) ? ' (expired)' : ''}`;
    });
  return (
    <p class="pp-series">
      {done} of 3 done: {parts.join(', ')}
    </p>
  );
}

/** The Power profile dialog (FR-13.9). Read-only during a ride. */
export function PowerProfileDialog(props: {
  c: Controller;
  onClose: () => void;
  /** Open the CP test with the next effort pre-filled */
  onRideNext?: () => void;
  startGuess?: boolean;
}) {
  const { c, onClose } = props;
  const p = c.profile.profile;
  const readOnly = c.recorder.status === 'running' || c.recorder.status === 'paused';
  const [guess, setGuess] = useState(!!props.startGuess);
  const [adding, setAdding] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const est = estimateCp(p.efforts);
  const st = seriesState(p.efforts);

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
        <p class="hint">
          Your FTP, critical power, and W′ pre-fill the power of every workout that needs them. You
          can change or clear them at any time.
        </p>

        <section>
          <ValueRow kind="ftp" value={p.ftp} c={c} readOnly={readOnly} />
          {guess ? (
            <FtpGuess c={c} readOnly={readOnly} onDone={() => setGuess(false)} />
          ) : (
            <p class="hint">
              {!p.ftp && 'No FTP needed to ride: every workout starts with an easy example value. '}
              <button class="link" onClick={() => setGuess(true)}>
                I don't know my FTP
              </button>
            </p>
          )}
        </section>

        <section>
          <ValueRow kind="cp" value={p.cp} c={c} readOnly={readOnly} />
          <ValueRow kind="wprime" value={p.wprime} c={c} readOnly={readOnly} />
        </section>

        <section>
          <h3>Critical power test series</h3>
          <p class="hint">
            Three all-out efforts of about 3, 12, and 7 minutes, ridden rested, normally on
            different days. The app tells you which is next and works out CP and W′.
          </p>
          <SeriesProgress efforts={p.efforts} />
          {est.ok ? (
            <p>
              {est.complete ? 'Estimate' : 'Provisional estimate'}: CP <strong>{est.cp} W</strong>,
              W′ <strong>{est.wprime} kJ</strong>
              {!est.complete && <span class="hint"> (the 7 min effort improves it)</span>}
            </p>
          ) : (
            p.efforts.length > 0 && (
              <p class={est.reason === 'not-enough' ? 'hint' : 'error'}>{est.message}</p>
            )
          )}
          {est.ok && (
            <div class="row">
              <button
                disabled={readOnly}
                onClick={() => c.profile.setCp(est.cp, est.wprime, 'tested')}
              >
                Set as my critical power
              </button>
            </div>
          )}
          {p.efforts.length > 0 && (
            <ul class="pp-efforts">
              {[...p.efforts]
                .sort((a, b) => b.at.localeCompare(a.at))
                .map((e) => {
                  const counts = Object.values(st.used).some((u) => u.id === e.id);
                  return (
                    <li key={e.id}>
                      <span>
                        {shortDate(e.at)} · {effortLabel(e)} · {e.watts} W
                        <span class="hint">
                          {' '}
                          · {e.source === 'entered' ? 'entered' : 'ridden'}
                          {counts ? '' : ' · not counted'}
                        </span>
                      </span>
                      <button
                        disabled={readOnly}
                        aria-label={`Delete the ${effortLabel(e)} effort of ${shortDate(e.at)}`}
                        onClick={() => c.profile.removeEffort(e.id)}
                      >
                        Delete
                      </button>
                    </li>
                  );
                })}
            </ul>
          )}
          {adding ? (
            <AddEffort c={c} onDone={() => setAdding(false)} />
          ) : (
            <div class="row">
              {p.efforts.length > 0 && (
                <button disabled={readOnly} onClick={() => setRestarting(true)}>
                  Start the series again
                </button>
              )}
              <button disabled={readOnly} onClick={() => setAdding(true)}>
                Add an effort…
              </button>
              {props.onRideNext && (
                <button class="primary" disabled={readOnly} onClick={props.onRideNext}>
                  Ride the next test ({nextEffortMinutes(p.efforts)} min)
                </button>
              )}
            </div>
          )}
        </section>

        <div class="row">
          <button class="primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
      {restarting && (
        <ConfirmDialog
          title="Start the series again?"
          message="The efforts are deleted. Your stored CP and W′ stay until you change them."
          confirmLabel="Delete the efforts"
          danger
          onConfirm={() => {
            c.profile.clearEfforts();
            setRestarting(false);
          }}
          onCancel={() => setRestarting(false)}
        />
      )}
    </div>
  );
}
