import { useMemo } from 'preact/hooks';
import { bandColor, coordsAt, elevationAt, routeSections, type Route } from '../route';
import type { RouteGap } from '../types';
import { GhostShape } from './Ghost';
import { TiledMap } from './TiledMap';

export { bandColor };

const W = 300;
const H = 100;

/** Elevation profile of the whole route, filled by gradient band (FR-11.8). `at` is the distance in m. */
export function RouteProfile({
  route,
  at,
  gaps,
  ghost,
  best,
  class: cls,
}: {
  route: Route;
  at?: number;
  /** Where the ghost is, m; its marker lies over the parent box, which the profile must fill */
  ghost?: number;
  /** Where your best score is, beside the par ghost (FR-29.6) */
  best?: number;
  /** Stretches skipped in this ride, greyed out */
  gaps?: readonly RouteGap[] | undefined;
  class?: string;
}) {
  const { paths, area, top } = useMemo(() => {
    const e = route.elevation;
    const lo = Math.min(...e);
    const hi = Math.max(...e);
    const span = Math.max(hi - lo, 20); // a flat route stays flat
    const x = (m: number) => (m / route.length) * W;
    const y = (m: number) => H - 6 - ((elevationAt(route, m) - lo) / span) * (H - 14);
    /** The area under the profile between two distances */
    const area = (from: number, to: number) => {
      const at = [from];
      for (let m = (Math.floor(from / route.step) + 1) * route.step; m < to; m += route.step) {
        at.push(m);
      }
      at.push(to);
      const top = at.map((m) => `L${x(m).toFixed(1)},${y(m).toFixed(1)}`).join('');
      return `M${x(from).toFixed(1)},${H}${top}L${x(to).toFixed(1)},${H}Z`;
    };
    const paths = routeSections(route).map((s) => ({
      d: area(s.from, s.to),
      fill: bandColor(s.gradient),
    }));
    /** Height of the road, in percent from the top of the box */
    const top = (m: number) => (y(m) / H) * 100;
    return { paths, area, top };
  }, [route]);
  const px = at === undefined ? undefined : Math.min(1, Math.max(0, at / route.length)) * W;
  const svg = (
    <svg
      class={`route-profile ${cls ?? ''}`}
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      role="img"
      aria-label="Elevation profile"
    >
      {paths.map((p, i) => (
        <path key={i} d={p.d} fill={p.fill} stroke={p.fill} stroke-width="0.6" />
      ))}
      {px !== undefined && (
        <>
          <rect x="0" y="0" width={px} height={H} fill="var(--bg)" opacity="0.6" />
          {gaps?.map((g) => (
            <path key={g.from} class="skipped" d={area(g.from, g.to)} />
          ))}
          <line
            x1={px}
            x2={px}
            y1="0"
            y2={H}
            stroke="#fff"
            stroke-width="2"
            vector-effect="non-scaling-stroke"
          />
        </>
      )}
    </svg>
  );
  if (ghost === undefined) return svg;
  const mark = (at: number, isBest?: boolean) => {
    const m = Math.min(Math.max(at, 0), route.length);
    return (
      <svg
        class="ghost-mark"
        viewBox="-12 -12 24 24"
        style={{ left: `${(m / route.length) * 100}%`, top: `${top(m)}%` }}
        aria-hidden="true"
      >
        <GhostShape best={isBest} />
      </svg>
    );
  };
  return (
    <>
      {svg}
      {best !== undefined && mark(best, true)}
      {mark(ghost)}
      {/* the rider's line lies above the ghost */}
      {px !== undefined && <div class="rider-line" style={{ left: `${(px / W) * 100}%` }} />}
    </>
  );
}

const MAP = 100;
const PAD = 6;
const MAX_POINTS = 400;

/** The route drawn north up in a box that has the route's own aspect ratio (width / height). */
export function mapGeometry(route: Route) {
  const lat0 = route.lat.reduce((a, b) => a + b, 0) / route.lat.length;
  const lon0 = route.lon.reduce((a, b) => a + b, 0) / route.lon.length;
  const cos = Math.cos((lat0 * Math.PI) / 180);
  const xs = route.lon.map((lo) => (lo - lon0) * cos);
  const ys = route.lat.map((la) => -(la - lat0));
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const w = Math.max(Math.max(...xs) - minX, 1e-9);
  const h = Math.max(Math.max(...ys) - minY, 1e-9);
  const scale = (MAP - 2 * PAD) / Math.max(w, h);
  const width = w * scale + 2 * PAD;
  const height = h * scale + 2 * PAD;
  const project = (lat: number, lon: number) => ({
    x: PAD + ((lon - lon0) * cos - minX) * scale,
    y: PAD + (-(lat - lat0) - minY) * scale,
  });
  const every = Math.max(1, Math.ceil(route.lat.length / MAX_POINTS));
  const pts = route.lat.map((la, i) => project(la, route.lon[i] as number));
  return { project, pts, every, width, height, aspect: width / height };
}

