// The tables of built-in workouts and routes in the coach SKILL.md (FR-16.11), made from the
// files in workouts/ and routes/ so they cannot differ from them.
import { readdirSync, readFileSync } from 'node:fs';

export const START = '<!-- built-ins:start (written by scripts/build-docs.mjs) -->';
export const END = '<!-- built-ins:end -->';

const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
const firstSentence = (s = '') => /^.*?[.!?](?=\s|$)/.exec(s.trim())?.[0] ?? s.trim();

/** `08-sweet-spot-blocks.json` gives `builtin:sweet-spot-blocks`, as in src/workoutLibrary.ts */
export const workoutId = (file) => `builtin:${file.replace(/\.json$/, '').replace(/^\d+-/, '')}`;
/** `Mt Ventoux.gpx` gives `builtin:mt-ventoux`, as in build/routesPlugin.ts */
export const routeId = (file) =>
  `builtin:${file
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}`;

const unxml = (s) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');

/** The track's name, else the file name: the same choice the route importer makes */
export function gpxName(text, file) {
  const owner = /<trk\b[\s\S]*?<\/trk>/.exec(text)?.[0] ?? /<rte\b[\s\S]*?<\/rte>/.exec(text)?.[0];
  const name = owner && /<name>([\s\S]*?)<\/name>/.exec(owner)?.[1];
  return name?.trim() ? unxml(name.trim()) : file.replace(/\.[^.]+$/, '');
}

export function signature(p) {
  return `${p.id} (${[p.unit, `${p.min} to ${p.max}`, p.default].filter((x) => x !== undefined).join(', ')})`;
}

export function builtInRows(root = '.') {
  const workouts = readdirSync(`${root}/workouts`)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => {
      const w = JSON.parse(readFileSync(`${root}/workouts/${f}`, 'utf8'));
      return {
        id: workoutId(f),
        name: w.name,
        about: firstSentence(w.description),
        parameters: (w.parameters ?? []).map(signature),
      };
    });
  const routes = readdirSync(`${root}/routes`)
    .filter((f) => f.endsWith('.gpx'))
    .sort()
    .map((f) => ({
      id: routeId(f),
      name: gpxName(readFileSync(`${root}/routes/${f}`, 'utf8'), f),
    }));
  return { workouts, routes };
}

export function builtInTables(root = '.') {
  const { workouts, routes } = builtInRows(root);
  return [
    START,
    '',
    '| id | name | what it is | parameters: `id (unit, min to max, default)` |',
    '| --- | --- | --- | --- |',
    ...workouts.map(
      (w) =>
        `| \`${w.id}\` | ${cell(w.name)} | ${cell(w.about)} | ${w.parameters.map((p) => `\`${cell(p)}\``).join(', ') || 'none'} |`,
    ),
    '',
    '| id | name |',
    '| --- | --- |',
    ...routes.map((r) => `| \`${r.id}\` | ${cell(r.name)} |`),
    '',
    END,
  ].join('\n');
}

/** Replace what is between the markers in the skill text */
export function injectTables(skill, tables) {
  const a = skill.indexOf(START);
  const b = skill.indexOf(END);
  if (a < 0 || b < a) throw new Error('SKILL.md has no built-ins markers');
  return skill.slice(0, a) + tables + skill.slice(b + END.length);
}
