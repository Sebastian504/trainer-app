import { useState } from 'preact/hooks';
import { GEAR_PRESETS, presetRange, type GearPreset } from '../gearing';
import { DEFAULT_SETTINGS, HISTORY_WINDOWS_MIN, type Settings } from '../types';

/** e.g. `50/34 · 11-34 (1.00 – 4.55)` */
function presetLabel(p: GearPreset): string {
  const { low, high } = presetRange(p);
  const range = `${low.toFixed(2)} – ${high.toFixed(2)}`;
  return p === 'default'
    ? `53/34 · 11-38, default (${range})`
    : `${p.replace(' ', ' · ')} (${range})`;
}

type NumKey = {
  [K in keyof Settings]: Settings[K] extends number ? K : never;
}[keyof Settings];

const NUMBERS: { key: NumKey; label: string; step: number }[] = [
  { key: 'chainring', label: 'Chainring teeth', step: 1 },
  { key: 'cog', label: 'Cog teeth', step: 1 },
  { key: 'wheelCircumference', label: 'Wheel circumference (m)', step: 0.001 },
  { key: 'riderMass', label: 'Rider mass (kg)', step: 0.5 },
  { key: 'bikeMass', label: 'Bike mass (kg)', step: 0.5 },
  { key: 'cda', label: 'CdA (m²)', step: 0.01 },
  { key: 'crr', label: 'Rolling resistance', step: 0.0005 },
  { key: 'trainerMass', label: 'Trainer’s assumed mass (kg)', step: 0.5 },
];

export function SettingsPanel(props: {
  settings: Settings;
  onSave: (s: Settings) => void;
  onClose: () => void;
}) {
  const [s, setS] = useState(props.settings);
  const valid = NUMBERS.every((n) => Number.isFinite(s[n.key]) && s[n.key] > 0);

  return (
    <div class="overlay" role="dialog" aria-label="Settings">
      <form
        class="panel"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) props.onSave(s);
        }}
      >
        <h2>Settings</h2>
        {NUMBERS.map((n) => (
          <label key={n.key}>
            {n.label}
            <input
              type="number"
              step={n.step}
              min="0"
              value={s[n.key]}
              onInput={(e) => setS({ ...s, [n.key]: e.currentTarget.valueAsNumber })}
            />
          </label>
        ))}
        <label>
          Gear table
          <select
            value={s.gearPreset}
            onChange={(e) => setS({ ...s, gearPreset: e.currentTarget.value as GearPreset })}
          >
            {GEAR_PRESETS.map((p) => (
              <option key={p} value={p}>
                {presetLabel(p)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Gearing mode
          <select
            value={s.gearingMode}
            onChange={(e) =>
              setS({ ...s, gearingMode: e.currentTarget.value as Settings['gearingMode'] })
            }
          >
            <option value="A">A: crr and c_w fields</option>
            <option value="B">B: gradient only</option>
          </select>
        </label>
        <label>
          FIT sport type
          <select
            value={s.fitSubSport}
            onChange={(e) =>
              setS({ ...s, fitSubSport: e.currentTarget.value as Settings['fitSubSport'] })
            }
          >
            <option value="indoor_cycling">Indoor cycling</option>
            <option value="virtual_activity">Virtual ride</option>
          </select>
        </label>
        <label>
          Graph window
          <select
            value={s.historyWindowMin}
            onChange={(e) =>
              setS({
                ...s,
                historyWindowMin: Number(e.currentTarget.value) as Settings['historyWindowMin'],
              })
            }
          >
            {HISTORY_WINDOWS_MIN.map((m) => (
              <option key={m} value={m}>
                {m} min
              </option>
            ))}
          </select>
        </label>
        <label class="check">
          <input
            type="checkbox"
            checked={s.autoPause}
            onChange={(e) => setS({ ...s, autoPause: e.currentTarget.checked })}
          />
          Auto-pause
        </label>
        <div class="row">
          <button type="button" onClick={() => setS({ ...DEFAULT_SETTINGS })}>
            Defaults
          </button>
          <button type="button" onClick={props.onClose}>
            Cancel
          </button>
          <button type="submit" class="primary" disabled={!valid}>
            Save
          </button>
        </div>
      </form>
    </div>
  );
}
