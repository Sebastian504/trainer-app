/**
 * The built-in routes the owner marks as race courses (FR-29.2): no significant downhill, no wall
 * that needs standing, and 2 to 120 minutes for a rider of 2.8 W/kg. Imported routes are never
 * scored.
 */
export const RACE_COURSES: readonly string[] = [
  'builtin:tokyo',
  'builtin:zurich-short',
  'builtin:auckland',
  'builtin:montreal',
  'builtin:porto',
  'builtin:albispass-from-z-rich',
  'builtin:col-de-la-madone',
  'builtin:kotor',
];
