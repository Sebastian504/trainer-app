import { describe, expect, it } from 'vitest';
import {
  APP_VERSION,
  canReload,
  fetchLatestVersion,
  updateMessage,
  UpdateNotice,
} from '../src/appUpdate';

const reply = (body: unknown, ok = true) =>
  (async () => ({ ok, json: async () => body })) as unknown as typeof fetch;

describe('app version', () => {
  it('is MAJOR.MINOR.REVISION', () => {
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('reads the latest version from version.json, without the cache', async () => {
    let seen: [string, RequestInit | undefined] | undefined;
    const f = (async (url: string, init?: RequestInit) => {
      seen = [url, init];
      return { ok: true, json: async () => ({ version: '0.11.70' }) };
    }) as unknown as typeof fetch;
    expect(await fetchLatestVersion('/trainer-app/', f)).toBe('0.11.70');
    expect(seen).toEqual(['/trainer-app/version.json', { cache: 'no-store' }]);
  });

  it('gives undefined when the file is missing, odd, or the network is down', async () => {
    expect(await fetchLatestVersion('/', reply({}, false))).toBeUndefined();
    expect(await fetchLatestVersion('/', reply({ version: 'x' }))).toBeUndefined();
    expect(
      await fetchLatestVersion('/', (async () => {
        throw new Error('offline');
      }) as unknown as typeof fetch),
    ).toBeUndefined();
  });

  it('puts the new version number in the message', () => {
    expect(updateMessage('0.11.70', true)).toBe('Version 0.11.70 is available. Updating now…');
    expect(updateMessage('0.11.70', false)).toContain('Version 0.11.70 is available');
    expect(updateMessage('0.11.70', false)).toContain('when the ride is over');
    expect(updateMessage(undefined, true)).toBe('A new version is available. Updating now…');
  });

  it('reloads only when no ride is on and the post-ride dialog is closed', () => {
    expect(canReload('idle', false)).toBe(true);
    expect(canReload('stopped', false)).toBe(true); // after Stop the status stays "stopped"
    expect(canReload('stopped', true)).toBe(false);
    expect(canReload('running', false)).toBe(false);
    expect(canReload('paused', false)).toBe(false);
  });

  it('tells its listeners', () => {
    const n = new UpdateNotice();
    const seen: (string | undefined)[] = [];
    const off = n.subscribe(() => seen.push(n.message));
    n.set('a');
    off();
    n.set('b');
    expect(seen).toEqual(['a']);
  });
});
