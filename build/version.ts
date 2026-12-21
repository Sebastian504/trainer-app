import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

/**
 * The app's version, MAJOR.MINOR.REVISION. MAJOR.MINOR come from `version` in package.json (its
 * last number stays 0); REVISION is the number of commits, so every push raises it. Without git
 * history (a source archive) the revision is 0. See CLAUDE.md.
 */
export function appVersion(): string {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
    version: string;
  };
  const [major, minor] = pkg.version.split('.');
  let revision = '0';
  try {
    revision = execSync('git rev-list --count HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    // not a git checkout
  }
  return `${major}.${minor}.${revision}`;
}

/** Writes `version.json` next to the app, so a running app can ask what the latest version is. */
export function versionPlugin(version: string): Plugin {
  return {
    name: 'app-version',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify({ version }),
      });
    },
  };
}
