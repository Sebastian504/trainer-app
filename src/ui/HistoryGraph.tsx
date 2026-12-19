import { useMemo } from 'preact/hooks';
import { buildPaths, niceScale, visibleValues, type Accessor, type ScaleRule } from '../graph';
import type { HistoryBuffer } from '../history';

export interface Layer {
  get: Accessor;
  /** 'main' is the series to read; 'raw' is fainter, drawn behind a main one */
  cls: 'main' | 'raw';
  /** Draw the filled area under the line */
  fill?: boolean;
}

const W = 600;
const H = 100;

/**
 * Decorative sparkline behind a tile (FR-9.4, FR-9.7). Newest data at the "now" position,
 * which is the right edge unless `nowPos` says otherwise (FR-9.10). Redraws once per
 * second, when the history advances, not with the tile refresh.
 */
export function HistoryGraph(props: {
  history: HistoryBuffer;
  windowMin: number;
  layers: Layer[];
  rule: ScaleRule;
  /** Series that decide the scale; defaults to the layers. Lets two tiles share a scale. */
  scaleFrom?: Accessor[];
  nowPos?: number;
}) {
  const { history, windowMin, layers, rule, scaleFrom, nowPos } = props;
  const drawn = useMemo(() => {
    const windowMs = windowMin * 60_000;
    const { points, now } = history;
    const values = (scaleFrom ?? layers.map((l) => l.get)).flatMap((g) =>
      visibleValues(points, g, now, windowMs),
    );
    const scale = niceScale(values, rule);
    return layers.map((l) => ({
      l,
      ...buildPaths(points, l.get, { now, windowMs, scale, width: W, height: H, nowPos }),
    }));
  }, [history.version, windowMin]);
  if (drawn.every((d) => !d.line)) return null;
  return (
    <svg class="graph" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      {/* areas first, so a filled series never hides the lines of another */}
      {drawn.map(({ l, area }) => l.fill && <path class="area" d={area} />)}
      {drawn.map(({ l, line }) => (
        <path class={`line ${l.cls}`} d={line} />
      ))}
    </svg>
  );
}
