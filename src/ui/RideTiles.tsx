/** The value tiles of the ride view: the rider's fields, as many as fit (FR-21) */
import { wprimeKj } from '../powerProfile';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Controller } from '../controller';
import { layoutFields, takeFields, tileMetrics } from '../fieldLayout';
import { field, FIXED_FIELD, visibleFields, type FieldId } from '../fields';
import { cadence, heartRate, power, power3s, SCALE_RULES, speedKmh } from '../graph';
import {
  freeOutlook,
  kcal,
  RideFigures,
  rolling,
  routeOutlook,
  Steady,
  workoutOutlook,
  type Outlook,
} from '../rideFigures';
import { hrZone, powerZone } from '../zones';
import { clock, dash, km, kmh, num } from './format';
import { HistoryGraph } from './HistoryGraph';
import { Tile } from './Tile';
import { useSize } from './useSize';

/** What the field list says about the screen (FR-21.12) */
export interface Fit {
  shown: FieldId[];
  wanted: FieldId[];
}

const SMALL_SCREEN = '(max-width: 500px), (max-height: 640px)';
const PORTRAIT = '(orientation: portrait)';

const matches = (query: string) => typeof matchMedia === 'function' && matchMedia(query).matches;

/** Average and maximum under a value */
const stats = (s: { avg?: number; max?: number }) => `avg ${num(s.avg)} · max ${num(s.max)}`;

