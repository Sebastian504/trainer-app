import type { Controller } from '../controller';
import { freeStones, routeStones, workoutStones, type Stone } from '../milestones';
import { ascentRemaining, bandColor, gradientAt } from '../route';
import { totalSeconds } from '../workout';

/** The stones below the gradient: the cap takes the colour of what is being ridden */
export function Milestones({ c }: { c: Controller }) {
  const rec = c.recorder;
  const active = rec.status === 'running' || rec.status === 'paused';
  let stones: Stone[];
  let cap = 'var(--accent)';
  // the warm-up is a flat road, not the course
  const r = c.warmingUp ? undefined : c.route;
  const w = c.workout;
  const pos = c.position;
  if (r) {
    const d = active && rec.ride?.route ? Math.min(c.routePosition, r.length) : 0;
    stones = routeStones(r.length - d, ascentRemaining(r, d));
    cap = bandColor(gradientAt(r, d));
  } else if (w && pos && !pos.complete) {
    const step = w.steps[pos.index];
    const done = c.workoutRunning ? rec.timerSeconds : 0;
    stones = workoutStones(totalSeconds(w.steps), done, w.steps.length - pos.index);
    cap = step?.control === 'erg' && c.ergAvailable ? 'var(--erg)' : 'var(--free)';
  } else {
    const metres = active ? (c.state.snapshot().distance ?? 0) : 0;
    stones = freeStones(metres, active ? rec.timerSeconds : 0);
  }
  return (
    <dl class="stones">
      {stones.map((s, i) => (
        <div class="stone" key={i} style={{ '--cap': cap }}>
          <dt>{s.head}</dt>
          <dd>
            <b>{s.value}</b> <span>{s.unit}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
