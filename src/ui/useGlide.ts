import { useEffect, useRef, useState } from 'preact/hooks';

/** The rider's position arrives once a second, and the map takes that long to get there, ms */
export const GLIDE_MS = 1000;
export const FRAME_MS = 50;
/** A longer way forward than this is a skip, not riding, and is not glided over, metres */
export const MAX_GLIDE_M = 60;

/**
 * The distance to draw: with `on`, it moves evenly from the last one to `target` instead of jumping.
 * It goes to `target` at once backwards, or further than riding takes it.
 */
export function useGlide(target: number, on: boolean): number {
  const [shown, setShown] = useState(target);
  const current = useRef(target);
  const glides = (from: number) => on && target >= from && target - from <= MAX_GLIDE_M;

  useEffect(() => {
    const from = current.current;
    const go = (d: number) => {
      current.current = d;
      setShown(d);
    };
    if (!glides(from) || target === from) return go(target);
    const t0 = Date.now();
    const id = setInterval(() => {
      const part = Math.min(1, (Date.now() - t0) / GLIDE_MS);
      go(from + (target - from) * part);
      if (part === 1) clearInterval(id);
    }, FRAME_MS);
    return () => clearInterval(id);
  }, [target, on]);

  return glides(shown) ? shown : target;
}
