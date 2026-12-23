import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { GEAR_PRESETS, presetRange, type GearPreset, type InclinationRange } from '../gearing';
import type { TrainerProfile } from '../trainerProfile';
import { DEFAULT_SETTINGS, HISTORY_WINDOWS_MIN, type Gearing, type Settings } from '../types';
import { AboutDialog } from './AboutDialog';
import { backdrop } from './backdrop';
import { ConfirmDialog } from './ConfirmDialog';

type NumKey = {
  [K in keyof Settings]-?: Settings[K] extends number ? K : never;
}[keyof Settings];

interface NumField {
  key: NumKey;
  label: string;
  step: number;
  hint?: string;
}

const PHYSICAL: NumField[] = [
  { key: 'chainring', label: 'Chainring teeth', step: 1 },
  { key: 'cog', label: 'Cog teeth', step: 1 },
];
const PHYSICS: NumField[] = [
  { key: 'riderMass', label: 'Rider mass (kg)', step: 0.5 },
  { key: 'bikeMass', label: 'Bike mass (kg)', step: 0.5 },
];
const ADVANCED: NumField[] = [
  { key: 'cda', label: 'CdA (m²)', step: 0.01 },
  { key: 'crr', label: 'Rolling resistance', step: 0.0005 },
];
/** Kept in the profile of the connected trainer (FR-26.6) */
const TRAINER_MASS: NumField = {
  key: 'trainerMass',
  label: 'Trainer mass (kg)',
  step: 0.5,
  hint: 'The rider mass the trainer assumes when it turns gradient into resistance. Not your weight: that is rider mass. The trainer test measures it.',
};
const ALL = [...PHYSICAL, ...PHYSICS, ...ADVANCED, TRAINER_MASS];

/** The settings each section's reset button restores */
const SECTIONS = {
  physical: ['chainring', 'cog'],
  virtual: ['gearPreset', 'riderMass', 'bikeMass', 'cda', 'crr'],
  app: ['autoPause', 'ghost', 'mapBackground', 'historyWindowMin', 'fitSubSport'],
} as const satisfies Record<string, readonly (keyof Settings)[]>;

/** e.g. `50/34 · 11-34 (1.00 – 4.55)` */
function presetLabel(p: GearPreset): string {
  const { low, high } = presetRange(p);
  const range = `${low.toFixed(2)} – ${high.toFixed(2)}`;
  return p === 'default'
    ? `53/34 · 11-38, default (${range})`
    : `${p.replace(' ', ' · ')} (${range})`;
}

function Section(props: {
  title: string;
  hint?: string;
  onReset: () => void;
  children: ComponentChildren;
}) {
  return (
    <section class="set-section">
      <header>
        <h3>{props.title}</h3>
        <button type="button" class="link" onClick={props.onReset}>
          Reset
        </button>
      </header>
      {props.hint && <p class="hint">{props.hint}</p>}
      {props.children}
    </section>
  );
}

