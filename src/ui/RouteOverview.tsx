import type { ComponentChildren } from 'preact';
import { useCallback, useEffect, useMemo, useRef } from 'preact/hooks';
import { project, TILE_SIZE, TILE_SOURCE, tilesIn } from '../mapTiles';
import {
  anyInView,
  clampCamera,
  fitCamera,
  groupPlaces,
  MERGE_PX,
  panBy,
  LOCAL,
  placeOf,
  routeShape,
  saveCamera,
  scaleOf,
  screenOf,
  selectCamera,
  STEPS,
  viewOf,
  zoomAround,
  type Camera,
  type Group,
  type Step,
} from '../overviewMap';
import type { Route } from '../route';
import type { RouteItem } from '../routeView';
import { Attribution, onMap, TileImage } from './TiledMap';
import { useSize } from './useSize';

/** What is open on the map: the card of one route, or the list of a group's routes */
export type Popup = ({ kind: 'card'; id: string } | { kind: 'group'; ids: string[] }) & {
  /** which repeated copy of the world it was opened on */ copy?: number;
};

interface Props {
  /** The routes that pass the search and the filters */
  items: readonly RouteItem[];
  favorites: readonly string[];
  camera: Camera;
  onCamera: (update: (c: Camera) => Camera) => void;
  popup: Popup | undefined;
  onPopup: (p: Popup | undefined) => void;
  /** The route of the open card, drawn as a line once it is loaded */
  line: Route | undefined;
  card: (item: RouteItem) => ComponentChildren;
  /** Shown over the map, such as when the filters leave nothing */
  empty?: ComponentChildren;
}

/** A pointer that moved further than this is a drag, not a click, CSS pixels */
const DRAG_PX = 6;
const PAN_KEY_PX = 80;
/** Wheel events closer together than this are one gesture */
const WHEEL_GESTURE_MS = 200;
const DOUBLE_TAP_MS = 350;
const CARD_GAP = 28;
const EDGE = 8;
/** Room the card leaves for the attribution below it */
const BOTTOM = 30;
const INSET = 112;

