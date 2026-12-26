/**
 * The power curve of the Power profile (FR-13.9): what CP and W′ predict for each duration, and the
 * best efforts actually ridden. Pure and free of browser APIs.
 */
import { bestAverage, powerAt, type Effort } from './ability.ts';

/** The model is not valid for anything shorter than the first; the graph ends at the last */
export const CURVE_FROM_S = 2 * 60;
export const CURVE_TO_S = 3 * 60 * 60;
/** The durations at which the rides are searched for a best average, s */
export const CURVE_DURATIONS = [
  120, 180, 300, 420, 720, 1200, 1800, 2700, 3600, 5400, 7200, 10800,
] as const;
/** A longer effort within this factor speaks for a shorter one too */
const NEAR = 1.15;

/** The curve, evenly spaced on a logarithmic time axis */
export function predictedCurve(v: { cp: number; wprime: number }, steps = 80): Effort[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const seconds = CURVE_FROM_S * (CURVE_TO_S / CURVE_FROM_S) ** (i / steps);
    return { seconds, watts: powerAt(v, seconds) };
  });
}

/**
 * The best efforts: of the rides at the fixed durations, and the efforts known by themselves (races
 * and tests) at their own length. One that a stronger effort about as long covers is left out.
 */
export function bestEfforts(
  rides: readonly (readonly (number | undefined)[])[],
  known: readonly Effort[] = [],
): Effort[] {
  const found: Effort[] = CURVE_DURATIONS.flatMap((seconds) => {
    const all = rides.map((power) => bestAverage(power, seconds)).filter((w) => w !== undefined);
    const watts = Math.max(0, ...all);
    return watts > 0 ? [{ seconds, watts }] : [];
  });
  const list = [...found, ...known]
    .filter((e) => e.seconds >= CURVE_FROM_S && e.seconds <= CURVE_TO_S)
    .sort((a, b) => a.seconds - b.seconds || b.watts - a.watts);
  return list.filter(
    (e, i) =>
      !list.some(
        (o, j) =>
          j !== i &&
          o.seconds >= e.seconds &&
          o.seconds <= e.seconds * NEAR &&
          (o.watts > e.watts || (o.watts === e.watts && o.seconds > e.seconds)),
      ),
  );
}
