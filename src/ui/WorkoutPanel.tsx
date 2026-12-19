import { useMemo, useState } from 'preact/hooks';
import type { Controller } from '../controller';
import {
  checkValues,
  defaultValues,
  planWorkout,
  resolveWorkout,
  totalSeconds,
  type ParamValues,
} from '../workout';
import type { LibraryEntry, WorkoutLibrary } from '../workoutLibrary';
import { ConfirmDialog } from './ConfirmDialog';
import { clock } from './format';
import { WorkoutGraph } from './WorkoutGraph';

interface Props {
  controller: Controller;
  library: WorkoutLibrary;
  /** Back to the start dialog */
  onClose: () => void;
  /** A workout is chosen: the ride starts */
  onSelected: () => void;
}

/** Pick a workout, preview it, import your own and confirm its parameters (FR-10.2, FR-10.14). */
export function WorkoutPanel({ controller: c, library, onClose, onSelected }: Props) {
  const [entries, setEntries] = useState(() => library.list());
  const [previewId, setPreviewId] = useState<string>();
  const [chosen, setChosen] = useState<LibraryEntry>();
  const [deleting, setDeleting] = useState<LibraryEntry>();
  const [text, setText] = useState('');
  const [importError, setImportError] = useState<string>();

  const refresh = () => setEntries(library.list());

  const choose = (e: LibraryEntry) => {
    if (e.def.parameters.length) setChosen(e);
    else use(e, {});
  };
  const use = (e: LibraryEntry, values: ParamValues) => {
    const r = resolveWorkout(e.def, values);
    if (!r.ok) return;
    if (e.def.parameters.length) library.saveValues(e.id, values);
    c.selectWorkout(r.value, values);
    onSelected();
  };
  const add = (source: string) => {
    const r = library.add(source);
    if (!r.ok) {
      setImportError(r.error);
      return;
    }
    setImportError(undefined);
    setText('');
    setPreviewId(r.value.id);
    refresh();
  };
  const onFile = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) add(await file.text());
  };

  if (chosen) {
    return (
      <ParamsDialog
        entry={chosen}
        initial={library.valuesFor(chosen)}
        onBack={() => setChosen(undefined)}
        onUse={(v) => use(chosen, v)}
      />
    );
  }

  return (
    <>
      <div class="overlay" role="dialog" aria-label="Workouts">
        <div class="panel wide">
          <h2>Workout</h2>
          {entries.map((e) => {
            const plan = planWorkout(e.def, defaultValues(e.def));
            const open = previewId === e.id;
            return (
              <div class="wo-entry" key={e.id}>
                <div class="row history-row">
                  <span>
                    <strong>{e.def.name}</strong>
                    {e.builtIn ? '' : ' (yours)'}
                    {plan.ok && (
                      <span class="hint">
                        {' '}
                        · {clock(totalSeconds(plan.value))} with default values
                      </span>
                    )}
                    {e.def.description && <span class="hint"> — {e.def.description}</span>}
                  </span>
                  <span class="row">
                    <button onClick={() => setPreviewId(open ? undefined : e.id)}>
                      {open ? 'Hide' : 'Preview'}
                    </button>
                    {!e.builtIn && <button onClick={() => setDeleting(e)}>Delete</button>}
                    <button class="primary" onClick={() => choose(e)}>
                      Select
                    </button>
                  </span>
                </div>
                {open && plan.ok && <WorkoutGraph steps={plan.value} class="preview" />}
              </div>
            );
          })}
          <details>
            <summary>Add your own workout</summary>
            <p class="hint">
              Paste the JSON of a workout, or choose a file.{' '}
              <a
                href={`${import.meta.env.BASE_URL}workout-format.html`}
                target="_blank"
                rel="noopener"
              >
                Workout file format
              </a>
            </p>
            <textarea
              rows={6}
              value={text}
              onInput={(e) => setText(e.currentTarget.value)}
              aria-label="Workout JSON"
              spellcheck={false}
            />
            {importError && (
              <p class="error" role="alert">
                {importError}
              </p>
            )}
            <div class="row">
              <input type="file" accept=".json,application/json" onChange={onFile} />
              <button disabled={!text.trim()} onClick={() => add(text)}>
                Add
              </button>
            </div>
          </details>
          <div class="row">
            <button onClick={onClose}>Back</button>
          </div>
        </div>
      </div>
      {deleting && (
        <ConfirmDialog
          title={`Delete "${deleting.def.name}"?`}
          message="This workout is removed from this device. Export it first to keep a copy."
          confirmLabel="Delete"
          danger
          onConfirm={() => {
            library.remove(deleting.id);
            refresh();
            setDeleting(undefined);
          }}
          onCancel={() => setDeleting(undefined)}
        />
      )}
    </>
  );
}

function ParamsDialog(props: {
  entry: LibraryEntry;
  initial: ParamValues;
  onBack: () => void;
  onUse: (v: ParamValues) => void;
}) {
  const { def } = props.entry;
  // The text of each field, so a half-typed number is not rewritten under the cursor
  const [raw, setRaw] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(props.initial).map(([k, v]) => [k, String(v)])),
  );
  const values = useMemo(
    () =>
      Object.fromEntries(
        def.parameters.map((p) => [p.id, raw[p.id]?.trim() ? Number(raw[p.id]) : NaN]),
      ),
    [raw, def],
  );
  const fieldErrors = checkValues(def, values);
  const plan = Object.keys(fieldErrors).length ? undefined : planWorkout(def, values);
  const combined = plan && !plan.ok ? plan.error : undefined;
  const valid = plan?.ok === true;

  return (
    <div class="overlay" role="dialog" aria-label="Workout parameters">
      <div class="panel wide">
        <h2>{def.name}</h2>
        {def.parameters.map((p) => (
          <label key={p.id}>
            <span>
              {p.label}
              {p.unit ? ` (${p.unit})` : ''}
              <span class="hint">
                {' '}
                · {p.min} to {p.max}
                {p.step !== 1 ? `, step ${p.step}` : ''}
              </span>
            </span>
            <input
              type="number"
              inputMode="decimal"
              min={p.min}
              max={p.max}
              step={p.step}
              value={raw[p.id] ?? ''}
              onInput={(e) => setRaw({ ...raw, [p.id]: e.currentTarget.value })}
              aria-invalid={fieldErrors[p.id] ? 'true' : undefined}
            />
            {fieldErrors[p.id] && (
              <span class="error" role="alert">
                {fieldErrors[p.id]}
              </span>
            )}
          </label>
        ))}
        {combined && (
          <p class="error" role="alert">
            {combined}
          </p>
        )}
        {plan?.ok && (
          <>
            <WorkoutGraph steps={plan.value} class="preview" />
            <p class="hint">
              {plan.value.length} steps · {clock(totalSeconds(plan.value))}
            </p>
          </>
        )}
        <div class="row">
          <button
            onClick={() =>
              setRaw(
                Object.fromEntries(
                  Object.entries(defaultValues(def)).map(([k, v]) => [k, String(v)]),
                ),
              )
            }
          >
            Reset to defaults
          </button>
          <button onClick={props.onBack}>Back</button>
          <button class="primary" disabled={!valid} onClick={() => props.onUse(values)}>
            Use these values
          </button>
        </div>
      </div>
    </div>
  );
}