/** The world map with a marker at the start of every route (FR-23) */
export function RouteOverview(props: Props) {
  const { items, favorites, popup, onPopup, onCamera, line } = props;
  const [sizeRef, { w, h }] = useSize();
  const el = useRef<HTMLDivElement | null>(null);
  const ref = useCallback(
    (e: HTMLDivElement | null) => {
      el.current = e;
      sizeRef(e);
    },
    [sizeRef],
  );
  const shown = w > 0 && h > 0;
  const camera = clampCamera(props.camera, h);
  const { step } = camera;
  const scale = scaleOf(step);
  const view = viewOf(camera, w, h);

  const places = useMemo(
    () => items.flatMap((i) => (i.start ? [placeOf(i.id, i.start)] : [])),
    [items],
  );
  const groups = useMemo(() => groupPlaces(places, step), [places, step]);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  // the position is stored when the map rests, and when it closes (FR-23.5)
  const latest = useRef(camera);
  latest.current = camera;
  useEffect(() => {
    const id = window.setTimeout(() => saveCamera(latest.current), 300);
    return () => window.clearTimeout(id);
  }, [camera.step, camera.cx, camera.cy, camera.back]);
  useEffect(() => () => saveCamera(latest.current), []);

  // a group list belongs to the step it was opened at
  useEffect(() => {
    if (popup?.kind === 'group' && step !== LOCAL) onPopup(undefined);
  }, [step]);

  /** A change of the camera, on the camera as it is shown */
  const move = (change: (c: Camera) => Camera) => onCamera((c) => change(clampCamera(c, h)));
  const zoom = (by: number, px = w / 2, py = h / 2) =>
    move((c) => zoomAround(c, c.step + by, px, py, w, h));
  const local = (e: { clientX: number; clientY: number }) => {
    const r = el.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  /** The card, the list, and the buttons keep their own gestures */
  const onUi = (t: EventTarget | null) => !!(t as Element | null)?.closest?.('[data-ui]');

  // ---- drag, pinch, tap, and double tap ----
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef({ moved: false, pinched: false, x: 0, y: 0, span: 0 });
  const lastTap = useRef<{ at: number; x: number; y: number } | undefined>(undefined);
  const span = () => {
    const [a, b] = [...pointers.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const down = (e: PointerEvent) => {
    if (e.button !== 0 || onUi(e.target)) return;
    if (e.isPrimary) pointers.current.clear();
    const at = local(e);
    pointers.current.set(e.pointerId, at);
    if (pointers.current.size === 1) {
      gesture.current = { moved: false, pinched: false, ...at, span: 0 };
    } else {
      gesture.current.moved = gesture.current.pinched = true;
      gesture.current.span = span();
    }
  };
  const drag = (e: PointerEvent) => {
    const before = pointers.current.get(e.pointerId);
    if (!before) return;
    const at = local(e);
    const g = gesture.current;
    if (!g.moved) {
      if (Math.hypot(at.x - g.x, at.y - g.y) <= DRAG_PX) return;
      g.moved = true;
    }
    // captured only now, so that a click on a marker still reaches it
    el.current!.setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, at);
    if (!g.pinched) {
      move((c) => panBy(c, at.x - before.x, at.y - before.y, h));
      return;
    }
    // one pinch moves one step: then it waits for all fingers to lift
    const [a, b] = [...pointers.current.values()];
    if (!a || !b || !g.span) return;
    const ratio = span() / g.span;
    if (ratio > 1.25 || ratio < 0.8) {
      zoom(ratio > 1 ? 1 : -1, (a.x + b.x) / 2, (a.y + b.y) / 2);
      g.span = 0;
    }
  };
  const up = (e: PointerEvent) => {
    if (!pointers.current.delete(e.pointerId)) return;
    if (e.type !== 'pointerup' || gesture.current.moved) return;
    if ((e.target as Element).closest?.('.ov-marker')) return;
    const at = local(e);
    const last = lastTap.current;
    if (
      last &&
      e.timeStamp - last.at < DOUBLE_TAP_MS &&
      Math.hypot(at.x - last.x, at.y - last.y) < 30
    ) {
      lastTap.current = undefined;
      zoom(1, at.x, at.y);
    } else {
      lastTap.current = { at: e.timeStamp, ...at };
      onPopup(undefined);
    }
  };

  // ---- wheel, and the pinch of a touchpad: not passive, so that the page does not zoom ----
  const wheel = useRef<(e: WheelEvent) => void>(() => {});
  const lastWheel = useRef({ at: -Infinity, dir: 0 });
  wheel.current = (e) => {
    if ((e.target as Element).closest?.('.ov-pop')) return;
    e.preventDefault();
    const dir = Math.sign(e.deltaY);
    if (!dir) return;
    const last = lastWheel.current;
    const fresh = e.timeStamp - last.at > WHEEL_GESTURE_MS;
    // the trembling at the end of a touchpad gesture does not turn it round
    const turned = dir !== last.dir && Math.abs(e.deltaY) >= 4;
    if (fresh || turned) {
      const at = local(e);
      zoom(-dir, at.x, at.y);
      lastWheel.current = { at: e.timeStamp, dir };
    } else lastWheel.current = { at: e.timeStamp, dir: last.dir };
  };
  useEffect(() => {
    const map = el.current;
    if (!map) return;
    const on = (e: WheelEvent) => wheel.current(e);
    map.addEventListener('wheel', on, { passive: false });
    return () => map.removeEventListener('wheel', on);
  }, []);

  const key = (e: KeyboardEvent) => {
    const pan = {
      ArrowLeft: [PAN_KEY_PX, 0],
      ArrowRight: [-PAN_KEY_PX, 0],
      ArrowUp: [0, PAN_KEY_PX],
      ArrowDown: [0, -PAN_KEY_PX],
    }[e.key] as [number, number] | undefined;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '+' || e.key === '=') zoom(1);
    else if (e.key === '-') zoom(-1);
    else if (pan && !(e.target as Element).closest?.('.ov-pop'))
      move((c) => panBy(c, pan[0], pan[1], h));
    else return;
    e.preventDefault();
  };

  // ---- the open card or list ----
  const open = popup?.kind === 'card' ? byId.get(popup.id) : undefined;
  const listed =
    popup?.kind === 'group' ? popup.ids.flatMap((id) => byId.get(id) ?? []) : undefined;
  const anchor = open?.start
    ? project(open.start[0], open.start[1])
    : listed && groups.find((g) => g.ids.some((id) => listed.some((i) => i.id === id)));
  const [popRef, pop] = useSize();
  const popEl = useRef<HTMLDivElement | null>(null);
  const popBoth = useCallback(
    (e: HTMLDivElement | null) => {
      popEl.current = e;
      popRef(e);
    },
    [popRef],
  );
  const popKey = open ? open.id : listed?.length ? listed.map((i) => i.id).join(' ') : undefined;
  // focus goes into what opens, and back to its marker when it closes
  const opener = useRef<string | undefined>(undefined);
  const returning = useRef(false);
  useEffect(() => {
    if (popKey) {
      opener.current = popKey.split(' ')[0];
      popEl.current?.focus({ preventScroll: true });
      return;
    }
    const id = opener.current;
    opener.current = undefined;
    if (!id) return;
    // after the map has gone back to where it was, the marker is there again
    window.setTimeout(() => {
      if (document.activeElement !== document.body) return;
      const marker = el.current?.querySelector<HTMLElement>(
        `.ov-marker[tabindex="0"][data-ids~="${id}"]`,
      );
      returning.current = true;
      (marker ?? el.current)?.focus({ preventScroll: true });
      returning.current = false;
    });
  }, [popKey, shown]);

  // ---- the route line, in pixels from its start, so that panning only moves it ----
  const shape = useMemo(() => line && routeShape(line.lat, line.lon), [line]);
  const path = useMemo(() => {
    if (!shape) return undefined;
    const origin = shape.points[0]!;
    const px = (x: number) => (x - origin.x) * scale;
    return {
      origin,
      points: shape.points
        .map((p) => `${px(p.x).toFixed(1)},${((p.y - origin.y) * scale).toFixed(1)}`)
        .join(' '),
      west: px(shape.min.x),
      eastmost: px(shape.max.x),
      east: shape.east,
    };
  }, [shape, scale]);

  // a selected route is shown close up, and the map goes back when it is let go (FR-23.16)
  const selected = open?.id;
  useEffect(() => {
    if (!shown) return;
    if (selected && open?.start) {
      const to = selectCamera(shape ?? routeShape([open.start[0]], [open.start[1]]), w, h);
      onCamera((c) => ({ ...to, back: c.back ?? c }));
    } else if (!popup) onCamera((c) => c.back ?? c);
  }, [shown, selected, shape, !popup]);

  const place = () => {
    if (!anchor) return {};
    const at = screenOf(anchor, camera, w, h);
    // a repeated copy only shows while the world is narrower than the map
    const x = at.x + (scale < w ? (popup?.copy ?? 0) * scale : 0);
    const cw = pop.w + 2;
    const ch = pop.h + 2;
    // beside the whole route line when there is room, else beside the marker
    const beside = (from: number, to: number) => {
      const right = to + CARD_GAP;
      const left = from - CARD_GAP - cw;
      const fitsRight = right + cw <= w - EDGE;
      // away from the line when both sides have room, else to the side that has
      const goLeft = left >= EDGE && (!fitsRight || !!path?.east);
      return goLeft ? left : fitsRight ? right : undefined;
    };
    const line = open && path ? beside(x + path.west, x + path.eastmost) : undefined;
    const side = line ?? beside(x, x) ?? x - CARD_GAP - cw;
    return {
      left: `${Math.max(EDGE, Math.min(side, w - cw - EDGE))}px`,
      top: `${Math.max(EDGE, Math.min(at.y - ch / 2, h - ch - BOTTOM))}px`,
    };
  };

  /** The repeated copies of a screen position that are on the map; 0 is always there, for Tab */
  const copies = (x: number) => {
    const out = [0];
    for (let k = Math.ceil((-MERGE_PX - x) / scale); x + k * scale <= w + MERGE_PX; k++) {
      if (k !== 0) out.push(k);
    }
    return out;
  };

  const click = (g: Group, copy: number) => (e: MouseEvent) => {
    // a drag that ends on a marker does not open it; a click from the keyboard always counts
    if (e.detail && gesture.current.moved) return;
    if (g.ids.length === 1) onPopup({ kind: 'card', id: g.ids[0]!, copy });
    else if (step === LOCAL) onPopup({ kind: 'group', ids: g.ids, copy });
    else {
      onPopup(undefined);
      move(() => clampCamera({ step: (step + 1) as Step, cx: g.x, cy: g.y }, h));
      el.current?.focus({ preventScroll: true });
    }
  };

  const markers = groups.flatMap((g) => {
    const at = screenOf(g, camera, w, h);
    const single = g.ids.length === 1 ? byId.get(g.ids[0]!) : undefined;
    const fav = !!single && favorites.includes(single.id);
    const label = single ? `${single.name}${fav ? ', favorite' : ''}` : `${g.ids.length} routes`;
    return copies(at.x).map((k) => {
      const x = at.x + k * scale;
      return (
        <button
          type="button"
          key={`${g.key}:${k}`}
          class={`ov-marker${single ? '' : ' group'}${open && g.ids.includes(open.id) ? ' on' : ''}`}
          style={{ left: `${x}px`, top: `${at.y}px` }}
          data-ids={g.ids.join(' ')}
          aria-label={label}
          title={label}
          aria-hidden={k !== 0 || undefined}
          tabIndex={k === 0 ? 0 : -1}
          onClick={click(g, k)}
          onFocus={(e) => {
            if (returning.current || !e.currentTarget.matches(':focus-visible')) return;
            const m = MERGE_PX / 2;
            if (x >= m && x <= w - m && at.y >= m && at.y <= h - m) return;
            move((c) => clampCamera({ ...c, cx: g.x, cy: g.y }, h));
          }}
        >
          <span aria-hidden="true">{single ? (fav ? '★' : '') : g.ids.length}</span>
        </button>
      );
    });
  });

  /** The part of the world on the map, for the inset; drawn twice where it crosses the date line */
  const part = {
    width: Math.min(1, w / scale),
    height: Math.min(1, h / scale),
    left: w >= scale ? 0 : (((camera.cx - w / 2 / scale) % 1) + 1) % 1,
    top: Math.max(0, camera.cy - h / 2 / scale),
  };

  return (
    <div
      ref={ref}
      class="ov-map"
      tabIndex={0}
      role="group"
      aria-label={`Route map, ${STEPS[step].name.toLowerCase()} view. Arrow keys move, plus and minus zoom.`}
      onPointerDown={down}
      onPointerMove={drag}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={key}
    >
      <div class="tiles-layer" aria-hidden="true">
        {tilesIn(view, TILE_SIZE / 2).map((t) => (
          <TileImage key={t.key} tile={t} visible={onMap(t, w, h)} />
        ))}
      </div>
      {shown && path && (
        <svg class="line-layer" width={w} height={h} aria-hidden="true">
          {copies(screenOf(path.origin, camera, w, h).x).map((k) => {
            const at = screenOf(path.origin, camera, w, h);
            return (
              <g
                key={k}
                transform={`translate(${(at.x + k * scale).toFixed(1)} ${at.y.toFixed(1)})`}
              >
                <polyline class="ml-outline" points={path.points} />
                <polyline class="ml-ahead" points={path.points} />
              </g>
            );
          })}
        </svg>
      )}
      {shown && markers}
      {shown && places.length > 0 && !popKey && !anyInView(places, camera, w, h) && (
        <div class="ov-note" data-ui role="status">
          No routes in view.
          <button type="button" onClick={() => move(() => fitCamera(places, w, h))}>
            Show them
          </button>
        </div>
      )}
      {props.empty && (
        <div class="ov-note" data-ui role="status">
          {props.empty}
        </div>
      )}
      <div class="ov-zoom" data-ui>
        <button
          type="button"
          aria-label="Zoom in"
          disabled={step === LOCAL}
          onClick={() => zoom(1)}
        >
          +
        </button>
        <button type="button" aria-label="Zoom out" disabled={step === 0} onClick={() => zoom(-1)}>
          −
        </button>
      </div>
      <div
        class="ov-inset"
        aria-hidden="true"
        style={{ width: `${INSET}px`, height: `${INSET}px` }}
      >
        <img src={TILE_SOURCE.url(0, 0, 0)} alt="" draggable={false} />
        {[0, -1].map((k) => (
          <span
            key={k}
            style={{
              left: `${(part.left + k) * 100}%`,
              top: `${part.top * 100}%`,
              width: `${part.width * 100}%`,
              height: `${part.height * 100}%`,
            }}
          />
        ))}
      </div>
      <div data-ui>
        <Attribution />
      </div>
      {open && (
        <div
          class="ov-pop ov-card"
          data-ui
          ref={popBoth}
          tabIndex={-1}
          role="group"
          aria-label={open.name}
          style={place()}
        >
          {props.card(open)}
        </div>
      )}
      {listed && listed.length > 0 && (
        <div
          class="ov-pop ov-list"
          data-ui
          ref={popBoth}
          tabIndex={-1}
          role="group"
          aria-label={`${listed.length} routes here`}
          style={place()}
        >
          {listed.map((i) => (
            <button
              type="button"
              key={i.id}
              onClick={() => onPopup({ kind: 'card', id: i.id, copy: popup?.copy })}
            >
              {favorites.includes(i.id) && '★ '}
              {i.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
