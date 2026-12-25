import type { Controller } from '../controller';
import { bandColor } from '../route';

const signed = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1)}`;

/**
 * The − and + that the ↑ and ↓ keys also drive. Along a route they set the difficulty,
 * otherwise the gradient (FR-4, FR-11.7). Disabled while ERG holds the power.
 */
export function useGradientControl(c: Controller) {
  const route = c.routeActive && !c.warmingUp;
  return {
    /** A route ridden easier than it is: the shown gradient is less than the road's */
    eased: route && c.difficulty !== 100,
    label: route ? 'Difficulty %' : 'Gradient %',
    value: route ? String(c.difficulty) : signed(c.state.gradient * 100),
    down: () => c.changeGradient(-1),
    up: () => c.changeGradient(1),
    downLabel: route ? 'Difficulty down' : 'Gradient down',
    upLabel: route ? 'Difficulty up' : 'Gradient up',
    disabled: c.ergActive || c.warmingUp,
  };
}

/** The gradient on the left, in a free ride or workout (a route has its own card) */
export function GradientPanel({ c }: { c: Controller }) {
  const g = useGradientControl(c);
  const pct = c.state.gradient * 100;
  // the wedge under the number rises or falls with the road
  const lift = Math.max(-5, Math.min(15, pct));
  const wedge = lift >= 0 ? `M0 20L100 ${19 - lift * 1.25}V20Z` : `M0 ${19 + lift * 3}L100 20H0Z`;
  return (
    <div class={`gpanel${g.disabled ? ' off' : ''}`}>
      <div class="glabel">Gradient</div>
      <div class="gp-val" style={{ color: g.disabled ? undefined : bandColor(pct) }}>
        {g.value}
        <small>%</small>
      </div>
      <div class="gp-btns">
        <button class="step" aria-label={g.upLabel} disabled={g.disabled} onClick={g.up}>
          +
        </button>
        <button class="step" aria-label={g.downLabel} disabled={g.disabled} onClick={g.down}>
          −
        </button>
      </div>
      <svg class="wedge" viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true">
        <path d={wedge} fill={bandColor(pct)} />
      </svg>
    </div>
  );
}

/** Compact version inside the route card */
export function DifficultyControl({ c }: { c: Controller }) {
  const g = useGradientControl(c);
  return (
    <div class={`dctl${g.eased ? ' eased' : ''}`}>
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
