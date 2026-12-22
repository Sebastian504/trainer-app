/** Time in each zone of a finished ride (FR-22.8) */
import type { Ride } from '../types';
import { boundaries, timeInZone, ZONE_COLORS } from '../zones';
import { clock } from './format';

export function ZoneBars({ ride }: { ride: Ride }) {
  const z = ride.zones;
  if (!z) return null;
  const sets = (
    [
      { kind: 'power', title: 'Time in power zones', anchor: z.ftp, unit: 'W' },
      { kind: 'hr', title: 'Time in heart rate zones', anchor: z.maxHr, unit: 'bpm' },
    ] as const
  ).flatMap((s) => {
    const seconds = timeInZone(ride.samples, s.kind, z);
    return seconds ? [{ ...s, seconds, abs: boundaries(s.anchor!, z[s.kind]) }] : [];
  });
  if (!sets.length) return null;
  return (
    <div class="zone-sets">
      {sets.map((s) => {
        const most = Math.max(...s.seconds);
        return (
          <section key={s.kind}>
            <h3>{s.title}</h3>
            <ul class="zone-bars">
              {s.seconds.map((t, i) => (
                <li key={i}>
                  <span>Z{i + 1}</span>
                  <span class="range">
                    {i === s.abs.length ? `> ${s.abs[i - 1]}` : `≤ ${s.abs[i]}`} {s.unit}
                  </span>
                  <span class="track" aria-hidden="true">
                    <span style={{ width: `${(t / most) * 100}%`, background: ZONE_COLORS[i] }} />
                  </span>
                  <span class="time">{clock(t)}</span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
