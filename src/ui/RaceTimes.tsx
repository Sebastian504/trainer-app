/** The times of a course: the table, the best time, and the result of a ride (FR-25.5) */
import { useEffect, useState } from 'preact/hooks';
import type { Controller } from '../controller';
import {
  courseOf,
  entryOf,
  formatRaceTime,
  headline,
  ordinal,
  rankEntries,
  TABLE_SIZE,
  whyNotCounted,
  type RaceEntry,
} from '../race';
import type { Route } from '../route';
import type { Ride } from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { clock } from './format';

export const NO_TIMES = 'No times yet. Finish the route at 100 % without a skip.';

/** The entries of a course, read again after every change; null when they cannot be read */
function useEntries(c: Controller, course: string | undefined): RaceEntry[] | null | undefined {
  const [state, setState] = useState<{ course: string; entries: RaceEntry[] | null }>();
  useEffect(() => {
    if (!course) return;
    let live = true;
    c.races.list(course).then(
      (entries) => live && setState({ course, entries }),
      () => live && setState({ course, entries: null }),
    );
    return () => {
      live = false;
    };
  }, [c, course, c.racesRev]);
  return state && state.course === course ? state.entries : undefined;
}

const day = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(new Date(ms).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
  });

/** "Best 42:17 on Dec 23"; nothing without a time */
export function BestTime({ c, route }: { c: Controller; route: Route | undefined }) {
  const entries = useEntries(c, route && courseOf(route));
  const best = entries && rankEntries(entries).ranked[0];
  if (!best) return null;
  return (
    <span class="best-time">
      Best {clock(best.seconds)} on {day(best.date)}
    </span>
  );
}

function Differs({ what }: { what: string }) {
  return (
    <span class="differs" title={what}>
      <span aria-hidden="true"> ≠</span>
      <span class="sr-only">, {what}</span>
    </span>
  );
}

function Row(props: {
  c: Controller;
  entry: RaceEntry;
  rank?: number;
  highlight: boolean;
  onDelete?: () => void;
}) {
  const { c, entry: e } = props;
  const [open, setOpen] = useState(false);
  const s = c.settings;
  const connected = c.status.trainer === 'connected' ? c.trainer?.deviceName : undefined;
  const setup =
    e.riderMass !== s.riderMass || e.bikeMass !== s.bikeMass || e.cda !== s.cda || e.crr !== s.crr;
  const trainer = !!connected && e.trainers.some((n) => n !== connected);
  const power = e.power === undefined ? '—' : `${e.power} W`;
  const wkg = e.power === undefined || !e.riderMass ? '—' : (e.power / e.riderMass).toFixed(2);
  const heart = e.heartRate === undefined ? '—' : String(e.heartRate);
  const setupText = `${e.riderMass} + ${e.bikeMass} kg · CdA ${e.cda} · crr ${e.crr}`;
  const name = e.trainers.join(', ') || '—';
  const mark = [setup && 'another setup', trainer && 'another trainer'].filter(Boolean).join(', ');
  const date = day(e.date);
  const remove = (text: string) =>
    props.onDelete && (
      <button
        class="del"
        aria-label={`Delete the time ${formatRaceTime(e.seconds)} of ${date}`}
        title="Delete"
        onClick={(ev) => {
          ev.stopPropagation();
          props.onDelete!();
        }}
      >
        {text}
      </button>
    );
  return (
    <>
      <tr
        class={props.highlight ? 'new' : undefined}
        aria-current={props.highlight ? 'true' : undefined}
        onClick={() => setOpen(!open)}
      >
        <td>{props.rank ?? '—'}</td>
        <td>
          <button class="time" aria-expanded={open}>
            {formatRaceTime(e.seconds)}
          </button>
          {mark && (
            <span class="narrow-only">
              <Differs what={mark} />
            </span>
          )}
        </td>
        <td>{date}</td>
        <td class="more">{power}</td>
        <td>{wkg}</td>
        <td class="more">{heart}</td>
        <td class="more">
          {name}
          {trainer && <Differs what="not the connected trainer" />}
        </td>
        <td class="more">
          {setupText}
          {setup && <Differs what="differs from your settings" />}
        </td>
        <td class="more">{remove('×')}</td>
      </tr>
      {open && (
        <tr class="details">
          <td colSpan={4}>
            <dl>
              <dt>Power</dt>
              <dd>{power}</dd>
              <dt>Heart rate</dt>
              <dd>{heart}</dd>
              <dt>Trainer</dt>
              <dd>
                {name}
                {trainer && <Differs what="not the connected trainer" />}
              </dd>
              <dt>Setup</dt>
              <dd>
                {setupText}
                {setup && <Differs what="differs from your settings" />}
              </dd>
            </dl>
            {remove('Delete')}
          </td>
        </tr>
      )}
    </>
  );
}

