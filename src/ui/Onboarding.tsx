import { useState } from 'preact/hooks';
import type { Gearing, Settings } from '../types';

type Key = 'chainring' | 'cog' | 'riderMass' | 'bikeMass';

const FIELDS: { key: Key; label: string; hint: string; step: number }[] = [
  {
    key: 'chainring',
    label: 'Chainring teeth',
    hint: 'The front ring your chain is on.',
    step: 1,
  },
  {
    key: 'cog',
    label: 'Cog teeth',
    hint: 'The rear cog your chain is on.',
    step: 1,
  },
  { key: 'riderMass', label: 'Your weight (kg)', hint: 'Without the bike.', step: 0.5 },
  {
    key: 'bikeMass',
    label: 'Bike weight (kg)',
    hint: 'About 8 to 12 kg for most bikes.',
    step: 0.5,
  },
];

const GEARINGS: { value: Gearing; label: string; text: string }[] = [
  {
    value: 'virtual',
    label: 'Virtual gears',
    text: 'The app shifts 24 gears for you with its buttons. Your bike stays in one gear.',
  },
  {
    value: 'physical',
    label: 'Physical gears',
    text: 'You shift your bike as on the road. The app only simulates the road.',
  },
];

/**
 * First run: how the rider shifts, then the numbers only the rider knows (FR-8.3, FR-17.1).
 * Everything else stays at its default. The gearing has no default on a first run.
 */
export function Onboarding(props: {
  settings: Settings;
  /** The rider has chosen before: show that choice, else none is selected */
  chosen: boolean;
  onSave: (s: Settings) => void;
  onSkip: (gearing: Gearing) => void;
  /** Coming from another address or computer */
  onImport: () => void;
}) {
  const [s, setS] = useState(props.settings);
  const [gearing, setGearing] = useState<Gearing | undefined>(
    props.chosen ? props.settings.gearing : undefined,
  );
  const fields = gearing === 'physical' ? FIELDS.filter((f) => f.key.endsWith('Mass')) : FIELDS;
  const valid = !!gearing && fields.every((f) => Number.isFinite(s[f.key]) && s[f.key] > 0);

  return (
    <div class="overlay" role="dialog" aria-label="Set up your bike">
      <form
        class="panel"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && gearing) props.onSave({ ...s, gearing });
        }}
      >
        <h2>Set up your bike</h2>
        <fieldset class="gearing-choice">
          <legend>How do you shift on the trainer?</legend>
          {GEARINGS.map((g) => (
            <label key={g.value} class="check">
              <input
                type="radio"
                name="gearing"
                value={g.value}
                checked={gearing === g.value}
                onChange={() => setGearing(g.value)}
              />
              <span>
                <strong>{g.label}</strong>
                <span class="hint"> · {g.text}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {gearing === 'virtual' && (
          <p class="hint">
            The app turns the gear you pedal in on the trainer into a virtual gear with 24 steps. It
            needs to know which real gear that is, and how heavy you are, to make climbs feel right.
          </p>
        )}
        {gearing === 'physical' && (
          <p class="hint">
            The app needs to know how heavy you are to make climbs feel right. Your bike's gears do
            the rest.
          </p>
        )}
        {fields.map((f) => (
          <label key={f.key}>
            {f.label}
            <input
              type="number"
              inputMode="decimal"
              step={f.step}
              min="0"
              value={s[f.key]}
              onInput={(e) => {
                const v = e.currentTarget.valueAsNumber;
                setS((cur) => ({ ...cur, [f.key]: v }));
              }}
            />
            <span class="hint">{f.hint}</span>
          </label>
        ))}
        {gearing === 'virtual' && (
          <p class="hint">
            Pick one gear on your bike and leave it there for the whole ride. Shift with the buttons
            on screen, not on the bike. You can change all of this later in Settings.
          </p>
        )}
        {gearing === 'physical' && (
          <p class="hint">You can change all of this later in Settings.</p>
        )}
        {!valid && (
          <p class="warn" role="status">
            {gearing
              ? 'Fill in every field with a number above 0 to save.'
              : 'Choose virtual or physical gears to continue.'}
          </p>
        )}
        <p class="hint">
          Used the app before?{' '}
          <button type="button" class="link" onClick={props.onImport}>
            Import a backup
          </button>
        </p>
        <div class="row">
          <button
            type="button"
            disabled={!gearing}
            onClick={() => gearing && props.onSkip(gearing)}
          >
            Use the defaults
          </button>
          <button type="submit" class="primary" disabled={!valid}>
            Save
          </button>
        </div>
      </form>
    </div>
  );
}