export function SettingsPanel(props: {
  settings: Settings;
  onSave: (s: Settings) => void;
  /** Opens the first-run questions again */
  onSetup: () => void;
  /** A ride is on: the gearing and the trainer test wait until it ends */
  lockGearing?: boolean;
  /** The connected trainer; absent without one */
  trainer?: {
    name: string;
    profile?: TrainerProfile;
    range: InclinationRange;
  };
  /** Deletes the profile of the connected trainer at once */
  onDeleteTrainer: () => void;
  /** Closes the settings and opens the trainer test */
  onTrainerTest: () => void;
  onClose: () => void;
  /** Closes the settings and opens the list of ride fields */
  onFields: () => void;
  /** Closes the settings and opens the zones */
  onZones: () => void;
  /** Closes the settings and opens the calibration ride */
  onCalibrate: () => void;
  debugShown: boolean;
  /** Closes the settings and shows or hides the debug drawer */
  onToggleDebug: () => void;
}) {
  const [s, setS] = useState(props.settings);
  const [about, setAbout] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const trainer = props.trainer;
  const profile = trainer?.profile;
  const max = profile?.maxGradient;
  const made = [profile?.manufacturer, profile?.model].filter(Boolean).join(' ');
  // the trainer may connect, or its profile be deleted, while the dialog is open
  const mass = props.settings.trainerMass;
  useEffect(() => setS((cur) => ({ ...cur, trainerMass: mass })), [mass]);
  const physical = s.gearing === 'physical';
  const unchanged = JSON.stringify(s) === JSON.stringify(props.settings);
  const valid = ALL.every(
    (n) => (physical && PHYSICAL.includes(n)) || (Number.isFinite(s[n.key]) && s[n.key] > 0),
  );

  const reset = (section: keyof typeof SECTIONS) =>
    setS((cur) => {
      const next: Record<string, unknown> = { ...cur };
      for (const k of SECTIONS[section]) next[k] = DEFAULT_SETTINGS[k];
      return next as unknown as Settings;
    });

  const number = (n: NumField) => (
    <label key={n.key}>
      {n.label}
      <input
        type="number"
        step={n.step}
        min="0"
        value={s[n.key]}
        onInput={(e) => {
          const v = e.currentTarget.valueAsNumber;
          setS((cur) => ({ ...cur, [n.key]: v }));
        }}
      />
      {n.hint && <span class="hint">{n.hint}</span>}
    </label>
  );

  return (
    <>
      <div
        class="overlay"
        role="dialog"
        aria-label="Settings"
        {...backdrop(props.onClose, () => unchanged)}
      >
        <form
          class="panel settings"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) props.onSave(s);
          }}
        >
          <h2>Settings</h2>
          <div class="set-body">
            <div class="set-col">
              <section class="set-section">
                <header>
                  <h3>Gearing</h3>
                </header>
                <label>
                  Gears
                  <select
                    value={s.gearing}
                    disabled={props.lockGearing}
                    onChange={(e) => setS({ ...s, gearing: e.currentTarget.value as Gearing })}
                  >
                    <option value="virtual">Virtual gears (the app shifts)</option>
                    <option value="physical">Physical gears (you shift the bike)</option>
                  </select>
                  <span class="hint">
                    {props.lockGearing
                      ? 'Locked during a ride. Change it after you stop.'
                      : physical
                        ? 'The app only simulates the road.'
                        : 'The bike stays in one gear and the app shifts 24 virtual gears.'}
                  </span>
                </label>
                <button type="button" class="link setup" onClick={props.onSetup}>
                  Guided setup…
                </button>
              </section>
              {!physical && (
                <Section
                  title="Physical bike"
                  hint="What is really on the trainer."
                  onReset={() => reset('physical')}
                >
                  {PHYSICAL.map(number)}
                </Section>
              )}
              <section class="set-section">
                <header>
                  <h3>Ride view</h3>
                </header>
                <button type="button" disabled={!unchanged} onClick={props.onFields}>
                  Ride fields…
                </button>
                <button type="button" disabled={!unchanged} onClick={props.onZones}>
                  Zones…
                </button>
                {!unchanged && <p class="hint">Save or cancel your changes first.</p>}
              </section>
              <Section title="App" onReset={() => reset('app')}>
                <label class="check">
                  <input
                    type="checkbox"
                    checked={s.autoPause}
                    onChange={(e) => setS({ ...s, autoPause: e.currentTarget.checked })}
                  />
                  Auto-pause
                </label>
                <label class="check">
                  <input
                    type="checkbox"
                    role="switch"
                    checked={s.ghost}
                    onChange={(e) => setS({ ...s, ghost: e.currentTarget.checked })}
                  />
                  Ghost
                </label>
                <p class="hint">On a route, race your fastest time. The gap to it goes with it.</p>
                <label class="check">
                  <input
                    type="checkbox"
                    role="switch"
                    checked={s.mapBackground}
                    onChange={(e) => setS({ ...s, mapBackground: e.currentTarget.checked })}
                  />
                  Map background
                </label>
                <p class="hint">
                  Loads map pictures from OpenTopoMap, for your routes and for the areas you look at
                  in the route overview. Its server sees your IP address and which area you look at.
                </p>
                <label>
                  Graph window
                  <select
                    value={s.historyWindowMin}
                    onChange={(e) =>
                      setS({
                        ...s,
                        historyWindowMin: Number(
                          e.currentTarget.value,
                        ) as Settings['historyWindowMin'],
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
                  <span class="hint">
                    Strava keeps elevation and position only for a virtual ride. A route ridden
                    below 100 % difficulty, or with a skip, is always saved as indoor cycling.
                  </span>
                </label>
              </Section>
            </div>
            <div class="set-col">
              <Section
                title="Virtual ride"
                hint="The bike and the road the trainer simulates."
                onReset={() => reset('virtual')}
              >
                {!physical && (
                  <>
                    <h4>Virtual bike</h4>
                    <label>
                      Gear table
                      <select
                        value={s.gearPreset}
                        onChange={(e) =>
                          setS({ ...s, gearPreset: e.currentTarget.value as GearPreset })
                        }
                      >
                        {GEAR_PRESETS.map((p) => (
                          <option key={p} value={p}>
                            {presetLabel(p)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                )}
                <h4>Physics</h4>
                {PHYSICS.map(number)}
                <details>
                  <summary>Advanced</summary>
                  {ADVANCED.map(number)}
                </details>
              </Section>
              <section class="set-section">
                <header>
                  <h3>Trainer</h3>
                </header>
                {trainer ? (
                  <>
                    <p>
                      <strong>{trainer.name}</strong>
                      {made && ` · ${made}`}
                      {profile?.firmware && ` · firmware ${profile.firmware}`}
                    </p>
                    {number(TRAINER_MASS)}
                    <p class="hint">
                      Highest gradient:{' '}
                      {max
                        ? `${max.atLeast ? 'at least ' : ''}${max.pct} %, measured`
                        : `${trainer.range.maxPct} %, as the trainer reports it`}
                      <br />
                      {profile?.testedAt
                        ? `Last tested on ${new Date(profile.testedAt).toLocaleDateString()}`
                        : 'Not tested yet'}
                    </p>
                    <button
                      type="button"
                      disabled={!unchanged || props.lockGearing}
                      onClick={props.onTrainerTest}
                    >
                      Trainer test…
                    </button>
                    {!unchanged && <p class="hint">Save or cancel your changes first.</p>}
                    {props.lockGearing && <p class="hint">Test it after you stop the ride.</p>}
                    {profile && (
                      <button
                        type="button"
                        class="link setup"
                        onClick={() => setConfirmDelete(true)}
                      >
                        Delete profile
                      </button>
                    )}
                  </>
                ) : (
                  <p class="hint">Connect a trainer to see its profile and to test it.</p>
                )}
              </section>
              <section class="set-section">
                <header>
                  <h3>Troubleshooting</h3>
                </header>
                {/* both leave the dialog, so unsaved changes have to be settled first */}
                {!physical && (
                  <button type="button" disabled={!unchanged} onClick={props.onCalibrate}>
                    Calibration ride…
                  </button>
                )}
                <button type="button" disabled={!unchanged} onClick={props.onToggleDebug}>
                  {props.debugShown ? 'Hide debug drawer' : 'Show debug drawer'}
                </button>
                {!unchanged && <p class="hint">Save or cancel your changes first.</p>}
              </section>
            </div>
          </div>
          <div class="row set-footer">
            <button type="button" onClick={() => setAbout(true)}>
              About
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
      {about && <AboutDialog onClose={() => setAbout(false)} />}
      {confirmDelete && (
        <ConfirmDialog
          title="Delete this trainer profile?"
          message="Its trainer mass and test result are removed from this device. The trainer starts again with the defaults."
          confirmLabel="Delete profile"
          danger
          onConfirm={() => {
            setConfirmDelete(false);
            props.onDeleteTrainer();
          }}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </>
  );
}
