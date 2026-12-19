import type { Controller } from '../controller';
import { ascentRemaining, elevationAt, gradientAt } from '../route';
import { km } from './format';
import { bandColor, mapGeometry, RouteMap, RouteProfile } from './RouteViews';

const signed = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1)}`;

const WIDE_ASPECT = 2.6;

/** Elevation profile, map and climb numbers below the gear tile (FR-11.8). */
export function RouteCard({
  c,
  climb,
  onToggle,
}: {
  c: Controller;
  climb: boolean;
  onToggle: () => void;
}) {
  const r = c.route;
  if (!r) return null;
  // The last ride stays in the recorder after Stop, so check that one is on
  const status = c.recorder.status;
  const started = !!c.recorder.ride?.route && (status === 'running' || status === 'paused');
  const d = started ? Math.min(c.state.distance, r.length) : 0;
  // A squarish or tall map goes left of the numbers, a wide one gets the full width above them
  const wide = mapGeometry(r).aspect > WIDE_ASPECT;
  return (
    <div class={`wcard rcard ${wide ? 'wide' : 'tall'}`}>
      <div class="wname rhead">
        <span>
          {r.name}
          <span class="hint">
            {' '}
            · {km(r.length)} km · +{Math.round(r.ascent)} m
          </span>
        </span>
        <button
          class="focus"
          onClick={onToggle}
          title="Switch between ride values and the climb view (V)"
          aria-pressed={climb}
        >
          {climb ? '⤡ Ride view' : '⤢ Climb view'}
        </button>
      </div>
      <RouteProfile route={r} at={started ? d : undefined} />
      <div class="rrow">
        <RouteMap route={r} at={started ? d : undefined} />
        <div class="rside">
          <div class="grad">
            <div class="glabel">Gradient %</div>
            <div class="gval" style={{ color: bandColor(gradientAt(r, d)) }}>
              {signed(c.state.gradient * 100)}
            </div>
          </div>
          <dl class="rnums">
            <div>
              <dt>Ridden km</dt>
              <dd>{km(d)}</dd>
            </div>
            <div>
              <dt>Remaining km</dt>
              <dd>{km(r.length - d)}</dd>
            </div>
            <div>
              <dt>Ascent remaining m</dt>
              <dd>{Math.round(ascentRemaining(r, d))}</dd>
            </div>
            <div>
              <dt>Elevation m</dt>
              <dd>{Math.round(elevationAt(r, d))}</dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}
