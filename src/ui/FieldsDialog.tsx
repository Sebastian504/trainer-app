/** Which fields the ride view shows, in which order, and how large (FR-21.7, FR-21.12) */
import { FIELD_SIZES, type FieldSize } from '../fieldLayout';
import { defaultFields, field, FIXED_FIELD, type FieldPref, type Need } from '../fields';
import type { Settings } from '../types';
import { backdrop } from './backdrop';
import type { Fit } from './RideTiles';

const SIZE_LABEL: Record<FieldSize, string> = { small: 'Small', medium: 'Medium', large: 'Large' };

/** Why a field has no tile although it is switched on */
const WHY: Record<Need, string> = {
  nothing: '',
  power: 'no power yet',
  cadence: 'no cadence yet',
  heartRate: 'no heart rate yet',
  speed: 'no speed yet',
  route: 'on a route only',
  ftp: 'needs a threshold power and power',
  cp: 'needs a threshold power',
  wprime: 'needs a threshold power',
  workout: 'in a workout only',
};

export function FieldsDialog(props: {
  settings: Settings;
  fit: Fit;
  /** No CP yet: offer the power profile */
  needsCp: boolean;
  onProfile: () => void;
  /** Takes effect at once, also during a ride */
  onChange: (s: Settings) => void;
  onClose: () => void;
}) {
  const { settings: s, fit } = props;
  const fields = s.fields;
  const set = (next: FieldPref[]) => props.onChange({ ...s, fields: next });
  const move = (i: number, by: 1 | -1) => {
    const next = [...fields];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    set(next);
  };
  const cut = fit.shown.length < fit.wanted.length;
  // the first field that wants a tile and gets none
  const firstOut = fit.wanted.find((id) => !fit.shown.includes(id));

  return (
    <div class="overlay" role="dialog" aria-label="Ride fields" {...backdrop(props.onClose)}>
      <div class="panel fields">
        <h2>Ride fields</h2>
        <label>
          Field size
          <select
            value={s.fieldSize}
            onChange={(e) =>
              props.onChange({ ...s, fieldSize: e.currentTarget.value as FieldSize })
            }
          >
            {FIELD_SIZES.map((f) => (
              <option key={f} value={f}>
                {SIZE_LABEL[f]}
              </option>
            ))}
          </select>
        </label>
        <label class="check">
          <input
            type="checkbox"
            role="switch"
            checked={s.hideEmptyFields}
            onChange={(e) => props.onChange({ ...s, hideEmptyFields: e.currentTarget.checked })}
          />
          Hide fields without data
        </label>
        <p class="hint" role="status">
          {cut
            ? `${fit.shown.length} of ${fit.wanted.length} fields fit this screen.`
            : `All ${fit.wanted.length} fields fit this screen.`}{' '}
          The first is the large one.
        </p>
        {props.needsCp && (
          <p class="hint">
            The W′ fields need your threshold power.{' '}
            <button type="button" class="link" onClick={props.onProfile}>
              Power profile
            </button>
          </p>
        )}
        <ol class="field-list">
          {fields.map((p, i) => {
            const f = field(p.id);
            const note = !p.on || fit.wanted.includes(p.id) ? '' : WHY[f.need];
            return (
              <li key={p.id} class={cut && p.id === firstOut ? 'cut' : undefined}>
                {cut && p.id === firstOut && (
                  <span class="cut-note">From here on: no room on this screen</span>
                )}
                <label class="check">
                  <input
                    type="checkbox"
                    checked={p.on}
                    disabled={p.id === FIXED_FIELD}
                    onChange={(e) =>
                      set(fields.map((q) => (q === p ? { ...q, on: e.currentTarget.checked } : q)))
                    }
                  />
                  <span>
                    {f.name}
                    {note && <small> · {note}</small>}
                  </span>
                </label>
                <button
                  type="button"
                  aria-label={`Move ${f.name} up`}
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={`Move ${f.name} down`}
                  disabled={i === fields.length - 1}
                  onClick={() => move(i, 1)}
                >
                  ↓
                </button>
              </li>
            );
          })}
        </ol>
        <div class="row set-footer">
          <button type="button" onClick={() => set(defaultFields())}>
            Default list
          </button>
          <button type="button" class="primary" onClick={props.onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
