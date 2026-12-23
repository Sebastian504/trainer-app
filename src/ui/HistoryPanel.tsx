import { useEffect, useMemo, useState } from 'preact/hooks';
import type { Controller } from '../controller';
import { historyFigures, historyGraph } from '../historyCard';
import { HISTORY_LIMIT } from '../storage';
import type { Ride } from '../types';
import { backdrop } from './backdrop';
import { ConfirmDialog } from './ConfirmDialog';
import { rideTitle } from './format';
import { PostRideDialog } from './PostRideDialog';

const when = (ride: Ride) =>
  new Date(ride.startedAt).toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

function RideCard(props: { ride: Ride; ftp?: number; onOpen: () => void }) {
  const { ride, ftp } = props;
  const figures = useMemo(() => historyFigures(ride, ftp), [ride, ftp]);
  // built from numbers and colours only, never from names or other text of the ride
  const graph = useMemo(() => historyGraph(ride), [ride]);
  return (
    <button class="history-card" onClick={props.onOpen}>
      <strong>{rideTitle(ride)}</strong>
      <span class="hint">{when(ride)}</span>
      <dl>
        {figures.map((f) => (
          <div key={f.label}>
            <dt>{f.label}</dt>
            <dd>{f.value}</dd>
          </div>
        ))}
      </dl>
      {graph && <div dangerouslySetInnerHTML={{ __html: graph }} />}
    </button>
  );
}

/** The kept rides as a grid of cards (FR-27) */
export function HistoryPanel(props: { controller: Controller; onClose: () => void }) {
  const c = props.controller;
  const [rides, setRides] = useState<Ride[] | undefined>();
  const [open, setOpen] = useState<Ride | undefined>();
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    void c.history().then(setRides);
  }, [c]);
  const remove = (ride: Ride) => {
    setConfirm(false);
    setOpen(undefined);
    void c.deleteRide(ride.id).then(() => c.history().then(setRides));
  };

  // siblings, not nested: a click on a dialog's background must not reach the one below
  return (
    <>
      <div class="overlay" role="dialog" aria-label="History" {...backdrop(props.onClose)}>
        <div class="panel history">
          <div class="history-head">
            <div>
              <h2>History</h2>
              {rides && rides.length > 0 && (
                <p class="hint">
                  {rides.length} of {HISTORY_LIMIT} rides kept on this device
                </p>
              )}
            </div>
            <button onClick={props.onClose}>Close</button>
          </div>
          {rides === undefined && <p>Loading…</p>}
          {rides?.length === 0 && (
            <p>No rides saved yet. The last {HISTORY_LIMIT} are kept on this device.</p>
          )}
          <div class="history-grid">
            {rides?.map((r) => (
              <RideCard
                key={r.id}
                ride={r}
                ftp={c.profile.profile.ftp?.value}
                onOpen={() => setOpen(r)}
              />
            ))}
          </div>
        </div>
      </div>
      {open && (
        <PostRideDialog
          c={c}
          ride={open}
          onClose={() => setOpen(undefined)}
          onDelete={() => setConfirm(true)}
        />
      )}
      {open && confirm && (
        <ConfirmDialog
          title="Delete this ride?"
          message={`${rideTitle(open)}, ${when(open)}. This cannot be undone. Files already downloaded or in the coach folder stay.`}
          confirmLabel="Delete"
          danger
          onConfirm={() => remove(open)}
          onCancel={() => setConfirm(false)}
        />
      )}
    </>
  );
}
