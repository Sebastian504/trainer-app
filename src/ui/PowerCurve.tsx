import { useState } from 'preact/hooks';
import { powerAt, type Effort } from '../ability';
import { CURVE_FROM_S, CURVE_TO_S, predictedCurve } from '../powerCurve';
import { formatRaceTime } from '../race';

const TICKS: [number, string][] = [
  [120, '2 min'],
  [300, '5 min'],
  [1200, '20 min'],
  [3600, '1 h'],
  [10800, '3 h'],
];
const span = Math.log(CURVE_TO_S / CURVE_FROM_S);
/** Percent from the left, on a logarithmic time axis */
const xOf = (seconds: number) => (Math.log(seconds / CURVE_FROM_S) / span) * 100;
const duration = (s: number) => formatRaceTime(Math.round(s)).replace(/\.\d$/, '');

/** The predicted line and the best efforts as dots; a pointer reads off any duration */
export function PowerCurve(props: {
  values?: { cp: number; wprime: number };
  efforts: readonly Effort[];
}) {
  const { values, efforts } = props;
  const [at, setAt] = useState<number>();
  if (!values && !efforts.length) {
    return <p class="hint">Ride a few minutes, and your best efforts appear here.</p>;
  }
  const line = values ? predictedCurve(values) : [];
  const all = [...line, ...efforts].map((e) => e.watts);
  const low = Math.floor((Math.min(...all) * 0.9) / 50) * 50;
  const high = Math.max(low + 100, Math.ceil((Math.max(...all) * 1.02) / 50) * 50);
  /** Percent from the top */
  const yOf = (watts: number) => (1 - (watts - low) / (high - low)) * 100;
  const step = Math.max(50, Math.ceil((high - low) / 4 / 50) * 50);
  const rows: number[] = [];
  for (let w = low; w <= high; w += step) rows.push(w);
  // the effort the pointer is on, if one is near
  const near =
    at === undefined ? undefined : efforts.find((e) => Math.abs(xOf(e.seconds) - xOf(at)) < 2.5);
  const seconds = near?.seconds ?? at;

  const point = (e: PointerEvent) => {
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    if (!box.width) return;
    const share = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
    setAt(CURVE_FROM_S * Math.exp(share * span));
  };

  return (
    <figure class="pcurve">
      <figcaption class="pc-legend" aria-live="polite">
        {seconds === undefined ? (
          <>
            {values && <span class="pc-key is-line">Predicted</span>}
            {efforts.length > 0 && <span class="pc-key is-effort">Your best efforts</span>}
          </>
        ) : (
          <span>
            <strong>{duration(seconds)}</strong>
            {values && ` · predicted ${Math.round(powerAt(values, seconds))} W`}
            {near && ` · your best ${Math.round(near.watts)} W`}
          </span>
        )}
      </figcaption>
      <div class="pc-frame">
        <div
          class="pc-plot"
          role="img"
          aria-label={`Power curve from 2 minutes to 3 hours${efforts.length ? `, with ${efforts.length} best efforts` : ''}`}
          onPointerMove={point}
          onPointerDown={point}
          onPointerLeave={() => setAt(undefined)}
        >
          {rows.map((w) => (
            <span key={w} class="pc-row" style={{ top: `${yOf(w)}%` }}>
              <span>{w} W</span>
            </span>
          ))}
          {values && (
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <polyline points={line.map((e) => `${xOf(e.seconds)},${yOf(e.watts)}`).join(' ')} />
            </svg>
          )}
          {seconds !== undefined && <span class="pc-cross" style={{ left: `${xOf(seconds)}%` }} />}
          {efforts.map((e) => (
            <span
              key={e.seconds}
              class="pc-dot"
              style={{ left: `${xOf(e.seconds)}%`, top: `${yOf(e.watts)}%` }}
            />
          ))}
        </div>
        <div class="pc-ticks" aria-hidden="true">
          {TICKS.map(([s, label]) => (
            <span key={s} style={{ left: `${xOf(s)}%` }}>
              {label}
            </span>
          ))}
        </div>
      </div>
      {values && (
        <p class="pc-marks">
          Predicted:{' '}
          {TICKS.slice(1, 4)
            .map(([s, label]) => `${label} ${Math.round(powerAt(values, s))} W`)
            .join(' · ')}
        </p>
      )}
    </figure>
  );
}
