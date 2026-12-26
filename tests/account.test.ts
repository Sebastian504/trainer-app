import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { ACCOUNT_KEY, Accounts, Cancelled, SESSION_KEY, serverConfig } from '../src/account';

function memory(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
  };
}

function setup(name: string | null = null) {
  const insert = vi.fn(async () => ({ error: null as { code: string; message: string } | null }));
  const auth = {
    signInWithOtp: vi.fn(async () => ({ error: null })),
    verifyOtp: vi.fn(async () => ({ data: { user: { id: 'u1' } }, error: null })),
    getSession: vi.fn(async () => ({ data: { session: { user: { id: 'u1' } } }, error: null })),
    signOut: vi.fn(async (): Promise<{ error: null }> => ({ error: null })),
    signInWithPasskey: vi.fn(async (): Promise<{ data: unknown; error: unknown }> => ({
      data: { user: { id: 'u1', email: 'a@example.org' } },
      error: null,
    })),
    registerPasskey: vi.fn(async (): Promise<{ error: unknown }> => ({ error: null })),
    passkey: {
      list: vi.fn(async () => ({
        data: [{ id: 'k1', friendly_name: 'Phone', created_at: '2026-12-26T10:00:00Z' }],
        error: null,
      })),
      delete: vi.fn(async () => ({ error: null })),
    },
  };
  const from = () => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => ({ data: name && { display_name: name }, error: null }),
      }),
    }),
    insert,
  });
  const storage = memory();
  const make = vi.fn(async () => ({ auth, from }) as unknown as SupabaseClient);
  const accounts = new Accounts({ url: 'u', key: 'k' }, make, storage);
  return { accounts, auth, insert, make, storage };
}

describe('account (FR-30.2)', () => {
  it('has a server only with both public values', () => {
    expect(serverConfig({})).toBeUndefined();
    expect(serverConfig({ VITE_SUPABASE_URL: 'u' })).toBeUndefined();
    expect(serverConfig({ VITE_SUPABASE_URL: 'u', VITE_SUPABASE_PUBLISHABLE_KEY: 'k' })).toEqual({
      url: 'u',
      key: 'k',
    });
  });

  it('does not reach for the server until asked', () => {
    const { accounts, make } = setup();
    expect(accounts.remembered()).toBeUndefined();
    expect(make).not.toHaveBeenCalled();
  });

  it('signs in with a code, and reads the name', async () => {
    const { accounts, auth } = setup('Seb');
    await accounts.sendCode('a@example.org');
    expect(await accounts.verify('a@example.org', '123456')).toEqual({
      email: 'a@example.org',
      name: 'Seb',
    });
    expect(auth.verifyOtp).toHaveBeenCalledWith({
      email: 'a@example.org',
      token: '123456',
      type: 'email',
    });
    expect(accounts.remembered()?.name).toBe('Seb');
  });

  it('saves a new name, and says when it is taken', async () => {
    const { accounts, insert } = setup();
    await accounts.verify('a@example.org', '123456');
    insert.mockResolvedValueOnce({ error: { code: '23505', message: 'duplicate key' } });
    await expect(accounts.saveName('Seb')).rejects.toThrow('That name is taken.');
    expect((await accounts.saveName(' Seb ')).name).toBe('Seb');
    expect(insert).toHaveBeenLastCalledWith({ id: 'u1', display_name: 'Seb' });
  });

  it('forgets the account on sign-out, even without the server', async () => {
    const { accounts, auth, storage } = setup();
    await accounts.verify('a@example.org', '123456');
    storage.setItem(SESSION_KEY, 'token');
    auth.signOut.mockRejectedValueOnce(new Error('offline'));
    await expect(accounts.signOut()).rejects.toThrow('offline');
    expect(storage.getItem(SESSION_KEY)).toBeNull();
    expect(storage.getItem(ACCOUNT_KEY)).toBeNull();
  });

  it('keeps its keys out of backup files', () => {
    // backup.ts takes the keys under the app's prefix only
    for (const key of [SESSION_KEY, ACCOUNT_KEY])
      expect(key.startsWith('trainer-app.')).toBe(false);
  });

  it('signs in with a passkey, and knows a closed prompt from a failure', async () => {
    const { accounts, auth } = setup('Seb');
    auth.signInWithPasskey.mockResolvedValueOnce({
      data: null,
      error: { name: 'NotAllowedError', message: 'x' },
    });
    await expect(accounts.signInWithPasskey()).rejects.toBeInstanceOf(Cancelled);
    expect(accounts.remembered()).toBeUndefined();
    expect(await accounts.signInWithPasskey()).toEqual({ email: 'a@example.org', name: 'Seb' });
  });

  it('adds, lists, and removes passkeys', async () => {
    const { accounts, auth } = setup();
    auth.registerPasskey.mockResolvedValueOnce({
      error: { code: 'webauthn_credential_exists', message: 'x' },
    });
    await expect(accounts.addPasskey()).rejects.toThrow('already has a passkey');
    await accounts.addPasskey();
    expect(await accounts.passkeys()).toEqual([
      { id: 'k1', label: 'Phone', created: '2026-12-26T10:00:00Z', lastUsed: undefined },
    ]);
    await accounts.removePasskey('k1');
    expect(auth.passkey.delete).toHaveBeenCalledWith({ passkeyId: 'k1' });
  });

  it('shows what the browser said when a passkey fails for an unknown reason', async () => {
    const { accounts, auth } = setup();
    auth.registerPasskey.mockResolvedValueOnce({
      error: {
        code: 'ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY',
        message: 'a Non-Webauthn related error has occurred',
        cause: { name: 'DataError', message: 'no luck' },
      },
    });
    await expect(accounts.addPasskey()).rejects.toThrow('DataError: no luck');
  });
});
