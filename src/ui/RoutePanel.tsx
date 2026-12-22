import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Controller } from '../controller';
import { downloadText } from '../download';
import { ago } from '../libraryView';
import { describeValue } from '../powerProfile';
import { serializeRoute, type Route } from '../route';
import {
  EFFORTS,
  effortOf,
  formatDuration,
  formatTime,
  makeEstimator,
  routeFacts,
  spaced,
  thumbLow,
  thumbScale,
  timeParams,
  type EffortId,
} from '../routeFacts';
import {
  loadEffort,
  saveEffort,
  type BuiltInRoute,
  type RouteLibrary,
  type UserRoute,
} from '../routeLibrary';
import {
  CLIMB_BUCKETS,
  LENGTH_BUCKETS,
  NO_ROUTE_FILTERS,
  RANGES,
  ROUTE_SORTS,
  TIME_BUCKETS,
  climbRange,
  filterRoutes,
  lengthRange,
  recentRoutes,
  routeFiltersActive,
  sortRoutes,
  timeRange,
  type RouteFilters,
  type RouteItem,
  type RouteSort,
} from '../routeView';
import { ConfirmDialog } from './ConfirmDialog';
import { PowerProfileDialog } from './PowerProfileDialog';
import { RouteMap, RouteProfile, RouteThumb } from './RouteViews';
import { backdrop } from './backdrop';

interface Props {
  controller: Controller;
  library: RouteLibrary;
  /** Back to the start dialog */
  onClose: () => void;
  /** A route is chosen: the ride starts */
  onSelected: () => void;
}

/** The filters and the sort order stay while the picker is closed and reopened, and start fresh after a reload (FR-15.7) */
let sessionFilters: RouteFilters = NO_ROUTE_FILTERS;
let sessionSort: RouteSort = 'name';

const km1 = (m: number) => (m / 1000).toFixed(1);
const pct1 = (v: number) => `${v.toFixed(1)} %`;

/** "21.3 km · +1 600 m · 7.6 %" */
const facts = (r: Pick<RouteItem, 'length' | 'ascent' | 'gradient'>) =>
  `${km1(r.length)} km · +${spaced(r.ascent)} m · ${pct1(r.gradient)}`;

