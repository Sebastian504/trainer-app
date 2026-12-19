import { useState } from 'preact/hooks';
import type { Settings } from '../types';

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

/** First run: the four numbers only the rider knows (FR-8.3). Everything else stays at its default. */
export function Onboarding(props: {
  settings: Settings;
  onSave: (s: Settings) => void;
  onSkip: () => void;
}) {
  const [s, setS] = useState(props.settings);
  const valid = FIELDS.every((f) => Number.isFinite(s[f.key]) && s[f.key] > 0);

  return (
    <div class="overlay" role="dialog" aria-label="Set up your bike">
      <form
        class="panel"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) props.onSave(s);
        }}
      >
        <h2>Set up your bike</h2>
        <p class="hint">
          The app turns the gear you pedal in on the trainer into a virtual gear with 24 steps, and
          shifts it with its own buttons. It needs to know which real gear that is, and how heavy
          you are, to make climbs feel right.
        </p>
        {FIELDS.map((f) => (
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
        <p class="hint">
          Pick one gear on your bike and leave it there for the whole ride. Shift with the buttons
          on screen, not on the bike. You can change all of this later in Settings.
        </p>
        <div class="row">
          <button type="button" onClick={props.onSkip}>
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
