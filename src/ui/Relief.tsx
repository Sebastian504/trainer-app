import { useMemo } from 'preact/hooks';
import { contourPaths, contourStep, randomHills, RELIEF_H, RELIEF_W } from '../contours';

/** Made once per launch */
const HILLS = randomHills();

export function Relief({ gradientPct }: { gradientPct: number }) {
  // half percent steps: the lines are only redrawn when the road changes noticeably
  const g = Math.round(Math.abs(gradientPct) * 2) / 2;
  const paths = useMemo(() => contourPaths(HILLS, contourStep(g)), [g]);
  return (
    <svg
      class="relief"
      viewBox={`0 0 ${RELIEF_W} ${RELIEF_H}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <path class="thin" d={paths.thin} />
      <path class="strong" d={paths.strong} />
    </svg>
  );
}
