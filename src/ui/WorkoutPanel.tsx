import { useMemo, useState } from 'preact/hooks';
import type { Controller } from '../controller';
import {
  DURATION_BUCKETS,
  NO_FILTERS,
  ago,
  favoritesFirst,
  filterEntries,
  filtersActive,
  recents,
  sortEntries,
  typeLabel,
  type Filters,
  type TypeFilter,
} from '../libraryView';
import { bandOf, describeValue, recentEffort, replacedBy, sourceNote } from '../powerProfile';
import {
  CATEGORIES,
  checkValues,
  defaultValues,
  parseWorkout,
  planWorkout,
  resolveWorkout,
  totalSeconds,
  type ParamValues,
} from '../workout';
import type { LibraryEntry, WorkoutLibrary } from '../workoutLibrary';
import { ConfirmDialog } from './ConfirmDialog';
import { clock } from './format';
import { PowerProfileDialog, SeriesProgress } from './PowerProfileDialog';
import { WorkoutGraph } from './WorkoutGraph';
import { backdrop } from './backdrop';

interface Props {
  controller: Controller;
  library: WorkoutLibrary;
  /** Back to the start dialog */
  onClose: () => void;
  /** A workout is chosen: the ride starts */
  onSelected: () => void;
  /** Open straight at this workout's parameters (the CP series' "ride the next test") */
  openId?: string;
}

/** The filters stay while the picker is closed and reopened, and start empty after a reload (FR-13.15) */
let sessionFilters: Filters = NO_FILTERS;

const CONTROL_BADGE = { erg: 'ERG', sim: 'Free', mixed: 'Mixed' } as const;
const mins = (s: number | undefined) => (s === undefined ? '' : `${Math.round(s / 60)} min`);

