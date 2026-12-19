import type { Step } from '../workout';
import { totalSeconds } from '../workout';

const W = 600;
const H = 100;

/**
 * The whole workout as target power over time (FR-10.9). Steps with a power target are bars;
 * free and max-effort steps have no target and are a low hatched band. With `now`, the part
 * already ridden is dimmed and a marker shows the position.
 */
export function WorkoutGraph(props: { steps: readonly Step[]; now?: number; class?: string }) {
  const { steps, now } = props;
  const total = totalSeconds(steps) || 1;
  const top = Math.max(100, ...steps.map((s) => s.watts ?? 0)) * 1.1;
  const x = (s: number) => (s / total) * W;
  const nowX = now === undefined ? undefined : x(Math.min(now, total));
  return (
    <svg
      class={`wgraph ${props.class ?? ''}`}
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {steps.map((s) => {
        const h = s.watts === undefined ? H * 0.18 : (s.watts / top) * H;
        return (
          <rect
            key={s.index}
            class={`bar ${s.watts === undefined ? 'free' : s.control}`}
            x={x(s.start)}
            width={Math.max(1, x(s.seconds) - 1)}
            y={H - h}
            height={h}
          />
        );
      })}
      {nowX !== undefined && (
        <>
          <rect class="past" x={0} y={0} width={nowX} height={H} />
          <line class="now" x1={nowX} x2={nowX} y1={0} y2={H} />
        </>
      )}
    </svg>
  );
}