function Table(props: {
  c: Controller;
  entries: RaceEntry[];
  /** The ride whose time stands out */
  highlight?: string;
  /** A time that did not make the table, shown below it */
  outside?: { entry: RaceEntry; rank: number };
}) {
  const { c } = props;
  const [deleting, setDeleting] = useState<RaceEntry>();
  const { ranked, earlier } = rankEntries(props.entries);
  const row = (e: RaceEntry, rank?: number) => (
    <Row
      key={e.id}
      c={c}
      entry={e}
      rank={rank}
      highlight={e.id === props.highlight}
      onDelete={() => setDeleting(e)}
    />
  );
  const table = (rows: preact.ComponentChildren, label: string) => (
    <table class="race-table">
      <caption class="sr-only">{label}</caption>
      <thead>
        <tr>
          <th scope="col">
            <span aria-hidden="true">#</span>
            <span class="sr-only">Rank</span>
          </th>
          <th scope="col">Time</th>
          <th scope="col">Date</th>
          <th scope="col" class="more">
            Power
          </th>
          <th scope="col">W/kg</th>
          <th scope="col" class="more">
            Heart rate
          </th>
          <th scope="col" class="more">
            Trainer
          </th>
          <th scope="col" class="more">
            Setup
          </th>
          <th scope="col" class="more">
            <span class="sr-only">Delete</span>
          </th>
        </tr>
      </thead>
      {rows}
    </table>
  );
  return (
    <div class="race-times">
      {table(
        <>
          <tbody>{ranked.slice(0, TABLE_SIZE).map((e, i) => row(e, i + 1))}</tbody>
          {props.outside && (
            <tbody class="outside">
              <Row c={c} entry={props.outside.entry} rank={props.outside.rank} highlight={true} />
            </tbody>
          )}
        </>,
        'Fastest times',
      )}
      {earlier.length > 0 && (
        <>
          <h4>Earlier times</h4>
          <p class="hint">Ridden with an earlier speed model, so not ranked.</p>
          {table(<tbody>{earlier.map((e) => row(e))}</tbody>, 'Earlier times')}
        </>
      )}
      {deleting && (
        // the confirmation's clicks are not for the dialog or row around the table
        <div onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
          <ConfirmDialog
            title="Delete this time?"
            message={`${formatRaceTime(deleting.seconds)} of ${day(deleting.date)} cannot be brought back.`}
            confirmLabel="Delete"
            danger
            onConfirm={() => {
              void c.deleteTime(deleting.id);
              setDeleting(undefined);
            }}
            onCancel={() => setDeleting(undefined)}
          />
        </div>
      )}
    </div>
  );
}

const UNREADABLE = 'The times on this device could not be read.';

/** The table of a route, before a ride */
export function RaceTimes({ c, route }: { c: Controller; route: Route }) {
  const entries = useEntries(c, courseOf(route));
  if (entries === undefined) return null;
  if (entries === null) return <p class="hint">{UNREADABLE}</p>;
  if (!entries.length) return <p class="hint">{NO_TIMES}</p>;
  return <Table c={c} entries={entries} />;
}

/** After the ride: its place in the table, or why it did not count */
export function RaceResult({ c, ride }: { c: Controller; ride: Ride }) {
  const rr = ride.route;
  const race = rr?.race;
  const why = rr && race ? whyNotCounted(rr) : undefined;
  const entries = useEntries(c, race && !why ? race.course : undefined);
  if (!rr || !race) return null;
  if (why) {
    return (
      <p class="race-result" role="status">
        This ride does not count: {why.charAt(0).toLowerCase() + why.slice(1)}
      </p>
    );
  }
  const time = formatRaceTime(race.seconds!);
  if (!entries) {
    return (
      <p class="race-result" role="status">
        Your time: {time}
        {entries === null && `. ${UNREADABLE}`}
      </p>
    );
  }
  const stored = entries.find((e) => e.id === ride.id);
  const outside =
    !stored && (race.rank ?? 0) > TABLE_SIZE
      ? { entry: entryOf(race, ride), rank: race.rank! }
      : undefined;
  const entry = stored ?? outside?.entry;
  return (
    <div class="race-result">
      <p role="status">
        <strong>{time}</strong>
        {entry && ` · ${headline(entries, entry)}`}
        {!entry &&
          race.rank !== undefined &&
          ` · ${ordinal(race.rank)} at the finish, deleted since`}
      </p>
      <Table c={c} entries={entries} highlight={ride.id} outside={outside} />
    </div>
  );
}
