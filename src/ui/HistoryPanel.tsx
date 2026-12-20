import { useEffect, useState } from 'preact/hooks';
import type { Controller } from '../controller';
import { totals } from '../fit';
import type { Ride } from '../types';
import { clock, km } from './format';
import { backdrop } from './backdrop';

export function HistoryPanel(props: { controller: Controller; onClose: () => void }) {
  const [rides, setRides] = useState<Ride[] | undefined>();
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
                {new Date(r.startedAt).toLocaleString()} · {clock(t.timerSec)} · {km(t.distance)} km
              </span>
              <button onClick={() => props.controller.exportRide(r)}>Download .fit</button>
            </div>
          );
        })}
        <div class="row">
          <button onClick={props.onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
