export const START: string;
export const END: string;
export function workoutId(file: string): string;
export function routeId(file: string): string;
export function gpxName(text: string, file: string): string;
export function builtInRows(root?: string): {
  workouts: { id: string; name: string; about: string; parameters: string[] }[];
  routes: { id: string; name: string }[];
};
export function builtInTables(root?: string): string;
export function injectTables(skill: string, tables: string): string;