/** The route as a line from its coordinates, north up, no tiles (FR-11.8). */
function LineMap({
  route,
  at,
  ghost,
  best,
  class: cls,
}: {
  route: Route;
  at?: number;
  ghost?: number;
  best?: number;
  class?: string;
}) {
  const geo = useMemo(() => mapGeometry(route), [route]);
  const line = (pts: { x: number; y: number }[]) =>
    pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const whole = useMemo(
    () => line(geo.pts.filter((_, i) => i % geo.every === 0 || i === geo.pts.length - 1)),
    [geo],
  );
  let ridden = '';
  let dot: { x: number; y: number } | undefined;
  if (at !== undefined) {
    const d = Math.min(Math.max(at, 0), route.length);
    const here = coordsAt(route, d);
    dot = geo.project(here.lat, here.lon);
    const upTo = Math.floor(d / route.step);
    const done = geo.pts.slice(0, upTo + 1).filter((_, i) => i % geo.every === 0);
    ridden = line([...done, dot]);
  }
  let haunt: { x: number; y: number } | undefined;
  if (ghost !== undefined) {
    const there = coordsAt(route, ghost);
    haunt = geo.project(there.lat, there.lon);
  }
  return (
    <svg
      class={`route-map ${cls ?? ''}`}
      viewBox={`0 0 ${geo.width.toFixed(1)} ${geo.height.toFixed(1)}`}
      style={{ '--aspect': String(geo.aspect) }}
      role="img"
      aria-label="Map"
    >
      <polyline
        points={whole}
        fill="none"
        stroke="#4b5563"
        stroke-width="2"
        stroke-linejoin="round"
        vector-effect="non-scaling-stroke"
      />
      {ridden && (
        <polyline
          points={ridden}
          fill="none"
          stroke="#4ade80"
          stroke-width="3"
          stroke-linejoin="round"
          vector-effect="non-scaling-stroke"
        />
      )}
      {best !== undefined &&
        (() => {
          const there = coordsAt(route, best);
          const p = geo.project(there.lat, there.lon);
          return (
            <g transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) scale(0.4)`}>
              <GhostShape best />
            </g>
          );
        })()}
      {haunt && (
        <g transform={`translate(${haunt.x.toFixed(1)} ${haunt.y.toFixed(1)}) scale(0.4)`}>
          <GhostShape />
        </g>
      )}
      {dot && (
        <circle cx={dot.x} cy={dot.y} r="3" fill="#fff" stroke="var(--bg)" stroke-width="1" />
      )}
    </svg>
  );
}

/** The route on a map (FR-20), or with `tiles` off only its line, fitted to the route */
export function RouteMap(props: {
  route: Route;
  at?: number;
  ghost?: number;
  best?: number;
  class?: string;
  tiles: boolean;
  /** Centred on the rider instead of showing the whole route; needs tiles */
  follow?: boolean;
}) {
  const { tiles, follow, ...rest } = props;
  if (!tiles) return <LineMap {...rest} />;
  return <TiledMap {...rest} follow={follow} aspect={mapGeometry(props.route).aspect} />;
}

const THUMB_W = 60;
const THUMB_H = 28;
const thumbPaths = new WeakMap<
  number[],
  { scale: number; low: number; line: string; area: string }
>();

/**
 * Elevation thumbnail of a route row (FR-15.9). Decorative; drawn once per route and scale, and
 * reused. `scale` is the biggest relief in the list in metres and `low` the smallest. The route's
 * height is its own shape drawn linearly. How much of the row it fills depends on its relief: the
 * logarithm spreads the list from half the height (`low`) to all of it (`scale`).
 */
export function RouteThumb({
  points,
  scale,
  low,
}: {
  points: number[];
  scale: number;
  low: number;
}) {
  if (points.length < 2) return <span class="thumb route-thumb" aria-hidden="true" />;
  let paths = thumbPaths.get(points);
  if (paths?.scale !== scale || paths.low !== low) {
    const x = (i: number) => ((i / (points.length - 1)) * THUMB_W).toFixed(1);
    const relief = Math.max(1, ...points);
    const span = Math.log(scale) - Math.log(low);
    const fill =
      span > 0
        ? Math.min(1, Math.max(0.5, 0.5 + (0.5 * (Math.log(relief) - Math.log(low))) / span))
        : 1;
    const y = (v: number) => (THUMB_H - 2 - (v / relief) * fill * (THUMB_H - 5)).toFixed(1);
    const line = points.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join('');
    paths = { scale, low, line, area: `${line}L${THUMB_W},${THUMB_H}L0,${THUMB_H}Z` };
    thumbPaths.set(points, paths);
  }
  return (
    <svg
      class="thumb route-thumb"
      viewBox={`0 0 ${THUMB_W} ${THUMB_H}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <path d={paths.area} class="rt-area" />
      <path d={paths.line} class="rt-line" />
    </svg>
  );
}
