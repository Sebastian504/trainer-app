/** The maximum heart rate and the zone boundaries (FR-22.3) */
import { useState } from 'preact/hooks';
import type { Settings } from '../types';
import {
  boundaries,
  DEFAULT_ZONES,
  isMaxHr,
  MAX_HR_LIMITS,
  normalizeZones,
  validBounds,
  ZONE_COLORS,
  type ZoneBounds,
} from '../zones';
import { backdrop } from './backdrop';

function ZoneTable(props: {
  title: string;
  unit: string;
  anchor?: number;
  bounds: number[];
  readOnly: boolean;
  onChange: (bounds: number[]) => void;
}) {
  const { bounds, anchor } = props;
  const valid = validBounds(bounds, bounds.length);
  const abs = anchor && valid ? boundaries(anchor, bounds) : undefined;
  return (
    <section class="set-section">
      <h3>{props.title}</h3>
      <table class="zones">
        <tbody>
          {[...bounds, undefined].map((pct, i) => {
            const last = i === bounds.length;
            return (
              <tr key={i}>
                <th scope="row">
                  <span class="swatch" style={{ background: ZONE_COLORS[i] }} aria-hidden="true" />Z
                  {i + 1}
                </th>
                <td>
                  {last ? (
                    <>above {bounds[i - 1]} %</>
                  ) : (
                    <label>
                      up to
                      <input
                        type="number"
                        step="1"
                        aria-label={`${props.title}, zone ${i + 1} up to percent`}
                        value={pct}
                        readOnly={props.readOnly}
                        onInput={(e) => {
                          const next = [...bounds];
                          next[i] = e.currentTarget.valueAsNumber;
                          props.onChange(next);
                        }}
                      />
                      %
                    </label>
                  )}
                </td>
                <td class="abs">
                  {abs &&
                    (last
                      ? `above ${abs[i - 1]} ${props.unit}`
                      : `${i ? abs[i - 1]! + 1 : 0} to ${abs[i]} ${props.unit}`)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!valid && <p class="warn">Each percentage must be a whole number above the one before.</p>}
    </section>
  );
}

export function ZonesDialog(props: {
  settings: Settings;
  ftp?: number;
  /** A ride is on: nothing can be changed */
  readOnly: boolean;
  onProfile: () => void;
  onSave: (s: Settings) => void;
  onClose: () => void;
}) {
  const [maxHr, setMaxHr] = useState(String(props.settings.maxHr ?? ''));
  const [zones, setZones] = useState<ZoneBounds>(() => normalizeZones(props.settings.zones));
  const hr = maxHr.trim() === '' ? undefined : Number(maxHr);
  const hrValid = hr === undefined || isMaxHr(hr);
  const valid = hrValid && validBounds(zones.power, 6) && validBounds(zones.hr, 4);
  const unchanged =
    hr === props.settings.maxHr && JSON.stringify(zones) === JSON.stringify(props.settings.zones);

  return (
    <div
      class="overlay"
      role="dialog"
      aria-label="Zones"
      {...backdrop(props.onClose, () => unchanged)}
    >
      <form
        class="panel zones-panel"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) props.onSave({ ...props.settings, maxHr: hr, zones });
        }}
      >
        <h2>Zones</h2>
        {props.readOnly && <p class="hint">Locked during a ride.</p>}
        <p class="hint">
          {props.ftp
            ? `Power zones use your threshold power of ${props.ftp} W.`
            : 'Power zones need your threshold power.'}{' '}
          <button type="button" class="link" onClick={props.onProfile}>
            Power profile
          </button>
        </p>
        <label>
          Maximum heart rate (bpm)
          <input
            type="number"
            step="1"
            value={maxHr}
            readOnly={props.readOnly}
            onInput={(e) => setMaxHr(e.currentTarget.value)}
          />
          <span class="hint">
            {hrValid
              ? 'Heart rate zones need it. Leave it empty for none.'
              : `Enter a whole number from ${MAX_HR_LIMITS.min} to ${MAX_HR_LIMITS.max}.`}
          </span>
        </label>
        <ZoneTable
          title="Power"
          unit="W"
          anchor={props.ftp}
          bounds={zones.power}
          readOnly={props.readOnly}
          onChange={(power) => setZones({ ...zones, power })}
        />
        <ZoneTable
          title="Heart rate"
          unit="bpm"
          anchor={hrValid ? hr : undefined}
          bounds={zones.hr}
          readOnly={props.readOnly}
          onChange={(next) => setZones({ ...zones, hr: next })}
        />
        <div class="row set-footer">
          <button
            type="button"
            disabled={props.readOnly}
            onClick={() => setZones(normalizeZones(DEFAULT_ZONES))}
          >
            Default zones
          </button>
          <button type="button" onClick={props.onClose}>
            {props.readOnly ? 'Close' : 'Cancel'}
          </button>
          {!props.readOnly && (
            <button type="submit" class="primary" disabled={!valid}>
              Save
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
