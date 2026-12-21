import { describe, expect, it } from 'vitest';
import { appVersion, revision } from '../build/version';

describe('revision', () => {
  it('counts the commits since the last change of the version line', () => {
    const calls: string[] = [];
    const run = (args: string) => {
      calls.push(args);
      return args.startsWith('log') ? 'abc123' : '7';
    };
    expect(revision(run)).toBe(7);
    expect(calls[0]).toContain('-- package.json');
    expect(calls[1]).toBe('rev-list --count abc123..HEAD');
  });

  it('is 0 on the commit that changed the version, and without history', () => {
    expect(revision((a) => (a.startsWith('log') ? 'abc' : '0'))).toBe(0);
    expect(revision(() => '')).toBe(0);
    expect(
      revision(() => {
        throw new Error('not a git checkout');
      }),
    ).toBe(0);
  });

  it('puts it after the MAJOR.MINOR of package.json', () => {
    expect(appVersion(() => '')).toMatch(/^\d+\.\d+\.0$/);
  });
});
