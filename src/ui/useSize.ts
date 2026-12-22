import { useCallback, useLayoutEffect, useState } from 'preact/hooks';

/** The size of an element, kept up to date; 0 × 0 while it is hidden or not there */
export function useSize() {
  const [el, setEl] = useState<HTMLElement | null>(null);
  const ref = useCallback((e: HTMLElement | null) => setEl(e), []);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [ref, size] as const;
}