/** Pick a workout, filter and search the library, import your own and confirm parameters (FR-10.2, FR-13.15) */
export function WorkoutPanel({ controller: c, library, onClose, onSelected, openId }: Props) {
  const [entries, setEntries] = useState(() => library.list());
  const [filters, setFiltersState] = useState<Filters>(sessionFilters);
  const setFilters = (f: Filters) => {
    sessionFilters = f;
    setFiltersState(f);
  };
  const [favorites, setFavorites] = useState(() => library.favorites());
  const [openRow, setOpenRow] = useState<string>();
  const [chosen, setChosen] = useState<LibraryEntry | undefined>(() =>
    openId ? library.list().find((e) => e.id === openId) : undefined,
  );
  const [deleting, setDeleting] = useState<LibraryEntry>();
  const [text, setText] = useState('');
  const [importError, setImportError] = useState<string>();
  const [importNote, setImportNote] = useState<string>();
  const [profileOpen, setProfileOpen] = useState<object>();
  /** Bumped when the profile dialog closes, so the parameters are pre-filled again */
  const [profileRev, setProfileRev] = useState(0);
  const now = Date.now();
  const profile = c.profile.profile;

  const refresh = () => setEntries(library.list());

  const choose = (e: LibraryEntry) => {
    if (e.def.parameters.length) setChosen(e);
    else use(e, {});
  };
  const use = (e: LibraryEntry, values: ParamValues) => {
    const r = resolveWorkout(e.def, values);
    if (!r.ok) return;
    if (e.def.parameters.length) library.saveValues(e.id, values);
    c.selectWorkout(r.value, values, e.id);
    onSelected();
  };
  const add = (source: string) => {
    const r = library.add(source);
    if (!r.ok) {
      setImportError(r.error);
      setImportNote(undefined);
      return;
    }
    setImportError(undefined);
    setImportNote(`Added “${r.value.def.name}” as ${typeLabel(r.value)}.`);
    setText('');
    setOpenRow(`all:${r.value.id}`);
    refresh();
  };
  const onFile = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) add(await file.text());
  };
  const toggleFavorite = (id: string) => {
    library.toggleFavorite(id);
    setFavorites(library.favorites());
  };

  const typeFound = useMemo(() => {
    if (!text.trim()) return undefined;
    const r = parseWorkout(text);
    return r.ok ? (CATEGORIES.find((x) => x.id === r.value.category)?.label ?? 'Other') : undefined;
  }, [text]);

  // What the chips and the list show
  const active = filtersActive(filters);
  const shown = useMemo(
    () => favoritesFirst(sortEntries(filterEntries(entries, filters, favorites)), favorites),
    [entries, filters, favorites],
  );
  const forCounts = useMemo(
    () => filterEntries(entries, filters, favorites, true),
    [entries, filters, favorites],
  );
  const counts = (id: string) =>
    id === 'all'
      ? forCounts.length
      : id === 'favorites'
        ? forCounts.filter((e) => favorites.includes(e.id)).length
        : forCounts.filter((e) => e.category === id).length;
  const recent = useMemo(
    () => (active ? [] : recents(entries, library.lastRidden(), favorites)),
    [entries, favorites, active, library],
  );
  const lastRidden = library.lastRidden();
  const hasOther = entries.some((e) => e.category === 'other');

  if (profileOpen) {
    return (
      <PowerProfileDialog
        c={c}
        onClose={() => {
          setProfileOpen(undefined);
          setProfileRev((n) => n + 1);
        }}
        onRideNext={() => {
          const cpTest = entries.find((e) =>
            e.def.parameters.some((p) => p.source === 'cpNextEffort'),
          );
          setProfileOpen(undefined);
          setProfileRev((n) => n + 1);
          if (cpTest) setChosen(cpTest);
        }}
      />
    );
  }

  if (chosen) {
    return (
      <ParamsDialog
        key={`${chosen.id}:${profileRev}`}
        c={c}
        entry={chosen}
        initial={library.prefilled(chosen, profile)}
        onBack={() => setChosen(undefined)}
        onUse={(v) => use(chosen, v)}
        onProfile={() => setProfileOpen({})}
      />
    );
  }

  const row = (e: LibraryEntry, section: string) => {
    const key = `${section}:${e.id}`;
    const open = openRow === key;
    const fav = favorites.includes(e.id);
    const ridden = lastRidden[e.id];
    return (
      <li class={`wo-row${open ? ' open' : ''}`} key={key}>
        <div class="wo-head">
          <button
            class="wo-toggle"
            aria-expanded={open}
            aria-controls={`wo-${section}-${e.id}`}
            onClick={() => setOpenRow(open ? undefined : key)}
          >
            {e.steps ? (
              <WorkoutGraph steps={e.steps} class="thumb" />
            ) : (
              <span class="thumb attention" aria-hidden="true">
                !
              </span>
            )}
            <span class="wo-main">
              <strong>{e.def.name}</strong>
              {!e.builtIn && <span class="hint"> (yours)</span>}
              <span class="wo-meta">
                {e.seconds !== undefined ? mins(e.seconds) : 'check this workout'} · {typeLabel(e)}
                {e.control && <span class={`badge ${e.control}`}>{CONTROL_BADGE[e.control]}</span>}
                {ridden !== undefined && <span class="hint"> · ridden {ago(ridden, now)}</span>}
              </span>
            </span>
          </button>
          <button
            class={`star${fav ? ' on' : ''}`}
            aria-pressed={fav}
            aria-label={
              fav ? `Remove ${e.def.name} from favorites` : `Add ${e.def.name} to favorites`
            }
            onClick={() => toggleFavorite(e.id)}
          >
            <span aria-hidden="true">{fav ? '★' : '☆'}</span>
          </button>
        </div>
        {open && (
          <div class="wo-body" id={`wo-${section}-${e.id}`}>
            {e.def.description && <p class="hint">{e.def.description}</p>}
            {e.attention && (
              <p class="error">
                This workout does not work with its default values. Check its parameters.
              </p>
            )}
            {e.steps && <WorkoutGraph steps={e.steps} class="preview" />}
            <div class="row">
              {!e.builtIn && (
                <button class="act" onClick={() => setDeleting(e)}>
                  Delete
                </button>
              )}
              <button class="act primary" onClick={() => choose(e)}>
                Load ride
              </button>
            </div>
          </div>
        )}
      </li>
    );
  };

  return (
    <>
      <div
        class="overlay"
        role="dialog"
        aria-label="Workouts"
        {...backdrop(onClose, () => !text.trim())}
      >
        <div class="panel wide picker">
          <h2>Workout</h2>
          <p class="hint ftp-line">
            {profile.ability ? (
              <>
                Threshold power {c.profile.threshold} W,{' '}
                {profile.ability.measured ? 'measured' : describeValue(profile.ability)} ·{' '}
                <button class="link" onClick={() => setProfileOpen({})}>
                  Change
                </button>
              </>
            ) : (
              <>
                No threshold power set: workouts start with an easy example value. You can{' '}
                <button class="link" onClick={() => setProfileOpen({})}>
                  set up your threshold power
                </button>{' '}
                or{' '}
                <button class="link" onClick={() => setFilters({ ...NO_FILTERS, noFtp: true })}>
                  try the by-feel workouts
                </button>
                .
              </>
            )}
          </p>
          <input
            type="search"
            class="search"
            placeholder="Search workouts"
            aria-label="Search workouts"
            value={filters.search}
            onInput={(e) => setFilters({ ...filters, search: e.currentTarget.value })}
          />
          <div class="chips" role="group" aria-label="Filters">
            <button class="chip" aria-pressed={!active} onClick={() => setFilters(NO_FILTERS)}>
              All
            </button>
            <button
              class="chip"
              aria-pressed={filters.type === 'favorites'}
              onClick={() =>
                setFilters({ ...filters, type: filters.type === 'favorites' ? 'all' : 'favorites' })
              }
            >
              ★ Star
            </button>
            <select
              class={`chip${filters.type !== 'all' && filters.type !== 'favorites' ? ' on' : ''}`}
              aria-label="Type"
              value={filters.type === 'favorites' ? 'all' : filters.type}
              onChange={(e) =>
                setFilters({ ...filters, type: e.currentTarget.value as TypeFilter })
              }
            >
              <option value="all">Type</option>
              {CATEGORIES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label} ({counts(t.id)})
                </option>
              ))}
              {hasOther && <option value="other">Other ({counts('other')})</option>}
            </select>
            <select
              class={`chip${filters.duration ? ' on' : ''}`}
              aria-label="Length"
              value={filters.duration ?? ''}
              onChange={(e) =>
                setFilters({
                  ...filters,
                  duration: (e.currentTarget.value || undefined) as Filters['duration'],
                })
              }
            >
              <option value="">Length</option>
              {DURATION_BUCKETS.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>
            <button
              class="chip"
              aria-pressed={filters.noFtp}
              title="Workouts that need no threshold power or other numbers"
              onClick={() => setFilters({ ...filters, noFtp: !filters.noFtp })}
            >
              No numbers
            </button>
          </div>
          <div class="row between">
            <span class="hint" role="status">
              {shown.length} of {entries.length} workouts
            </span>
            {active && <button onClick={() => setFilters(NO_FILTERS)}>Clear filters</button>}
          </div>

          {recent.length > 0 && (
            <section aria-label="Recent">
              <h3>Recent</h3>
              <ul class="wo-list">{recent.map((e) => row(e, 'recent'))}</ul>
            </section>
          )}
          {shown.length === 0 ? (
            <p class="empty">
              No workouts match.{' '}
              <button onClick={() => setFilters(NO_FILTERS)}>Clear filters</button>
            </p>
          ) : (
            <ul class="wo-list">{shown.map((e) => row(e, 'all'))}</ul>
          )}

          <details>
            <summary>Add your own workout</summary>
            <p class="hint">
              Paste the JSON of a workout, or choose a file.{' '}
              <a
                href={`${import.meta.env.BASE_URL}workout-format.html`}
                target="_blank"
                rel="noopener"
              >
                Workout file format
              </a>
            </p>
            <textarea
              rows={6}
              value={text}
              onInput={(e) => setText(e.currentTarget.value)}
              aria-label="Workout JSON"
              spellcheck={false}
            />
            {typeFound && <p class="hint">Type found: {typeFound}</p>}
            {importError && (
              <p class="error" role="alert">
                {importError}
              </p>
            )}
            {importNote && <p class="hint">{importNote}</p>}
            <div class="row">
              <input type="file" accept=".json,application/json" onChange={onFile} />
              <button disabled={!text.trim()} onClick={() => add(text)}>
                Add
              </button>
            </div>
          </details>
          <div class="row">
            <button onClick={onClose}>Back</button>
          </div>
        </div>
      </div>
      {deleting && (
        <ConfirmDialog
          title={`Delete "${deleting.def.name}"?`}
          message="This workout is removed from this device. Export it first to keep a copy."
          confirmLabel="Delete"
          danger
          onConfirm={() => {
            library.remove(deleting.id);
            refresh();
            setFavorites(library.favorites());
            setOpenRow(undefined);
            setDeleting(undefined);
          }}
          onCancel={() => setDeleting(undefined)}
        />
      )}
    </>
  );
}

