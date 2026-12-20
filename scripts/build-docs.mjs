// Turns docs/*.md into self-contained HTML pages in public/, which the app links to.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { marked } from 'marked';
import { builtInTables, injectTables } from './skillTable.mjs';

const CSS = `
:root{color-scheme:dark;--bg:#0b0d10;--panel:#161a20;--line:#2a303a;--fg:#e8eaed;--dim:#8b94a3;--accent:#4ade80}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.55 system-ui,sans-serif}
main{max-width:860px;margin:0 auto;padding:16px 16px 64px}
a{color:var(--accent)}h1,h2,h3{line-height:1.25}h2{margin-top:2em;border-bottom:1px solid var(--line);padding-bottom:.2em}
code{background:var(--panel);padding:.1em .35em;border-radius:5px;font-size:.92em}
pre{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:12px;overflow:auto}
pre code{background:none;padding:0}
table{border-collapse:collapse;display:block;overflow:auto}th,td{border:1px solid var(--line);padding:6px 10px;text-align:left;vertical-align:top}
th{background:var(--panel)}
.back{display:inline-block;margin-bottom:8px}`;

mkdirSync('public', { recursive: true });
for (const file of readdirSync('docs').filter((f) => f.endsWith('.md'))) {
  const md = readFileSync(`docs/${file}`, 'utf8');
  const title = /^# (.+)$/m.exec(md)?.[1] ?? file;
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><style>${CSS}</style></head>
<body><main><a class="back" href="./">← Back to the app</a>
${marked.parse(md)}</main></body></html>
`;
  writeFileSync(`public/${file.replace(/\.md$/, '.html')}`, html);
  console.log(`docs/${file} → public/${file.replace(/\.md$/, '.html')}`);
}

// The tables of built-in workouts and routes in the coach links skill follow the files (FR-16.11)
const skillPath = 'skills/trainer-coach-links/SKILL.md';
const skill = readFileSync(skillPath, 'utf8');
const updated = injectTables(skill, builtInTables());
if (updated !== skill) writeFileSync(skillPath, updated);
console.log(`${skillPath} → built-in tables ${updated !== skill ? 'updated' : 'unchanged'}`);