/** Pick a route: search, filter, sort, favorites, recents, and a ride time estimate (FR-15) */
export function RoutePanel({ controller: c, library, onClose, onSelected }: Props) {
  const [mine, setMine] = useState(() => library.list());
  const [builtIns, setBuiltIns] = useState<BuiltInRoute[]>([]);
  const [loaded, setLoaded] = useState<Record<string, Route>>({});
  const [filters, setFiltersState] = useState<RouteFilters>(sessionFilters);
  const setFilters = (f: RouteFilters) => {
    sessionFilters = f;
    setFiltersState(f);
  };
  const [sort, setSortState] = useState<RouteSort>(sessionSort);
  const setSort = (s: RouteSort) => {
    sessionSort = s;
    setSortState(s);
  };
  const [favorites, setFavorites] = useState(() => library.favorites());
  const [effort, setEffortState] = useState<EffortId>(() => loadEffort());
  const [effortMenu, setEffortMenu] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [openRow, setOpenRow] = useState<string>();
  const [text, setText] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<{ id: string; name: string }>();
  const now = Date.now();

  useEffect(() => {
    void library.builtIns().then(setBuiltIns);
  }, [library]);

  const settings = c.settings;
  const ftp = c.profile.profile.ftp;
  const params = timeParams(settings, ftp?.value, effort, c.difficulty);
  const estimate = useMemo(
    () => (params ? makeEstimator(params) : undefined),
    [params?.massKg, params?.cda, params?.crr, params?.power, params?.difficulty],
  );

  const items = useMemo<RouteItem[]>(() => {
    const toItem = (r: Omit<RouteItem, 'seconds'>): RouteItem => {
      const e = r.bands.length ? estimate?.(r.bands) : undefined;
      return e ? { ...r, seconds: e.seconds } : r;
    };
    return [
      ...builtIns.map((b) => toItem({ ...b, builtIn: true })),
      ...mine.map((u: UserRoute) =>
        toItem({ ...u.facts, id: u.id, name: u.route.name, builtIn: false }),
      ),
    ];
  }, [builtIns, mine, estimate]);

  /** One height for every thumbnail, so routes compare at a glance */
  const scale = useMemo(() => thumbScale(items.map((i) => i.thumb)), [items]);
  const low = useMemo(() => thumbLow(items.map((i) => i.thumb)), [items]);
  const active = routeFiltersActive(filters);
  const effectiveSort: RouteSort = sort === 'time' && !estimate ? 'name' : sort;
  const shown = useMemo(
    () => sortRoutes(filterRoutes(items, filters, favorites), effectiveSort, favorites),
    [items, filters, favorites, effectiveSort],
  );
  const counts = (skip: 'length' | 'climb' | 'time') => {
    const rest = filterRoutes(items, filters, favorites, skip);
    const of = { length: lengthRange, climb: climbRange, time: timeRange }[skip];
    return (range: string) => rest.filter((r) => of(r) === range).length;
  };
  const lengthCount = counts('length');
  const climbCount = counts('climb');
  const timeCount = counts('time');
  const lastRidden = library.lastRidden();
  const recent = useMemo(
    () => (active ? [] : recentRoutes(items, lastRidden, favorites)),
    [items, favorites, active, library],
  );

  const setEffort = (e: EffortId) => {
    setEffortState(e);
    saveEffort(e);
    setEffortMenu(false);
  };
  const toggleFavorite = (id: string) => {
    library.toggleFavorite(id);
    setFavorites(library.favorites());
  };

  /** The full route of an item, loading a built-in on first use */
  const routeOf = async (item: RouteItem): Promise<Route | undefined> => {
    const own = mine.find((u) => u.id === item.id);
    if (own) return own.route;
    const have = loaded[item.id];
    if (have) return have;
    const b = builtIns.find((x) => x.id === item.id);
    if (!b) return undefined;
    setBusy(true);
    const r = await library.loadBuiltIn(b);
    setBusy(false);
    if (!r.ok) {
      setMessage({ ok: false, text: r.error });
      return undefined;
    }
    setLoaded((l) => ({ ...l, [item.id]: r.value }));
    return r.value;
  };

  const toggleRow = async (key: string, item: RouteItem) => {
    if (openRow === key) return setOpenRow(undefined);
    setMessage(undefined);
    setOpenRow(key);
    await routeOf(item); // for the preview; a failure shows the message
  };
  const select = async (item: RouteItem) => {
    const r = await routeOf(item);
    if (!r) return;
    c.selectRoute(r, item.id);
    onSelected();
  };
  const exportRoute = async (item: RouteItem) => {
    const r = await routeOf(item);
    if (r) downloadText(`${r.name}.json`, serializeRoute(r), 'application/json');
  };

  const add = (source: string, fileName?: string) => {
    const r = library.add(source, fileName);
    if (!r.ok) {
      setMessage({ ok: false, text: r.error });
      return;
    }
    const { route, limited, id } = r.value;
    const f = routeFacts(route);
    const e = estimate?.(f.bands);
    setMessage({
      ok: true,
      text:
        `Imported ${route.name}: ${km1(f.length)} km, +${spaced(f.ascent)} m` +
        (e ? `, ${formatTime(e.seconds)} at ${params?.power} W.` : '.') +
        (limited ? ` ${limited} steps had an impossible gradient and were limited.` : ''),
    });
    setText('');
    setMine(library.list());
    setFilters(NO_ROUTE_FILTERS);
    setOpenRow(`all:${id}`);
    // the new row may be far down the list
    setTimeout(
      () => document.getElementById(`ro-all-${id}`)?.scrollIntoView?.({ block: 'nearest' }),
      0,
    );
  };
  const onFile = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) add(await file.text(), file.name.replace(/\.[^.]+$/, ''));
  };

  if (profileOpen) {
    return <PowerProfileDialog c={c} onClose={() => setProfileOpen(false)} />;
  }

  const row = (item: RouteItem, section: string) => {
    const key = `${section}:${item.id}`;
    const open = openRow === key;
    const fav = favorites.includes(item.id);
    const ridden = lastRidden[item.id];
    const route = mine.find((u) => u.id === item.id)?.route ?? loaded[item.id];
    return (
      <li class={`wo-row${open ? ' open' : ''}`} key={key} id={`ro-${section}-${item.id}`}>
        <div class="wo-head">
          <button
            class="wo-toggle"
            aria-expanded={open}
            aria-controls={`ro-body-${section}-${item.id}`}
            onClick={() => void toggleRow(key, item)}
          >
            <RouteThumb points={item.thumb} scale={scale} low={low} />
            <span class="wo-main">
              <strong>{item.name}</strong>
              {!item.builtIn && <span class="hint"> (yours)</span>}
              <span class="wo-meta">
                {facts(item)}
                {item.seconds !== undefined && ` · ${formatTime(item.seconds)}`}
                {ridden !== undefined && <span class="hint"> · ridden {ago(ridden, now)}</span>}
              </span>
            </span>
          </button>
          <button
            class={`star${fav ? ' on' : ''}`}
            aria-pressed={fav}
            aria-label={
              fav ? `Remove ${item.name} from favorites` : `Add ${item.name} to favorites`
            }
            onClick={() => toggleFavorite(item.id)}
          >
            <span aria-hidden="true">{fav ? '★' : '☆'}</span>
          </button>
        </div>
        {open && (
          <div class="wo-body" id={`ro-body-${section}-${item.id}`}>
            {route ? (
              <div class="route-preview">
                <RouteProfile route={route} class="preview" />
                <RouteMap route={route} class="preview-map" tiles={settings.mapBackground} />
              </div>
            ) : (
              <p class="hint" role="status">
                {busy ? 'Loading the route…' : ''}
              </p>
            )}
            <EstimateNote
              item={item}
              params={params && estimate ? params : undefined}
              avgSpeed={item.bands.length ? estimate?.(item.bands).avgSpeed : undefined}
              riderMass={settings.riderMass}
            />
            <div class="row">
              <button class="act" disabled={busy} onClick={() => void exportRoute(item)}>
                Export
              </button>
              {!item.builtIn && (
                <button class="act" onClick={() => setDeleting({ id: item.id, name: item.name })}>
                  Delete
                </button>
              )}
              <button class="act primary" disabled={busy} onClick={() => void select(item)}>
                Start ride
              </button>
            </div>
          </div>
        )}
      </li>
    );
  };

  const setRange = (key: 'length' | 'climb' | 'time', v: string) =>
    setFilters({ ...filters, [key]: (v || undefined) as RouteFilters['length'] });
  const dropdown = (
    key: 'length' | 'climb' | 'time',
    label: string,
    buckets: typeof LENGTH_BUCKETS,
    count: (range: string) => number,
    disabled = false,
  ) => (
    <select
      class={`chip${filters[key] ? ' on' : ''}`}
      aria-label={label}
      value={filters[key] ?? ''}
      disabled={disabled}
      title={disabled ? 'Set up your FTP to see times' : undefined}
      onChange={(e) => setRange(key, e.currentTarget.value)}
    >
      <option value="">{label}</option>
      {RANGES.map((r) => (
        <option key={r} value={r}>
          {buckets.labels[r]} ({count(r)})
        </option>
      ))}
    </select>
  );

  return (
    <>
      <div
        class="overlay"
        role="dialog"
        aria-label="Routes"
        {...backdrop(onClose, () => !text.trim())}
      >
        <div class="panel wide picker">
          <h2>Route</h2>
          <p class="hint ftp-line">
            {ftp && params ? (
              <>
                Times at {effortOf(effort).label}, {Math.round(effortOf(effort).share * 100)} % of
                your FTP ({params.power} W
                {ftp.source === 'estimated' ? `, ${describeValue(ftp)}` : ''}) ·{' '}
                <button
                  class="link"
                  aria-expanded={effortMenu}
                  onClick={() => setEffortMenu(!effortMenu)}
                >
                  Change
                </button>
              </>
            ) : (
              <>
                No FTP set: times are not shown.{' '}
                <button class="link" onClick={() => setProfileOpen(true)}>
                  Set up your FTP
                </button>
                {'.'}
              </>
            )}
          </p>
          {ftp && effortMenu && (
            <div class="chips" role="group" aria-label="Effort">
              {EFFORTS.map((e) => (
                <button
                  key={e.id}
                  class="chip"
                  aria-pressed={effort === e.id}
                  title={e.note}
                  onClick={() => setEffort(e.id)}
                >
                  {e.label} {Math.round(e.share * 100)} %
                </button>
              ))}
              <button class="chip" onClick={() => setProfileOpen(true)}>
                Change FTP
              </button>
            </div>
          )}
          <input
            type="search"
            class="search"
            placeholder="Search routes"
            aria-label="Search routes"
            value={filters.search}
            onInput={(e) => setFilters({ ...filters, search: e.currentTarget.value })}
          />
          <div class="chips" role="group" aria-label="Filters">
            <button
              class="chip"
              aria-pressed={!active}
              onClick={() => setFilters(NO_ROUTE_FILTERS)}
            >
              All
            </button>
            <button
              class="chip"
              aria-pressed={filters.favorites}
              onClick={() => setFilters({ ...filters, favorites: !filters.favorites })}
            >
              ★ Star
            </button>
            {dropdown('length', 'Length', LENGTH_BUCKETS, lengthCount)}
            {dropdown('climb', 'Climb', CLIMB_BUCKETS, climbCount)}
            {dropdown('time', 'Time', TIME_BUCKETS, timeCount, !estimate)}
          </div>
          <div class="row between">
            <span class="hint" role="status">
              {shown.length} of {items.length} routes
            </span>
            <label class="sort">
              <span class="hint">Sort</span>
              <select
                aria-label="Sort"
                value={effectiveSort}
                onChange={(e) => setSort(e.currentTarget.value as RouteSort)}
              >
                {ROUTE_SORTS.map((s) => (
                  <option key={s.id} value={s.id} disabled={s.id === 'time' && !estimate}>
                    {s.label}
                    {s.id === 'time' && !estimate ? ' (needs an FTP)' : ''}
                  </option>
                ))}
              </select>
            </label>
            {active && <button onClick={() => setFilters(NO_ROUTE_FILTERS)}>Clear filters</button>}
          </div>

          {recent.length > 0 && (
            <section aria-label="Recent">
              <h3>Recent</h3>
              <ul class="wo-list">{recent.map((r) => row(r, 'recent'))}</ul>
            </section>
          )}
          {items.length === 0 ? (
            <p class="hint">No routes yet. Add a GPX file below.</p>
          ) : shown.length === 0 ? (
            <p class="empty">
              No routes match.{' '}
              <button onClick={() => setFilters(NO_ROUTE_FILTERS)}>Clear filters</button>
            </p>
          ) : (
            <ul class="wo-list">{shown.map((r) => row(r, 'all'))}</ul>
          )}

          <details open={items.length === 0}>
            <summary>Add a route</summary>
            <p class="hint">
              Choose a GPX file (a track or route with elevation) or a route file exported from this
              app, or paste its text.
            </p>
            <textarea
              rows={5}
              value={text}
              onInput={(e) => setText(e.currentTarget.value)}
              aria-label="GPX or route file text"
              spellcheck={false}
            />
            <div class="row">
              <input
                type="file"
                accept=".gpx,.json,application/gpx+xml,application/json"
                onChange={onFile}
              />
              <button disabled={!text.trim()} onClick={() => add(text)}>
                Add
              </button>
            </div>
          </details>
          {message && (
            <p class={message.ok ? 'hint' : 'error'} role={message.ok ? 'status' : 'alert'}>
              {message.text}
            </p>
          )}
          <div class="row">
            <button onClick={onClose}>Back</button>
          </div>
        </div>
      </div>
      {deleting && (
        <ConfirmDialog
          title={`Delete "${deleting.name}"?`}
          message="This route is removed from this device. Export it first to keep a copy."
          confirmLabel="Delete"
          danger
          onConfirm={() => {
            library.remove(deleting.id);
            setMine(library.list());
            setFavorites(library.favorites());
            if (openRow?.endsWith(`:${deleting.id}`)) setOpenRow(undefined);
            setDeleting(undefined);
          }}
          onCancel={() => setDeleting(undefined)}
        />
      )}
    </>
  );
}

/** The estimate with the numbers it rests on, so the rider can judge it (FR-15.6) */
function EstimateNote(props: {
  item: RouteItem;
  params?: ReturnType<typeof timeParams>;
  avgSpeed?: number;
  riderMass: number;
}) {
  const { item, params } = props;
  if (!params || item.seconds === undefined) {
    return <p class="hint">Set up your FTP to see how long this route takes.</p>;
  }
  return (
    <p class="hint">
      {formatDuration(item.seconds)} at {params.power} W, {params.massKg} kg rider and bike,{' '}
      {(params.power / props.riderMass).toFixed(1)} W/kg for a {props.riderMass} kg rider, at{' '}
      {params.difficulty} % difficulty
      {props.avgSpeed ? `. Average speed ${(props.avgSpeed * 3.6).toFixed(1)} km/h.` : '.'}
    </p>
  );
}