function ParamsDialog(props: {
  c: Controller;
  entry: LibraryEntry;
  initial: ParamValues;
  onBack: () => void;
  onUse: (v: ParamValues) => void;
  onProfile: () => void;
}) {
  const { def } = props.entry;
  const profile = props.c.profile.profile;
  // The text of each field, so a half-typed number is not rewritten under the cursor
  const [raw, setRaw] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(props.initial).map(([k, v]) => [k, String(v)])),
  );
  const initialRaw = useMemo(() => JSON.stringify(raw), []);
  const values = useMemo(
    () =>
      Object.fromEntries(
        def.parameters.map((p) => [p.id, raw[p.id]?.trim() ? Number(raw[p.id]) : NaN]),
      ),
    [raw, def],
  );
  const fieldErrors = checkValues(def, values);
  const plan = Object.keys(fieldErrors).length ? undefined : planWorkout(def, values);
  const combined = plan && !plan.ok ? plan.error : undefined;
  const valid = plan?.ok === true;
  const cpParam = def.parameters.find((p) => p.source === 'cpNextEffort');
  const effortMin = cpParam ? values[cpParam.id] : undefined;
  const recent = cpParam ? recentEffort(profile.efforts, Date.now()) : undefined;
  const replaced =
    cpParam && effortMin !== undefined && Number.isFinite(effortMin) && bandOf(effortMin * 60)
      ? replacedBy(profile.efforts, effortMin)
      : undefined;

  return (
    <div
      class="overlay"
      role="dialog"
      aria-label="Workout parameters"
      {...backdrop(props.onBack, () => JSON.stringify(raw) === initialRaw)}
    >
      <div class="panel wide">
        <h2>{def.name}</h2>
        {cpParam && (
          <div class="notice">
            <SeriesProgress efforts={profile.efforts} />
            <p class="hint">
              The order matters: after the 3 and 12 min efforts there is already an estimate, and
              the 7 min effort improves it. Ride each effort rested, ideally on a different day.
            </p>
            {recent && (
              <p class="warn">
                You rode an effort of the series in the last 24 hours. Ride on a different day, or
                after at least 30 minutes of easy riding if you cannot.
              </p>
            )}
            {replaced && (
              <p class="warn">
                A {Math.round(replaced.seconds / 60)} min effort is already in the series. This one
                will replace it.
              </p>
            )}
          </div>
        )}
        {def.parameters.map((p) => {
          const note = p.source ? sourceNote(p.source, profile) : undefined;
          return (
            <label key={p.id}>
              <span>
                {p.label}
                {p.unit ? ` (${p.unit})` : ''}
                <span class="hint">
                  {' '}
                  · {p.min} to {p.max}
                  {p.step !== 1 ? `, step ${p.step}` : ''}
                </span>
              </span>
              <input
                type="number"
                inputMode="decimal"
                min={p.min}
                max={p.max}
                step={p.step}
                value={raw[p.id] ?? ''}
                onInput={(e) => setRaw({ ...raw, [p.id]: e.currentTarget.value })}
                aria-invalid={fieldErrors[p.id] ? 'true' : undefined}
              />
              {fieldErrors[p.id] && (
                <span class="error" role="alert">
                  {fieldErrors[p.id]}
                </span>
              )}
              {note && (
                <span class="hint">
                  {note.text}
                  {note.link && (
                    <>
                      {' · '}
                      <button class="link" type="button" onClick={props.onProfile}>
                        Open the power profile
                      </button>
                    </>
                  )}
                </span>
              )}
            </label>
          );
        })}
        {combined && (
          <p class="error" role="alert">
            {combined}
          </p>
        )}
        {plan?.ok && (
          <>
            <WorkoutGraph steps={plan.value} class="preview" />
            <p class="hint">
              {plan.value.length} steps · {clock(totalSeconds(plan.value))}
            </p>
          </>
        )}
        <div class="row">
          <button
            onClick={() =>
              setRaw(
                Object.fromEntries(
                  Object.entries(defaultValues(def)).map(([k, v]) => [k, String(v)]),
                ),
              )
            }
          >
            Reset to defaults
          </button>
          <button onClick={props.onBack}>Back</button>
          <button class="primary" disabled={!valid} onClick={() => props.onUse(values)}>
            Load ride
          </button>
        </div>
      </div>
    </div>
  );
}