export function RideTiles({
  c,
  climb,
  onFit,
}: {
  c: Controller;
  climb: boolean;
  onFit: (fit: Fit) => void;
}) {
  const [area, size] = useSize();
  const figures = useRef(new RideFigures()).current;
  const steady = useRef(new Steady()).current;

  const s = c.settings;
  const live = c.state.snapshot();
  const rec = c.recorder;
  const active = rec.status === 'running' || rec.status === 'paused';
  const ftp = c.profile.threshold;
  const wprime = wprimeKj(c.profile.profile);
  const model = ftp ? { cp: ftp, wprime: wprime && wprime * 1000 } : undefined;
  figures.update(active ? rec.ride : undefined, model);
  const history = c.graphHistory;
  const over = (key: Parameters<typeof rolling>[2], seconds: number) =>
    rolling(history.points, history.now, key, seconds);
  const ride = (v: number | undefined) => (active ? v : undefined);
  const perKg = (v: number | undefined) => (v === undefined ? undefined : v / s.riderMass);

  const wanted = visibleFields(
    s.fields,
    {
      seen: c.state.seen,
      route: !!c.route,
      workout: !!c.workout,
      ftp: !!ftp,
      cp: !!ftp,
      wprime: !!wprime,
    },
    s.hideEmptyFields,
  );
  const metrics = tileMetrics(s.fieldSize, matches(SMALL_SCREEN));
  // Held upright, the climb view's tiles are a strip under the route, not a column beside it
  const column = climb && !matches(PORTRAIT);
  const layout = layoutFields({
    w: size.w,
    h: size.h,
    n: wanted.length,
    metrics,
    oneColumn: column,
    subs: !climb,
  });
  const shown = takeFields(wanted, layout.count, FIXED_FIELD);

  const fitKey = `${shown.join()}|${wanted.join()}`;
  const report = useRef(onFit);
  report.current = onFit;
  useEffect(() => report.current({ shown, wanted }), [fitKey]);

  // The balance, recovering while paused, and whether it lasts
  const pausedFor =
    rec.status === 'paused' ? (Date.now() - (rec.ride?.events.at(-1)?.t ?? Date.now())) / 1000 : 0;
  const balance = active ? figures.balanceAfter(pausedFor) : undefined;
  const outlook = ((): Outlook => {
    const none: Outlook = { level: 'none' };
    // nothing in the first minute: the recent power says little yet
    if (balance === undefined || rec.timerSeconds < 60) {
      steady.reset();
      return none;
    }
    const m = model as { cp: number; wprime: number };
    const recent = over('power', 60);
    const speed = over('speed', 60);
    let now = none;
    const pos = c.position;
    if (c.workout && c.currentStep && pos) {
      now = workoutOutlook({
        ...m,
        balance,
        steps: c.workout.steps,
        index: pos.index,
        secondsIn: rec.timerSeconds - (pos.starts[pos.index] ?? 0),
        nudge: c.nudgeWatts,
      });
    } else if (c.route && !c.routeComplete) {
      if (recent !== undefined && speed !== undefined) {
        now = routeOutlook({
          ...m,
          balance,
          power: recent,
          speed,
          metresLeft: c.route.length - c.routePosition,
        });
      }
    } else if (recent !== undefined) {
      now = freeOutlook(balance, m.cp, recent);
    }
    return steady.next(now, Date.now());
  })();

  // the watts behind a power field, for its value and its zone
  const watts = (id: FieldId): number | undefined => {
    switch (id) {
      case 'power.now':
      case 'wkg.now':
        return live.power;
      case 'power.3s':
      case 'wkg.3s':
        return live.power3s;
      case 'power.15s':
      case 'wkg.15s':
        return over('power', 15);
      case 'power.60s':
      case 'wkg.60s':
        return over('power', 60);
      case 'power.ride':
      case 'wkg.ride':
        return ride(figures.power.avg);
      case 'np.ride':
        return ride(figures.normalized);
      case 'power.step': {
        const pos = c.position;
        const from = c.currentStep && pos ? pos.starts[pos.index] : undefined;
        return from === undefined ? undefined : figures.powerSince(from);
      }
      default:
        return undefined;
    }
  };
  const bpm = (id: FieldId): number | undefined =>
    id === 'hr.now'
      ? live.heartRate
      : id === 'hr.60s'
        ? over('heartRate', 60)
        : id === 'hr.ride'
          ? ride(figures.heartRate.avg)
          : undefined;

  const zones = c.zones;
  const scale = (id: FieldId) => {
    const n = zone(id);
    return n ? { n, of: (id.startsWith('hr.') ? zones.hr : zones.power).length + 1 } : undefined;
  };
  const zone = (id: FieldId): number | undefined => {
    // a whole-ride figure mixes hard and easy, so its zone says little (FR-22.5)
    if (id.endsWith('.ride')) return undefined;
    if (id.startsWith('hr.')) return hrZone(bpm(id), zones);
    // the values of the moment jump about: their mark follows the 3 s average (FR-22.5)
    if (id === 'power.now' || id === 'wkg.now') {
      return powerZone(live.power === undefined ? undefined : live.power3s, zones);
    }
    return powerZone(id === 'ftp.3s' ? live.power3s : watts(id), zones);
  };

  const value = (id: FieldId): string => {
    switch (id) {
      case 'power.now':
      case 'power.3s':
      case 'power.15s':
      case 'power.60s':
      case 'power.ride':
      case 'np.ride':
      case 'power.step':
        return num(watts(id));
      case 'wkg.now':
      case 'wkg.3s':
      case 'wkg.15s':
      case 'wkg.60s':
      case 'wkg.ride':
        return num(perKg(watts(id)), 1);
      case 'ftp.3s':
        return num(ftp && live.power3s !== undefined ? (live.power3s / ftp) * 100 : undefined);
      case 'cadence.now':
        return num(live.cadence);
      case 'cadence.15s':
        return num(over('cadence', 15));
      case 'cadence.60s':
        return num(over('cadence', 60));
      case 'cadence.ride':
        return num(ride(figures.cadence.avg));
      case 'hr.now':
      case 'hr.60s':
      case 'hr.ride':
        return num(bpm(id));
      case 'speed.now':
        return kmh(live.speed);
      case 'speed.ride':
        return kmh(active && rec.timerSeconds ? live.distance / rec.timerSeconds : undefined);
      case 'distance':
        return km(live.distance);
      case 'time':
        return clock(rec.timerSeconds);
      case 'vam.60s':
        return num(ride(figures.vam60));
      case 'vam.ride':
        return num(ride(figures.vamRide));
      case 'climbed':
        return num(ride(figures.climbed));
      case 'work':
        return num(ride(figures.work / 1000));
      case 'energy':
        return num(ride(kcal(figures.work / 1000)));
      case 'wbal':
        return balance === undefined ? dash : (balance / 1000).toFixed(1);
      case 'abovecp':
        return num(active && model ? figures.aboveCp / 1000 : undefined, 1);
    }
  };

  // Averages and maxima cover the recorded ride, so they only show while one is on
  const sub = (id: FieldId): string | undefined => {
    if (id === 'wbal') return outlook.line; // also in the climb view: color is never the only sign
    if (climb) return undefined;
    if (id === 'time') return rec.autoPaused ? 'auto-paused' : rec.status;
    if (!active) return undefined;
    if (id === 'power.now') return stats(c.state.power);
    if (id === 'cadence.now') return stats(c.state.cadence);
    if (id === 'hr.now') return stats(c.state.heartRate);
    return undefined;
  };

  const graph = (id: FieldId) => {
    if (climb) return undefined;
    const g = (
      layers: Parameters<typeof HistoryGraph>[0]['layers'],
      rule: Parameters<typeof HistoryGraph>[0]['rule'],
      scaleFrom?: Parameters<typeof HistoryGraph>[0]['scaleFrom'],
    ) => (
      <HistoryGraph
        history={history}
        windowMin={s.historyWindowMin}
        layers={layers}
        rule={rule}
        scaleFrom={scaleFrom}
      />
    );
    switch (id) {
      case 'power.now':
        return g(
          [
            { get: power, cls: 'raw' },
            { get: power3s, cls: 'main', fill: true },
          ],
          SCALE_RULES.power,
        );
      case 'power.3s':
        return g([{ get: power3s, cls: 'main', fill: true }], SCALE_RULES.power, [power, power3s]);
      case 'cadence.now':
        return g([{ get: cadence, cls: 'main', fill: true }], SCALE_RULES.cadence);
      case 'hr.now':
        return g([{ get: heartRate, cls: 'main', fill: true }], SCALE_RULES.heartRate);
      case 'speed.now':
        return g([{ get: speedKmh, cls: 'main', fill: true }], SCALE_RULES.speed);
      default:
        return undefined;
    }
  };

  const tile = (id: FieldId, big = false) => (
    <Tile
      key={id}
      big={big}
      label={field(id).label}
      value={value(id)}
      sub={sub(id)}
      warn={id === 'wbal' && outlook.level !== 'none' ? outlook.level : undefined}
      target={
        id === FIXED_FIELD && active && c.currentTarget !== undefined
          ? {
              watts: c.currentTarget,
              easing: c.softStarting,
              zone: powerZone(c.currentTarget, zones),
            }
          : undefined
      }
      graph={graph(id)}
      zone={scale(id)}
    />
  );

  const [first, ...rest] = shown;
  let at = 0;
  return (
    <div class="tiles" ref={area}>
      <div
        class="tgrid"
        style={{
          '--v': `${layout.value}px`,
          '--vb': `${layout.big}px`,
          '--l': `${metrics.label}px`,
          '--p': `${metrics.pad}px`,
          '--s': `${metrics.sub}px`,
        }}
      >
        {first && (
          <div class="trow big-row" style={{ flexGrow: layout.bigWeight }}>
            {tile(first, true)}
          </div>
        )}
        {layout.rows.map((n, i) => (
          <div class="trow" key={i}>
            {rest.slice(at, (at += n)).map((id) => tile(id))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** The last report of what fits, for the field list */
export function useFit() {
  return useState<Fit>({ shown: [], wanted: [] });
}
