import type { Controller } from '../controller';
import { ascentRemaining, elevationAt } from '../route';
import { km, pct } from './format';
import { RouteMap, RouteProfile } from './RouteViews';

/** Elevation profile, map and climb numbers below the gear tile (FR-11.8). */
export function RouteCard({ c }: { c: Controller }) {
  const r = c.route;
  if (!r) return null;
  const started = !!c.recorder.ride?.route;
  const d = started ? Math.min(c.state.distance, r.length) : 0;
  return (
    <div class="wcard rcard">
      <div class="wname">
        {r.name}
        <span class="hint">
          {' '}
          · {km(r.length)} km · +{Math.round(r.ascent)} m
        </span>
      </div>
      <RouteProfile route={r} at={started ? d : undefined} />
      <div class="rrow">
        <RouteMap route={r} at={started ? d : undefined} />
        <dl class="rnums">
          <div class="grad">
            <dt>Gradient</dt>
            <dd>{pct(c.state.gradient)}</dd>
          </div>
          <div>
            <dt>Difficulty</dt>
            <dd>{c.difficulty}%</dd>
          </div>
          <div>
            <dt>Ridden</dt>
            <dd>{km(d)} km</dd>
          </div>
          <div>
            <dt>Remaining</dt>
            <dd>{km(r.length - d)} km</dd>
          </div>
          <div>
            <dt>Ascent left</dt>
            <dd>{Math.round(ascentRemaining(r, d))} m</dd>
          </div>
          <div>
            <dt>Elevation</dt>
            <dd>{Math.round(elevationAt(r, d))} m</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
