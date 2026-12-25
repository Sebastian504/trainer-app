/** The ghost's marker and the gap to it (FR-25.6) */
import { gapLabel, parGapLabel } from '../race';

/**
 * A round-topped, half-transparent figure with two eyes, a cycling helmet, and one tail that
 * trails back. Drawn around (0, 0), 24 units wide.
 */
export function GhostShape({ best }: { best?: boolean }) {
  return (
    <g class={`ghost-shape${best ? ' best' : ''}`}>
      <path
        class="gh-body"
        d="M1-7C7-7 10-2 10 3v5q0 3-3 2t-4 0t-4-1q-3 1-5-1t-6-1q4-2 4-7C-8-4-4-7 1-7Z"
      />
      <ellipse class="gh-eye" cx="1.5" cy="1" rx="1.5" ry="2" />
      <ellipse class="gh-eye" cx="6.5" cy="1" rx="1.5" ry="2" />
      <path class="gh-helmet" d="M-7-3C-7-9-2-11 2-11s8 3 8 8q-4-2-8-2t-9 2Z" />
      <path class="gh-vent" d="M-3-7q3-2 6-2M-1-5.500q3-1 6 0" />
    </g>
  );
}

const sideClass = (side: number) => (side < 0 ? ' ahead' : side > 0 ? ' behind' : '');

/** "−8 s" or "+12 s", green ahead and red behind; the sign carries the meaning */
export function Gap({ gap, label = 'Ghost' }: { gap: number; label?: string }) {
  const g = gapLabel(gap);
  return (
    <div class={`gap${sideClass(g.side)}`}>
      <div class="glabel" aria-hidden="true">
        {label}
      </div>
      <div class="gapval" aria-hidden="true">
        {g.text}
      </div>
      <span class="sr-only">
        {label}: {g.spoken}
      </span>
    </div>
  );
}

/** The gap to the par ghost: "8 s under par"; the words carry the meaning */
export function ParGap({ gap }: { gap: number }) {
  const g = parGapLabel(gap);
  return (
    <div class={`gap${sideClass(g.side)}`}>
      <div class="gapval">{g.text}</div>
      <div class="glabel">{g.note}</div>
    </div>
  );
}
