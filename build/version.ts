import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

type Git = (args: string) => string;

const git: Git = (args) =>
  execSync(`git ${args}`, { stdio: ['ignore', 'pipe', 'ignore'] })
    .toString()
    .trim();

/**
 * The revision: the number of commits since the commit that last changed `version` in
 * package.json, so raising MAJOR or MINOR starts it again at 0. Without git history (a source
 * archive) it is 0.
 */
export function revision(run: Git = git): number {
  try {
    const bump = run('log -1 --format=%H -G"\\"version\\":" -- package.json');
    return bump ? Number(run(`rev-list --count ${bump}..HEAD`)) || 0 : 0;
  } catch {
    return 0;
  }
}

/**
 * The app's version, MAJOR.MINOR.REVISION. MAJOR.MINOR come from `version` in package.json (its
 * last number stays 0); REVISION counts the commits since the last change of MAJOR or MINOR.
 * See CLAUDE.md.
 */
export function appVersion(run: Git = git): string {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as {
    version: string;
  };
  const [major, minor] = pkg.version.split('.');
  return `${major}.${minor}.${revision(run)}`;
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
