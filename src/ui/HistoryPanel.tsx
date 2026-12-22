import { useEffect, useState } from 'preact/hooks';
import type { Controller } from '../controller';
import { totals } from '../fit';
import type { Ride } from '../types';
import { clock, km, rideTitle } from './format';
import { backdrop } from './backdrop';
import { PostRideDialog } from './PostRideDialog';

export function HistoryPanel(props: { controller: Controller; onClose: () => void }) {
  const [rides, setRides] = useState<Ride[] | undefined>();
  const [open, setOpen] = useState<Ride | undefined>();
  useEffect(() => {
    void props.controller.history().then(setRides);
  }, [props.controller]);

  return (
    <div class="overlay" role="dialog" aria-label="History" {...backdrop(props.onClose)}>
      <div class="panel">
        <h2>History</h2>
        {rides === undefined && <p>Loading…</p>}
        {rides?.length === 0 && <p>No rides saved yet. The last 10 are kept on this device.</p>}
        {rides?.map((r) => {
          const t = totals(r);
          return (
            <div class="row history-row" key={r.id}>
              <span>
                <strong>{rideTitle(r)}</strong>
                <br />
                <span class="hint">
                  {new Date(r.startedAt).toLocaleString()} · {clock(t.timerSec)} · {km(t.distance)}{' '}
                  km
                  {t.power.avg !== undefined && ` · avg ${Math.round(t.power.avg)} W`}
                </span>
              </span>
              <button onClick={() => setOpen(r)}>Download…</button>
            </div>
          );
        })}
        <div class="row">
          <button onClick={props.onClose}>Close</button>
        </div>
        {open && (
          <PostRideDialog c={props.controller} ride={open} onClose={() => setOpen(undefined)} />
        )}
      </div>
    </div>
  );
}
