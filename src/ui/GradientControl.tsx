import type { Controller } from '../controller';

const signed = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1)}`;

/**
 * The − and + that the ↑ and ↓ keys also drive. Along a route they set the difficulty,
 * otherwise the gradient (FR-4, FR-11.7). Disabled while ERG holds the power.
 */
export function useGradientControl(c: Controller) {
  const route = c.routeActive;
  return {
    label: route ? 'Difficulty %' : 'Gradient %',
    value: route ? String(c.difficulty) : signed(c.state.gradient * 100),
    down: () => c.changeGradient(-1),
    up: () => c.changeGradient(1),
    downLabel: route ? 'Difficulty down' : 'Gradient down',
    upLabel: route ? 'Difficulty up' : 'Gradient up',
    disabled: c.ergActive,
  };
}

/** Gradient panel on the left in a free ride or workout (no route card to carry it) */
export function GradientPanel({ c }: { c: Controller }) {
  const g = useGradientControl(c);
  return (
    <div class="wcard gpanel">
      <div class="glabel">{g.label}</div>
      <div class="gp-row">
        <button class="step" aria-label={g.downLabel} disabled={g.disabled} onClick={g.down}>
          −
        </button>
        <div class="gp-val">{g.value}</div>
        <button class="step" aria-label={g.upLabel} disabled={g.disabled} onClick={g.up}>
          +
        </button>
      </div>
    </div>
  );
}

/** Compact version inside the route card */
export function DifficultyControl({ c }: { c: Controller }) {
  const g = useGradientControl(c);
  return (
    <div class="dctl">
      <div class="glabel">{g.label}</div>
      <div class="dc-row">
        <button class="step" aria-label={g.downLabel} disabled={g.disabled} onClick={g.down}>
          −
        </button>
        <span class="dc-val">{g.value}</span>
        <button class="step" aria-label={g.upLabel} disabled={g.disabled} onClick={g.up}>
          +
        </button>
      </div>
    </div>
  );
}
