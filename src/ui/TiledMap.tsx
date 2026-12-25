import { useEffect, useMemo, useState } from 'preact/hooks';
import { fitView, followView, project, TILE_SOURCE, tilesIn, type Tile } from '../mapTiles';
import { coordsAt, type Route } from '../route';
import { GhostShape } from './Ghost';
import { useGlide } from './useGlide';
import { useSize } from './useSize';

/** How far beyond the follow view tiles are loaded, so that it shows no gaps when it moves */
const FOLLOW_MARGIN = 64;
/** Line points of a whole route; the follow view draws them all, so that hairpins stay on the road */
const MAX_POINTS = 1000;

export function TileImage({ tile, visible }: { tile: Tile; visible: boolean }) {
  const [failed, setFailed] = useState(false);
  // A failed tile is tried again when it comes into view, or when the device is online again
  useEffect(() => {
    if (visible) setFailed(false);
  }, [visible]);
  useEffect(() => {
    if (!failed) return;
    const retry = () => setFailed(false);
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [failed]);
  if (failed) return null;
  return (
    <img
      src={tile.url}
      alt=""
      draggable={false}
      decoding="async"
      style={{
        left: `${tile.left}px`,
        top: `${tile.top}px`,
        width: `${tile.width}px`,
        height: `${tile.height}px`,
      }}
      onError={() => setFailed(true)}
    />
  );
}

/** The credit of the map source (FR-20.7) */
export function Attribution() {
  return (
    <div class="attribution">
      {TILE_SOURCE.attribution.map((a, i) => (
        <span key={a.href}>
          <a href={a.href} target="_blank" rel="noopener">
            {a.text}
          </a>
          {i < TILE_SOURCE.attribution.length - 1 && ' |'}{' '}
        </span>
      ))}
    </div>
  );
}

export const onMap = (t: Tile, w: number, h: number) =>
  t.left < w && t.top < h && t.left + t.width > 0 && t.top + t.height > 0;

/** The route on map tiles, north up (FR-20). `at` is the distance in m. */
export function TiledMap({
  route,
  at,
  ghost,
  best,
  follow = false,
  class: cls,
  aspect,
}: {
  route: Route;
  at?: number;
  /** Where the ghost is, m; it glides like the rider */
  ghost?: number;
  best?: number;
  follow?: boolean;
  class?: string;
  aspect: number;
}) {
  const [ref, { w, h }] = useSize();
  // the follow view glides between the positions, so that the map does not jump once a second
  const glided = useGlide(Math.min(Math.max(at ?? 0, 0), route.length), follow);
  const d = at === undefined ? undefined : glided;
  const here = coordsAt(route, d ?? 0);
  const haunting = useGlide(Math.min(Math.max(ghost ?? 0, 0), route.length), follow);
  const chasing = useGlide(Math.min(Math.max(best ?? 0, 0), route.length), follow);
  const pad = Math.max(8, Math.min(w, h) * 0.05);
  // the attribution stays clear of the route; on a narrow map it takes two lines
  const inset = { top: pad, left: pad, right: pad, bottom: pad + (w < 360 ? 24 : 12) };
  const view = follow ? followView(route, glided, w, h) : fitView(route, w, h, inset);
  const shown = w > 0 && h > 0;

  // Line points in pixels from the start of the route: unchanged while the map only moves
  const origin = project(route.lat[0] as number, route.lon[0] as number);
  const px = (lat: number, lon: number) => {
    const p = project(lat, lon);
    return `${((p.x - origin.x) * view.scale).toFixed(1)},${((p.y - origin.y) * view.scale).toFixed(1)}`;
  };
  const every = follow ? 1 : Math.max(1, Math.ceil(route.lat.length / MAX_POINTS));
  const points = useMemo(
    () => (shown ? route.lat.map((la, i) => px(la, route.lon[i] as number)) : []),
    [route, view.scale, shown],
  );
  const whole = useMemo(
    () => points.filter((_, i) => i % every === 0 || i === points.length - 1).join(' '),
    [points, every],
  );
  const dot = d === undefined ? undefined : px(here.lat, here.lon);
  // The ridden line up to the last point passed changes only there; the rest of it, to the dot, is
  // drawn apart, so that a long line is not redrawn with every step of the glide
  const passed = d === undefined ? 0 : Math.floor(d / route.step) + 1;
  const ridden = useMemo(
    () => points.slice(0, passed).filter((_, i) => i % every === 0),
    [points, passed, every],
  );
  const done = useMemo(() => ridden.join(' '), [ridden]);
  const tip = dot === undefined ? undefined : `${ridden.at(-1) ?? dot} ${dot}`;
  const dx = w / 2 + (origin.x - view.cx) * view.scale;
  const dy = h / 2 + (origin.y - view.cy) * view.scale;
  const [dotX, dotY] = dot?.split(',') ?? [];
  const there = ghost === undefined ? undefined : coordsAt(route, haunting);
  const other = best === undefined ? undefined : coordsAt(route, chasing);

  return (
    <div ref={ref} class={`route-map tiled ${cls ?? ''}`} style={{ '--aspect': String(aspect) }}>
      <div class="tiles-layer" aria-hidden="true">
        {tilesIn(view, follow ? FOLLOW_MARGIN : 0).map((t) => (
          <TileImage key={t.key} tile={t} visible={onMap(t, w, h)} />
        ))}
      </div>
      {shown && (
        <svg class="line-layer" width={w} height={h} role="img" aria-label="Map">
          <g transform={`translate(${dx.toFixed(1)} ${dy.toFixed(1)})`}>
            <polyline class="ml-outline" points={whole} />
            <polyline class="ml-ahead" points={whole} />
            {tip && (
              <>
                <polyline class="ml-outline ml-done-outline" points={done} />
                <polyline class="ml-outline ml-done-outline" points={tip} />
                <polyline class="ml-ridden" points={done} />
                <polyline class="ml-ridden" points={tip} />
              </>
            )}
            {other && (
              <g transform={`translate(${px(other.lat, other.lon)})`}>
                <GhostShape best />
              </g>
            )}
            {there && (
              <g transform={`translate(${px(there.lat, there.lon)})`}>
                <GhostShape />
              </g>
            )}
            {dot && <circle class="ml-dot" cx={dotX} cy={dotY} r="6" />}
          </g>
        </svg>
      )}
      <Attribution />
    </div>
  );
}
