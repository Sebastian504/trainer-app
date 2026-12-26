import { useEffect, useState } from 'preact/hooks';

/** Whether a media query holds, kept up to date */
/** Screens with room for a map: desktop and tablet (FR-23) */
export const MAP_SCREEN = '(min-width: 700px) and (min-height: 500px)';

export function useMedia(query: string): boolean {
  const read = () => typeof matchMedia === 'function' && matchMedia(query).matches;
  const [on, setOn] = useState(read);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const list = matchMedia(query);
    const change = () => setOn(list.matches);
    change();
    list.addEventListener('change', change);
    return () => list.removeEventListener('change', change);
  }, [query]);
  return on;
}
