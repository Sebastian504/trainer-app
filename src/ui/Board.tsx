/** Your board of a race course, what a race gave, and race form (FR-29.5, FR-29.7) */
import { useEffect, useState } from 'preact/hooks';
import type { Controller } from '../controller';
import { formatRaceTime, ordinal } from '../race';
import {
  BOARD_SIZE,
  boardOf,
  formatForm,
  formatScore,
  FORM_MIN,
  raceForm,
  UNOFFICIAL_TEXT,
  type BoardEntry,
} from '../score';
import type { Ride } from '../types';
import { ConfirmDialog } from './ConfirmDialog';

export const UNREADABLE_BOARD = 'Your board on this device could not be read.';

/** Every board entry, read again after each change; null when they cannot be read */
export function useBoards(c: Controller): BoardEntry[] | null | undefined {
  const [entries, setEntries] = useState<BoardEntry[] | null>();
  useEffect(() => {
    let live = true;
    c.boards.all().then(
      (all) => live && setEntries(all),
      () => live && setEntries(null),
    );
    return () => {
      live = false;
    };
  }, [c, c.boardRev]);
  return entries;
}

const day = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(new Date(ms).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
  });

const short = (seconds: number) => formatRaceTime(seconds).replace(/\.\d$/, '');

/** The ranked races of one course, and below them those that do not rank */
export function BoardTable(props: { c: Controller; entries: BoardEntry[]; highlight?: string }) {
  const [deleting, setDeleting] = useState<BoardEntry>();
  const { ranked, unofficial, earlier } = boardOf(props.entries);
  const table = (rows: BoardEntry[], caption: string, numbered: boolean) => (
    <div class="board-scroll">
      <table class="race-table board">
        <caption class="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">
              <span aria-hidden="true">#</span>
              <span class="sr-only">Rank</span>
            </th>
            <th scope="col">Score</th>
            <th scope="col">Time</th>
            <th scope="col">Par</th>
            <th scope="col">Date</th>
            <th scope="col">Threshold</th>
            <th scope="col">
              <span class="sr-only">Delete</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, BOARD_SIZE).map((e, i) => (
            <tr
              key={e.id}
              class={e.id === props.highlight ? 'new' : undefined}
              aria-current={e.id === props.highlight ? 'true' : undefined}
            >
              <td>{numbered ? i + 1 : '—'}</td>
              <td>{formatScore(e.seconds, e.par)}</td>
              <td>{formatRaceTime(e.seconds)}</td>
              <td>{short(e.par)}</td>
              <td>{day(e.date)}</td>
              <td>{e.cp} W</td>
              <td>
                <button
                  class="del"
                  aria-label={`Delete the race of ${day(e.date)} in ${formatRaceTime(e.seconds)}`}
                  title="Delete"
                  onClick={() => setDeleting(e)}
                >
                  ×
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  return (
    <div class="race-times">
      {ranked.length > 0 ? (
        table(ranked, 'Your ranked races, best score first', true)
      ) : (
        <p class="hint">No ranked race yet.</p>
      )}
      {unofficial.length > 0 && (
        <>
          <h4>Unofficial</h4>
          {table(unofficial, 'Unofficial scores', false)}
        </>
      )}
      {earlier.length > 0 && (
        <>
          <h4>Earlier scores</h4>
          <p class="hint">From an earlier speed model or par formula, so not ranked.</p>
          {table(earlier, 'Earlier scores', false)}
        </>
      )}
      {deleting && (
        // the confirmation's clicks are not for the dialog around the table
        <div onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
          <ConfirmDialog
            title="Delete this race?"
            message={`${formatRaceTime(deleting.seconds)} of ${day(deleting.date)} cannot be brought back. A threshold power it raised stays.`}
            confirmLabel="Delete"
            danger
            onConfirm={() => {
              void props.c.deleteRace(deleting.id);
              setDeleting(undefined);
            }}
            onCancel={() => setDeleting(undefined)}
          />
        </div>
      )}
    </div>
  );
}

/** After a race: the score and its place, or why there is none */
export function ScoreResult(props: { c: Controller; ride: Ride; onCalibrate?: () => void }) {
  const { c, ride } = props;
  const entries = useBoards(c);
  const res = ride.scored?.result;
  if (!res) return null;
  if (res.why) {
    return (
      <p class="race-result warn" role="status">
        This race does not count: {res.why.charAt(0).toLowerCase() + res.why.slice(1)}
      </p>
    );
  }
  const time = formatRaceTime(res.seconds!);
  if (res.par === undefined) {
    return (
      <div class="race-result" role="status">
        <p>
          Your time: <strong>{time}</strong>. Without a threshold power there is no par and no
          score.
        </p>
        {props.onCalibrate && <button onClick={props.onCalibrate}>To the calibration races</button>}
      </div>
    );
  }
  const own = entries?.find((e) => e.id === ride.id);
  const same = own && entries!.filter((e) => e.course === own.course);
  return (
    <div class="race-result">
      <div role="status">
        <p class="big">
          <strong>{formatScore(res.seconds!, res.par)}</strong>
        </p>
        <p>
          {time} · par {short(res.par)}
        </p>
        {res.unofficial ? (
          <p class="warn">
            {res.unofficial === 'far' ? '' : 'Unofficial. '}
            {UNOFFICIAL_TEXT[res.unofficial]}
            {res.unofficial !== 'far' &&
              res.place !== undefined &&
              ` It would have been ${ordinal(res.place)} on your board.`}
          </p>
        ) : (
          res.place !== undefined && <p>{ordinal(res.place)} on your board</p>
        )}
      </div>
      {entries === null && <p class="hint">{UNREADABLE_BOARD}</p>}
      {same && <BoardTable c={c} entries={same} highlight={ride.id} />}
    </div>
  );
}

/** Race form under the threshold power (FR-29.7) */
export function RaceForm({ c }: { c: Controller }) {
  const entries = useBoards(c);
  if (!entries?.length) return null;
  const form = raceForm(entries);
  return (
    <p class="pp-form">
      Race form:{' '}
      {form === undefined ? (
        <span class="hint">after {FORM_MIN} ranked races</span>
      ) : (
        <>
          <strong>{formatForm(form)}</strong>
          <span class="hint">
            {' '}
            · how your recent races compare with what your threshold power predicts
          </span>
        </>
      )}
    </p>
  );
}
