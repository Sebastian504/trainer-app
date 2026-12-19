import { useEffect, useState } from 'preact/hooks';
import type { Controller } from '../controller';
import { downloadText } from '../download';
import { serializeRoute, type Route } from '../route';
import type { BuiltInRoute, RouteLibrary, UserRoute } from '../routeLibrary';
import { ConfirmDialog } from './ConfirmDialog';
import { km } from './format';
import { RouteMap, RouteProfile } from './RouteViews';

interface Props {
  controller: Controller;
  library: RouteLibrary;
  /** Back to the start dialog */
  onClose: () => void;
  /** A route is chosen: the ride starts */
  onSelected: () => void;
}

interface Row {
  id: string;
  name: string;
  length: number;
  ascent: number;
  builtIn: boolean;
  /** Present for imported routes; built-ins load when needed */
  route?: Route;
  builtin?: BuiltInRoute;
}

const fromUser = (u: UserRoute): Row => ({
  id: u.id,
  name: u.route.name,
  length: u.route.length,
  ascent: u.route.ascent,
  builtIn: false,
  route: u.route,
});
const fromBuiltIn = (b: BuiltInRoute): Row => ({
  id: b.id,
  name: b.name,
  length: b.length,
  ascent: b.ascent,
  builtIn: true,
  builtin: b,
});

/** Pick a route, preview it and import your own (FR-11.2 to FR-11.4). */
export function RoutePanel({ controller: c, library, onClose, onSelected }: Props) {
  const [mine, setMine] = useState(() => library.list());
  const [builtIns, setBuiltIns] = useState<BuiltInRoute[]>([]);
  const [loaded, setLoaded] = useState<Record<string, Route>>({});
  const [previewId, setPreviewId] = useState<string>();
  const [text, setText] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<{ id: string; name: string }>();

  useEffect(() => {
    void library.builtIns().then(setBuiltIns);
  }, [library]);

  const rows = [...builtIns.map(fromBuiltIn), ...mine.map(fromUser)];

  /** The full route of a row, loading a built-in on first use */
  const routeOf = async (row: Row): Promise<Route | undefined> => {
    if (row.route) return row.route;
    const have = loaded[row.id];
    if (have) return have;
    if (!row.builtin) return undefined;
    setBusy(true);
    const r = await library.loadBuiltIn(row.builtin);
    setBusy(false);
    if (!r.ok) {
      setMessage({ ok: false, text: r.error });
      return undefined;
    }
    setLoaded((l) => ({ ...l, [row.id]: r.value }));
    return r.value;
  };

  const preview = async (row: Row) => {
    if (previewId === row.id) return setPreviewId(undefined);
    setMessage(undefined);
    if (await routeOf(row)) setPreviewId(row.id);
  };
  const select = async (row: Row) => {
    const r = await routeOf(row);
    if (!r) return;
    c.selectRoute(r);
    onSelected();
  };
  const exportRoute = async (row: Row) => {
    const r = await routeOf(row);
    if (r) downloadText(`${r.name}.json`, serializeRoute(r), 'application/json');
  };

  const add = (source: string, fileName?: string) => {
    const r = library.add(source, fileName);
    if (!r.ok) {
      setMessage({ ok: false, text: r.error });
      return;
    }
    const { route, limited, id } = r.value;
    setMessage({
      ok: true,
      text:
        `Imported ${route.name}: ${km(route.length)} km, +${Math.round(route.ascent)} m.` +
        (limited ? ` ${limited} steps had an impossible gradient and were limited.` : ''),
    });
    setText('');
    setMine(library.list());
    setPreviewId(id);
  };
  const onFile = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) add(await file.text(), file.name.replace(/\.[^.]+$/, ''));
  };

  return (
    <>
      <div class="overlay" role="dialog" aria-label="Routes">
        <div class="panel wide">
          <h2>Route</h2>
          {rows.length === 0 && <p class="hint">No routes yet. Add a GPX file below.</p>}
          {rows.map((row) => {
            const open = previewId === row.id;
            const r = row.route ?? loaded[row.id];
            return (
              <div class="wo-entry" key={row.id}>
                <div class="row history-row">
                  <span>
                    <strong>{row.name}</strong>
                    {row.builtIn ? '' : ' (yours)'}
                    <span class="hint">
                      {' '}
                      · {km(row.length)} km · +{Math.round(row.ascent)} m
                    </span>
                  </span>
                  <span class="row">
                    <button disabled={busy} onClick={() => void preview(row)}>
                      {open ? 'Hide' : 'Preview'}
                    </button>
                    <button disabled={busy} onClick={() => void exportRoute(row)}>
                      Export
                    </button>
                    {!row.builtIn && (
                      <button onClick={() => setDeleting({ id: row.id, name: row.name })}>
                        Delete
                      </button>
                    )}
                    <button class="primary" disabled={busy} onClick={() => void select(row)}>
                      Select
                    </button>
                  </span>
                </div>
                {open && r && (
                  <div class="route-preview">
                    <RouteProfile route={r} class="preview" />
                    <RouteMap route={r} class="preview-map" />
                  </div>
                )}
              </div>
            );
          })}
          <details open={rows.length === 0}>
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
            if (previewId === deleting.id) setPreviewId(undefined);
            setDeleting(undefined);
          }}
          onCancel={() => setDeleting(undefined)}
        />
      )}
    </>
  );
}
