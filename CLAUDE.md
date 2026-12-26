# Parborne: notes for Claude

A browser app (Preact, Vite, TypeScript) that drives a smart trainer over Web Bluetooth. The README describes the app, `specs/` holds the PRDs, `docs/` holds the user documentation (built to HTML pages by `npm run docs`, which also publishes the two coach skills as `skill-*.html` and `skill-*.md`; link to a skill from the docs by its repo path, `../skills/<name>/SKILL.md`, and the build rewrites it).

## Commands

- `npm test`, `npm run lint`, `npx tsc --noEmit`, `npx prettier --check .`: all four must pass before a push. CI runs lint, test and build.
- `npm run dev` (add `?mock` to the URL for a fake trainer and strap).

## Keys and secrets

Be extra careful with them. The repository is public.

- Secrets live only in Supabase's and GitHub's secret storage. This covers the Supabase secret (`sb_secret_…`) or `service_role` key, the database password, access tokens, and the e-mail (SMTP) credentials.
- **Agents never handle them:** do not ask for, read, print, create, copy, or set a secret. The owner enters secrets by hand. Code and workflows only refer to them by name.
- **Never commit them**, not in code, config, tests, docs, or examples. `supabase/config.toml` refers to them with `env(NAME)`.
- Do not open files that may hold them: `.env` and `.env.*` (also under `supabase/`), `supabase/.temp/`, and `~/.supabase/`.
- Vite builds every `VITE_` variable into the public app, so a secret never gets that prefix. The Supabase project URL and publishable (or `anon`) key are public by design, and may be in the app.

## Version number

The app's version is **MAJOR.MINOR.REVISION**, shown in **☰ → Settings → About**.

| Part     | Changes                                                         | How                                                                                                                                  |
| -------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| REVISION | with every push                                                 | Automatic: the number of commits on the branch (`git rev-list --count HEAD`), read at build time                                     |
| MINOR    | with every new PRD (a feature that has its own PRD in `specs/`) | By hand: raise the second number of `version` in `package.json` (and `package-lock.json`) in the commit that lands the PRD's feature |
| MAJOR    | by the owner only                                               | By hand. Never raise it without being asked.                                                                                         |

- `package.json` holds `MAJOR.MINOR.0`. The last number there stays 0; the build replaces it (`build/version.ts`) and passes the result to the code as `__APP_VERSION__` (`src/appUpdate.ts` exports it as `APP_VERSION`). It also writes `version.json` into the site, which a running app reads to learn the number of a new version.
- Revision counts commits since the last change of `version` in `package.json`, so the commit that raises MINOR (or MAJOR) builds as `X.Y.0` and every later commit adds one. Several commits in one push raise it by several. Do not rewrite or squash history on `main`. Do not touch the `version` line for any other reason, since that restarts the count.
- CI checks out the full history (`fetch-depth: 0`); with a shallow clone the revision would be wrong.
- Landing a PRD's feature also means: add an entry for the new MINOR to `RELEASE_HISTORY.md`, and set the PRD's status line.
- A PRD that is only written, or a feature that is not merged, does not raise MINOR.

## Release history

`RELEASE_HISTORY.md` in the root lists the changes of each MINOR version, newest first, in plain prose. Changes between two MINOR versions (fixes, small improvements) go under the MINOR they belong to, in a short bullet each. Write it for the rider, not the developer.

## Updates of the installed app

The app is a PWA (`vite-plugin-pwa`, `registerType: 'prompt'`, set up in `src/boot.tsx`). When the service worker finds a new version:

1. A snack bar says "Version X is available" (X from `version.json`, fetched without the cache and never precached).
2. The update installs with one reload as soon as no ride is running or paused and the post-ride dialog is closed (`canReload` in `src/appUpdate.ts`). The recorder's status is `stopped` after a ride, not `idle`; both count as no ride.
3. The page looks for a new version by itself when it comes back to the screen and every 30 minutes, because an installed app is often resumed, not launched, and a worker is only looked for when the page loads.

Keep these three behaviours when touching the update code. Never reload during a ride.

## Style

- Follow `specs/styleguide.md` for colors, type, shapes, and components.
- Use serial (Oxford) commas in all prose, docs, and UI text.
- Requirement IDs (FR-n) continue across PRDs; see the numbering note at the top of each PRD. A PRD's filename begins with its first FR number, padded to two digits (`specs/FR-07 Name PRD.md`).
- Nothing is downloaded, stored, or sent without the rider's click. One named exception: map tiles for a route (FR-20) and for the areas looked at in the route overview (FR-23) and the race course map (FR-29), which the rider can turn off.
