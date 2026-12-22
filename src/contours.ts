/**
 * The decorative contour lines behind the ride view: an imaginary landscape, drawn anew at
 * every launch. The steeper the road, the closer the lines.
 */
export const RELIEF_W = 450;
export const RELIEF_H = 620;
const CELL = 8;
/** Height between two lines on the flat; every fifth line is drawn stronger */
const FLAT_STEP = 0.2;

export interface Hill {
  x: number;
  y: number;
  radius: number;
  /** Negative for a hollow */
  height: number;
}

export function randomHills(random: () => number = Math.random): Hill[] {
  const between = (a: number, b: number) => a + random() * (b - a);
  // one hill per part of a 2 × 3 grid, so that no large area stays empty
  return Array.from({ length: 6 }, (_, i) => ({
    x: ((i % 2) + between(-0.1, 1.1)) * (RELIEF_W / 2),
    y: (Math.floor(i / 2) + between(-0.1, 1.1)) * (RELIEF_H / 3),
    radius: between(90, 190),
    height: (i % 3 === 2 && random() < 0.5 ? -1 : 1) * between(0.5, 1.2),
  }));
}

export const contourStep = (gradientPct: number): number =>
  FLAT_STEP / (1 + Math.abs(gradientPct) / 4);

/** SVG paths of the thin and of the strong lines (marching squares) */
export function contourPaths(hills: Hill[], step: number): { thin: string; strong: string } {
  const cols = Math.ceil(RELIEF_W / CELL) + 1;
  const rows = Math.ceil(RELIEF_H / CELL) + 1;
  const heights = Array.from({ length: rows }, (_, j) =>
    Array.from({ length: cols }, (_, i) =>
      hills.reduce(
        (sum, h) =>
          sum +
          h.height * Math.exp(-((i * CELL - h.x) ** 2 + (j * CELL - h.y) ** 2) / h.radius ** 2),
        0,
      ),
    ),
  );
  const all = heights.flat();
  const top = Math.max(...all);
  const out = { thin: '', strong: '' };
  for (let n = Math.ceil(Math.min(...all) / step); n * step < top; n++) {
    const level = n * step;
    let d = '';
    for (let j = 0; j < rows - 1; j++) {
      for (let i = 0; i < cols - 1; i++) {
        const corners = [
          [i, j],
          [i + 1, j],
          [i + 1, j + 1],
          [i, j + 1],
        ] as const;
        const cuts: string[] = [];
        for (let e = 0; e < 4; e++) {
          const [ax, ay] = corners[e]!;
          const [bx, by] = corners[(e + 1) % 4]!;
          const a = heights[ay]![ax]!;
          const b = heights[by]![bx]!;
          if (a < level === b < level) continue;
          const t = (level - a) / (b - a);
          cuts.push(
            `${((ax + (bx - ax) * t) * CELL).toFixed(1)} ${((ay + (by - ay) * t) * CELL).toFixed(1)}`,
          );
        }
        for (let k = 0; k + 1 < cuts.length; k += 2) d += `M${cuts[k]}L${cuts[k + 1]}`;
      }
    }
    if (n % 5 === 0) out.strong += d;
    else out.thin += d;
  }
  return out;
}
