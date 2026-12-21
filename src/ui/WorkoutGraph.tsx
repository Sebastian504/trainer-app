import type { Step } from '../workout';
import { peakWatts, totalSeconds } from '../workout';

const W = 600;
const H = 100;

/**
 * The whole workout as target power over time (FR-10.9). Steps with a power target are bars, a
 * ramp is a slope; free steps have no target and are a low grey band, and max-effort steps are full-height red bars. With
 * `now`, the part already ridden is dimmed and a marker shows the position.
 */
export function WorkoutGraph(props: { steps: readonly Step[]; now?: number; class?: string }) {
  const { steps, now } = props;
  const total = totalSeconds(steps) || 1;
  const top = Math.max(100, ...steps.map((s) => peakWatts(s) ?? 0)) * 1.1;
  const x = (s: number) => (s / total) * W;
  const y = (w: number) => H - (w / top) * H;
  const nowX = now === undefined ? undefined : x(Math.min(now, total));
  return (
    <svg
      class={`wgraph ${props.class ?? ''}`}
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {steps.map((s) => {
        const cls = `bar ${s.kind === 'max' ? 'max' : s.watts === undefined ? 'free' : s.control}`;
        const x0 = x(s.start);
        const x1 = x0 + Math.max(1, x(s.seconds) - 1);
        if (s.watts !== undefined && s.rampTo !== undefined) {
          return (
            <polygon
              key={s.index}
              class={cls}
              points={`${x0},${H} ${x0},${y(s.watts)} ${x1},${y(s.rampTo)} ${x1},${H}`}
            />
          );
        }
        // a max effort has no target but is the hardest part: full height, in red
        const h = s.kind === 'max' ? H : s.watts === undefined ? H * 0.18 : (s.watts / top) * H;
        return <rect key={s.index} class={cls} x={x0} width={x1 - x0} y={H - h} height={h} />;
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
