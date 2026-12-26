import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { TILE_SIZE, tilesIn } from '../mapTiles';
import { placeOf } from '../overviewMap';
import {
  clampView,
  fitPlaces,
  flagsOf,
  labelsOf,
  zoomView,
  type Flag,
  type MapView,
} from '../raceMap';
import { Attribution, onMap, TileImage } from './TiledMap';
import { useSize } from './useSize';

export interface MapCourse {
  id: string;
  name: string;
  start: readonly [number, number];
  /** The predicted duration, such as "19:05"; none without a threshold power */
  time?: string;
  /** Why it cannot be raced now */
  why?: string;
  onRace: () => void;
}

const DRAG_PX = 6;
const PAN_KEY_PX = 80;

/** A slanted flag with its foot on the place; two crossed flags where courses share a spot */
function CourseFlag({ flag }: { flag: Flag }) {
  const one = (
    <>
      <path class="pole" d="M0 0 L7 -27" />
      <path class="cloth" d="M7 -27 L19 -20.5 L4 -15.5 Z" />
    </>
  );
  return (
    <svg
      class={`race-flag${flag.courses > 1 ? ' two' : ''}`}
      viewBox="-20 -30 40 32"
      width="40"
      height="32"
      aria-hidden="true"
      style={{ left: `${flag.x}px`, top: `${flag.y}px` }}
    >
      {flag.courses > 1 ? (
        <>
          <g transform="translate(5 0) scale(-1 1)">{one}</g>
          <g transform="translate(-5 0)">{one}</g>
        </>
      ) : (
        one
      )}
    </svg>
  );
}

/** The race courses on the map, each named with its predicted duration (FR-29.2) */
export function RaceMap({ courses }: { courses: readonly MapCourse[] }) {
  const [sizeRef, { w, h }] = useSize();
  const el = useRef<HTMLDivElement | null>(null);
  const shown = w > 0 && h > 0;
  const places = useMemo(
    () => courses.map((c) => placeOf(c.id, c.start)),
    [courses.map((c) => c.id).join()],
  );
  // where the rider moved it; until then it holds all courses, whatever its size
  const [moved, setMoved] = useState<MapView>();
  const view = moved ? clampView(moved, h) : fitPlaces(places, w, h);
  const move = (change: (v: MapView) => MapView) =>
    setMoved((m) => change(m ? clampView(m, h) : fitPlaces(places, w, h)));
  const zoom = (factor: number, px = w / 2, py = h / 2) =>
    move((v) => zoomView(v, factor, px, py, w, h));
  const pan = (dx: number, dy: number) =>
    move((v) => clampView({ ...v, cx: v.cx - dx / v.scale, cy: v.cy - dy / v.scale }, h));
  const local = (e: { clientX: number; clientY: number }) => {
    const r = el.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const dragged = useRef(false);
  const span = () => {
    const [a, b] = [...pointers.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const down = (e: PointerEvent) => {
    if (e.button !== 0 || (e.target as Element).closest?.('[data-ui]')) return;
    if (e.isPrimary) pointers.current.clear();
    pointers.current.set(e.pointerId, local(e));
    dragged.current = pointers.current.size > 1;
  };
  const drag = (e: PointerEvent) => {
    const before = pointers.current.get(e.pointerId);
    if (!before) return;
    const at = local(e);
    if (!dragged.current && Math.hypot(at.x - before.x, at.y - before.y) <= DRAG_PX) return;
    dragged.current = true;
    el.current!.setPointerCapture?.(e.pointerId);
    const was = span();
    pointers.current.set(e.pointerId, at);
    if (pointers.current.size === 1) pan(at.x - before.x, at.y - before.y);
    else if (was) {
      const [a, b] = [...pointers.current.values()];
      zoom(span() / was, (a!.x + b!.x) / 2, (a!.y + b!.y) / 2);
    }
  };
  const up = (e: PointerEvent) => pointers.current.delete(e.pointerId);

  // not passive, so that the page does not zoom
  const wheel = useRef<(e: WheelEvent) => void>(() => {});
  wheel.current = (e) => {
    e.preventDefault();
    const at = local(e);
    zoom(2 ** (-Math.max(-120, Math.min(120, e.deltaY)) / 240), at.x, at.y);
  };
  useEffect(() => {
    const map = el.current;
    if (!map) return;
    const on = (e: WheelEvent) => wheel.current(e);
    map.addEventListener('wheel', on, { passive: false });
    return () => map.removeEventListener('wheel', on);
  }, []);

  const key = (e: KeyboardEvent) => {
    const by = {
      ArrowLeft: [PAN_KEY_PX, 0],
      ArrowRight: [-PAN_KEY_PX, 0],
      ArrowUp: [0, PAN_KEY_PX],
      ArrowDown: [0, -PAN_KEY_PX],
    }[e.key] as [number, number] | undefined;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '+' || e.key === '=') zoom(2);
    else if (e.key === '-') zoom(0.5);
    else if (by) pan(...by);
    else return;
    e.preventDefault();
  };

  const byId = new Map(courses.map((c) => [c.id, c]));
  const labels = shown ? labelsOf(places, view, w, h) : [];

  return (
    <div
      ref={(e) => {
        el.current = e;
        sizeRef(e);
      }}
      class="ov-map"
      tabIndex={0}
      role="group"
      aria-label="Race course map. Arrow keys move, plus and minus zoom."
      onPointerDown={down}
      onPointerMove={drag}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={key}
    >
      <div class="tiles-layer" aria-hidden="true">
        {tilesIn({ ...view, w, h }, TILE_SIZE / 2).map((t) => (
          <TileImage key={t.key} tile={t} visible={onMap(t, w, h)} />
        ))}
      </div>
      {flagsOf(labels.flatMap((l) => l.dots)).map((f) => (
        <CourseFlag key={`${f.x},${f.y}`} flag={f} />
      ))}
      {labels.map((l) => (
        <ul
          key={l.ids.join()}
          class="race-label"
          data-ui
          style={{ left: `${l.box.x}px`, top: `${l.box.y}px`, width: `${l.box.w}px` }}
        >
          {l.ids.map((id) => {
            const c = byId.get(id)!;
            return (
              <li key={id}>
                <button
                  disabled={!!c.why}
                  title={c.why ?? c.name}
                  aria-label={`Race ${c.name}${c.time ? `, about ${c.time}` : ''}`}
                  onClick={c.onRace}
                >
                  <span>{c.name}</span>
                  {c.time && <strong>{c.time}</strong>}
                </button>
              </li>
            );
          })}
        </ul>
      ))}
      <div class="ov-zoom" data-ui>
        <button type="button" aria-label="Zoom in" onClick={() => zoom(2)}>
          +
        </button>
        <button type="button" aria-label="Zoom out" onClick={() => zoom(0.5)}>
          −
        </button>
        {moved && (
          <button type="button" aria-label="Show all courses" onClick={() => setMoved(undefined)}>
            ⤢
          </button>
        )}
      </div>
      <div data-ui>
        <Attribution />
      </div>
    </div>
  );
}
