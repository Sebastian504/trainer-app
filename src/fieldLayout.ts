/** How the fields fit the tile area (FR-21.9 to FR-21.11). Pure. */

export type FieldSize = 'small' | 'medium' | 'large';
export const FIELD_SIZES: readonly FieldSize[] = ['small', 'medium', 'large'];

export interface TileMetrics {
  value: number;
  label: number;
  pad: number;
  sub: number;
}

const METRICS: Record<FieldSize, TileMetrics & { smallValue: number }> = {
  small: { value: 40, smallValue: 28, label: 14, pad: 6, sub: 14 },
  medium: { value: 56, smallValue: 36, label: 18, pad: 10, sub: 18 },
  large: { value: 80, smallValue: 48, label: 20, pad: 14, sub: 20 },
};

/** `smallScreen`: up to 500 px wide or 640 px high */
export function tileMetrics(size: FieldSize, smallScreen: boolean): TileMetrics {
  const m = METRICS[size];
  return smallScreen
    ? { value: m.smallValue, label: 12, pad: m.pad, sub: 13 }
    : { value: m.value, label: m.label, pad: m.pad, sub: m.sub };
}

/** Width of "1:00:00" in ems of the value font */
const VALUE_EMS = 3;
/** With fewer fields than fit, values grow at most this much */
export const MAX_GROW = 1.5;

export interface Layout {
  /** How many fields get a tile */
  count: number;
  /** Tiles in each row under the big one */
  rows: number[];
  /** Height of the big row in units of a small row */
  bigWeight: number;
  /** Value size of the big and the other tiles, px */
  big: number;
  value: number;
}

const height = (m: TileMetrics, value: number, sub: boolean) =>
  2 * m.pad + m.label * 1.25 + value * 1.05 + (sub ? m.sub * 1.25 : 0);

/**
 * `n` fields in a w × h area: the first big across the top, the rest in as many rows and columns
 * as fit. An area not yet measured (0) takes them all in three columns.
 */
export function layoutFields(opts: {
  w: number;
  h: number;
  n: number;
  metrics: TileMetrics;
  /** The climb view: one column beside the route */
  oneColumn?: boolean;
  /** Second lines are shown, so tiles need room for them */
  subs?: boolean;
}): Layout {
  const { w, h, metrics: m, oneColumn = false, subs = true } = opts;
  const smallH = height(m, m.value, subs);
  const bigH = height(m, m.value * 2, subs);
  const smallW = VALUE_EMS * m.value + 2 * m.pad;
  const bigWeight = bigH / smallH;
  const measured = w > 0 && h > 0;

  const maxCols = oneColumn ? 1 : measured ? Math.max(1, Math.floor(w / smallW)) : 3;
  const maxRows = measured ? Math.max(0, Math.floor((h - bigH) / smallH)) : Infinity;
  const count = Math.min(opts.n, 1 + maxCols * (maxRows === Infinity ? opts.n : maxRows));
  const rest = Math.max(0, count - 1);

  // The number of rows that leaves the tiles the most room in both directions
  let best = { rows: [] as number[], scale: 0, empty: Infinity };
  for (let cols = 1; cols <= maxCols; cols++) {
    const r = Math.ceil(rest / cols);
    if (r > maxRows) continue;
    const scaleH = measured ? h / (bigH + r * smallH) : 1;
    const scaleW = !measured ? 1 : oneColumn || !rest ? w / smallW : w / cols / smallW;
    const scale = Math.min(MAX_GROW, scaleH, scaleW);
    const empty = r * cols - rest;
    if (scale > best.scale + 0.01 || (scale > best.scale - 0.01 && empty < best.empty)) {
      // evenly, the fuller rows first; a shorter row is stretched across
      const rows = Array.from(
        { length: r },
        (_, i) => Math.floor(rest / r) + (i < rest % r ? 1 : 0),
      );
      best = { rows, scale, empty };
    }
  }
  const scale = best.scale || 1;
  // A narrow column cannot hold the big value at twice the size
  const bigW = measured ? (w - 2 * m.pad) / VALUE_EMS : Infinity;
  const value = measured && oneColumn ? Math.min(m.value * scale, bigW) : m.value * scale;
  return {
    count,
    rows: best.rows,
    bigWeight,
    value,
    big: Math.min(m.value * 2 * scale, bigW),
  };
}

/** The first `count` of the fields, with the fixed one among them wherever it is in the list */
export function takeFields<T>(ids: readonly T[], count: number, fixed: T): T[] {
  const out = ids.slice(0, count);
  if (out.length && ids.includes(fixed) && !out.includes(fixed)) out[out.length - 1] = fixed;
  return out;
}
