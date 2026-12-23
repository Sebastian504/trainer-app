// Turns docs/*.md into self-contained HTML pages in public/, which the app links to.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { marked } from 'marked';
import { builtInTables, injectTables } from './skillTable.mjs';

const CSS = `
:root{color-scheme:dark;--bg:#0c1512;--panel:#14211c;--line:#2a3c33;--fg:#eef5f0;--dim:#93aa9e;--accent:#4ade80}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.55 system-ui,sans-serif}
main{max-width:860px;margin:0 auto;padding:16px 16px 64px}
a{color:var(--accent)}h1,h2,h3{line-height:1.25}h2{margin-top:2em;border-bottom:1px solid var(--line);padding-bottom:.2em}
code{background:var(--panel);padding:.1em .35em;border-radius:5px;font-size:.92em}
pre{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:12px;overflow:auto}
pre code{background:none;padding:0}
table{border-collapse:collapse;display:block;overflow:auto}th,td{border:1px solid var(--line);padding:6px 10px;text-align:left;vertical-align:top}
th{background:var(--panel)}
.back{display:inline-block;margin-bottom:8px}`;

// The coach skills are published next to the documentation: the user guide links to them in this
// repository's paths, which are rewritten here to the pages built below.
const SKILLS = [
  { dir: 'trainer-coach-folder', page: 'skill-coach-folder' },
  { dir: 'trainer-coach-links', page: 'skill-coach-links' },
];

const page = (md, rewrite = (html) => html) => {
  const title = /^# (.+)$/m.exec(md)?.[1] ?? 'Trainer App';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><style>${CSS}</style></head>
<body><main><a class="back" href="./">← Back to the app</a>
${rewrite(marked.parse(md))}</main></body></html>
`;
};

const toPages = (html) => {
  for (const { dir, page: name } of SKILLS) {
    html = html.replaceAll(`../skills/${dir}/SKILL.md`, `${name}.html`);
  }
  return html;
};

mkdirSync('public', { recursive: true });
for (const file of readdirSync('docs').filter((f) => f.endsWith('.md'))) {
  const out = `public/${file.replace(/\.md$/, '.html')}`;
  writeFileSync(out, page(readFileSync(`docs/${file}`, 'utf8'), toPages));
  console.log(`docs/${file} → ${out}`);
}

// The tables of built-in workouts and routes in the coach links skill follow the files (FR-16.11)
const skillPath = 'skills/trainer-coach-links/SKILL.md';
const skill = readFileSync(skillPath, 'utf8');
const updated = injectTables(skill, builtInTables());
if (updated !== skill) writeFileSync(skillPath, updated);
console.log(`${skillPath} → built-in tables ${updated !== skill ? 'updated' : 'unchanged'}`);

// Each skill as a page to read, and as the file itself to give to an assistant
for (const { dir, page: name } of SKILLS) {
  const raw = readFileSync(`skills/${dir}/SKILL.md`, 'utf8');
  const body = raw.replace(/^---\n[\s\S]*?\n---\n/, '');
  writeFileSync(`public/${name}.html`, page(body));
  writeFileSync(`public/${name}.md`, raw);
  console.log(`skills/${dir}/SKILL.md → public/${name}.html, public/${name}.md`);
}
