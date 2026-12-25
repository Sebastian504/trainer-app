/**
 * The fields of the ride view (FR-21.1): which there are, what each needs, and the rider's list of
 * them. Pure data; the values are computed in rideFigures.ts.
 */

/** What a field needs before it has anything to show (FR-21.13) */
export type Need =
  | 'nothing'
  | 'power'
  | 'cadence'
  | 'heartRate'
  | 'speed'
  | 'route'
  | 'ftp'
  | 'cp'
  | 'wprime'
  | 'workout';

/** A reading a device can send */
export type Source = 'power' | 'cadence' | 'heartRate' | 'speed';

const def = <I extends string>(id: I, label: string, need: Need, name?: string) => ({
  id,
  /** On the tile */
  label,
  /** In the field list */
  name: name ?? label,
  need,
});

export const FIELDS = [
  def('power.now', 'Power W', 'power', 'Power'),
  def('power.3s', 'Power 3 s W', 'power', 'Power 3 s'),
  def('power.15s', 'Power 15 s W', 'power', 'Power 15 s'),
  def('power.60s', 'Power 60 s W', 'power', 'Power 60 s'),
  def('power.ride', 'Power ride W', 'power', 'Power ride average'),
  def('wkg.now', 'W/kg', 'power', 'Power per weight'),
  def('wkg.3s', 'W/kg 3 s', 'power', 'Power per weight 3 s'),
  def('wkg.15s', 'W/kg 15 s', 'power', 'Power per weight 15 s'),
  def('wkg.60s', 'W/kg 60 s', 'power', 'Power per weight 60 s'),
  def('wkg.ride', 'W/kg ride', 'power', 'Power per weight ride average'),
  def('np.ride', 'Normalized power W', 'power', 'Normalized power'),
  def('ftp.3s', '% of threshold', 'ftp', 'Percent of threshold power'),
  def('power.step', 'Step power W', 'workout', 'Step power'),
  def('cadence.now', 'Cadence rpm', 'cadence', 'Cadence'),
  def('cadence.15s', 'Cadence 15 s rpm', 'cadence', 'Cadence 15 s'),
  def('cadence.60s', 'Cadence 60 s rpm', 'cadence', 'Cadence 60 s'),
  def('cadence.ride', 'Cadence ride rpm', 'cadence', 'Cadence ride average'),
  def('hr.now', 'Heart rate bpm', 'heartRate', 'Heart rate'),
  def('hr.60s', 'Heart rate 60 s bpm', 'heartRate', 'Heart rate 60 s'),
  def('hr.ride', 'Heart rate ride bpm', 'heartRate', 'Heart rate ride average'),
  def('speed.now', 'Speed km/h', 'speed', 'Speed'),
  def('speed.ride', 'Speed ride km/h', 'speed', 'Speed ride average'),
  def('distance', 'Distance km', 'speed', 'Distance'),
  def('time', 'Time', 'nothing'),
  def('vam.60s', 'VAM 60 s m/h', 'route', 'VAM 60 s'),
  def('vam.ride', 'VAM ride m/h', 'route', 'VAM ride average'),
  def('climbed', 'Climbed m', 'route', 'Climbed'),
  def('work', 'Work kJ', 'power', 'Work'),
  def('energy', 'Energy kcal, approx.', 'power', 'Energy (approximate)'),
  def('wbal', 'W′ left kJ', 'wprime', 'W′ left'),
  def('abovecp', 'Above threshold kJ', 'cp', 'Work above threshold power'),
] as const;

export type FieldId = (typeof FIELDS)[number]['id'];
export type Field = (typeof FIELDS)[number];

export const field = (id: FieldId): Field => FIELDS.find((f) => f.id === id) as Field;

export interface FieldPref {
  id: FieldId;
  on: boolean;
}

/** Carries the target power: can be moved, never switched off or hidden (FR-21.7) */
export const FIXED_FIELD: FieldId = 'power.now';

/** FR-21.8. The first seven are what the app showed before. */
const DEFAULT_ON: FieldId[] = [
  'power.now',
  'power.3s',
  'cadence.now',
  'hr.now',
  'speed.now',
  'distance',
  'time',
  'power.ride',
  'wkg.3s',
  'hr.ride',
  'cadence.ride',
  'vam.60s',
  'wbal',
  'work',
];

export const defaultFields = (): FieldPref[] => [
  ...DEFAULT_ON.map((id) => ({ id, on: true })),
  ...FIELDS.filter((f) => !DEFAULT_ON.includes(f.id)).map((f) => ({ id: f.id, on: false })),
];

/**
 * A stored list made whole: unknown and repeated entries dropped, fields added since it was saved
 * appended switched off, and the order kept. Without a list, the default.
 */
export function normalizeFields(stored: unknown): FieldPref[] {
  if (!Array.isArray(stored)) return defaultFields();
  const out: FieldPref[] = [];
  for (const p of stored as Partial<FieldPref>[]) {
    const known = FIELDS.find((f) => f.id === p?.id);
    if (known && !out.some((o) => o.id === known.id)) {
      out.push({ id: known.id, on: known.id === FIXED_FIELD || p.on === true });
    }
  }
  if (!out.length) return defaultFields();
  for (const f of FIELDS) {
    if (!out.some((o) => o.id === f.id)) out.push({ id: f.id, on: f.id === FIXED_FIELD });
  }
  return out;
}

export interface Available {
  /** Readings received since the app was opened */
  seen: ReadonlySet<Source>;
  route: boolean;
  workout: boolean;
  ftp: boolean;
  cp: boolean;
  wprime: boolean;
}

export function hasData(need: Need, a: Available): boolean {
  switch (need) {
    case 'nothing':
      return true;
    case 'route':
      return a.route;
    case 'ftp':
      return a.ftp && a.seen.has('power');
    case 'cp':
      return a.cp && a.seen.has('power');
    case 'wprime':
      return a.cp && a.wprime && a.seen.has('power');
    case 'workout':
      return a.workout && a.seen.has('power');
    default:
      return a.seen.has(need);
  }
}

/** The fields that want a tile, in order (FR-21.6, FR-21.13) */
export function visibleFields(
  prefs: readonly FieldPref[],
  a: Available,
  hideEmpty: boolean,
): FieldId[] {
  return prefs
    .filter((p) => {
      if (p.id === FIXED_FIELD) return true;
      if (!p.on) return false;
      const need = field(p.id).need;
      // off a route there is no elevation, so no placeholder either
      if (need === 'route') return a.route;
      return !hideEmpty || hasData(need, a);
    })
    .map((p) => p.id);
}
