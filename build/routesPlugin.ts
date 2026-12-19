import { readdirSync, readFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { JSDOM } from 'jsdom';
import type { Plugin } from 'vite';
import { parseRouteText, serializeRoute, type Route } from '../src/route';

interface Built {
  id: string;
  route: Route;
  json: string;
}

/** Processes routes/*.gpx and routes/*.json with the same code as the import (FR-11.12). */
function buildRoutes(dir: string): Built[] {
  const parser = new new JSDOM('').window.DOMParser();
  const out: Built[] = [];
  let files: string[];
  try {
    files = readdirSync(dir).filter((f) => ['.gpx', '.json'].includes(extname(f).toLowerCase()));
  } catch {
    return [];
  }
  for (const f of files.sort()) {
    const id = basename(f, extname(f))
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const r = parseRouteText(readFileSync(join(dir, f), 'utf8'), basename(f, extname(f)), parser);
    if (!r.ok) throw new Error(`routes/${f}: ${r.error}`);
    out.push({ id, route: r.value.route, json: serializeRoute(r.value.route) });
  }
  return out;
}

/** Served as <base>routes/index.json and <base>routes/<id>.json, in dev and in the build */
export function routesPlugin(dir = 'routes'): Plugin {
  let base = '/';
  const files = (built: Built[]): Record<string, string> => ({
    'index.json': JSON.stringify(
      built.map(({ id, route: r }) => ({
        id: `builtin:${id}`,
        name: r.name,
        length: r.length,
        ascent: r.ascent,
        descent: r.descent,
        file: `${id}.json`,
      })),
    ),
    ...Object.fromEntries(built.map((b) => [`${b.id}.json`, b.json])),
  });
  return {
    name: 'trainer-app-routes',
    configResolved(c) {
      base = c.base;
    },
    generateBundle() {
      for (const [name, source] of Object.entries(files(buildRoutes(dir)))) {
        this.emitFile({ type: 'asset', fileName: `routes/${name}`, source });
      }
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const prefix = `${base}routes/`;
        const url = (req.url ?? '').split('?')[0] ?? '';
        if (!url.startsWith(prefix)) return next();
        const body = files(buildRoutes(dir))[url.slice(prefix.length)];
        if (body === undefined) return next();
        res.setHeader('Content-Type', 'application/json');
        res.end(body);
      });
    },
  };
}
