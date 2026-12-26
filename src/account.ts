/**
 * The rider's account on the server (FR-30.2). The server is only spoken to after a click: the
 * client is made when first needed, and does not renew the session by itself.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

export interface ServerConfig {
  url: string;
  key: string;
}

export interface Account {
  email: string;
  /** Undefined until the rider has picked one */
  name?: string;
}

/** Keys in localStorage. Not under the app's own prefix, so no backup file holds them. */
export const SESSION_KEY = 'parborne-account.session';
export const ACCOUNT_KEY = 'parborne-account';

export const NAME_MIN = 2;
export const NAME_MAX = 24;

export function serverConfig(
  env: Pick<ImportMetaEnv, 'VITE_SUPABASE_URL' | 'VITE_SUPABASE_PUBLISHABLE_KEY'> = import.meta.env,
): ServerConfig | undefined {
  const url = env.VITE_SUPABASE_URL;
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : undefined;
}

export type MakeClient = (config: ServerConfig) => Promise<SupabaseClient>;

const makeClient: MakeClient = async ({ url, key }) => {
  const { createClient } = await import('@supabase/supabase-js');
  return createClient(url, key, {
    auth: { storageKey: SESSION_KEY, autoRefreshToken: false, detectSessionInUrl: false },
  });
};

interface ServerError {
  message: string;
  code?: string;
}

function explain(error: ServerError): Error {
  if (error.code === '23505') return new Error('That name is taken.');
  if (error.code === 'otp_expired') return new Error('That code is wrong or has expired.');
  if (error.code?.startsWith('over_')) {
    return new Error('Too many tries. Wait a minute, then try again.');
  }
  return new Error(error.message);
}

export class Accounts {
  private client?: Promise<SupabaseClient>;

  constructor(
    private config: ServerConfig,
    private make: MakeClient = makeClient,
    private storage: Storage = localStorage,
  ) {}

  private server(): Promise<SupabaseClient> {
    return (this.client ??= this.make(this.config));
  }

  /** Who was signed in last, from this browser alone */
  remembered(): Account | undefined {
    try {
      const v = JSON.parse(this.storage.getItem(ACCOUNT_KEY) ?? 'null') as Account | null;
      return v && typeof v.email === 'string' ? v : undefined;
    } catch {
      return undefined;
    }
  }

  private remember(account: Account | undefined): void {
    if (account) this.storage.setItem(ACCOUNT_KEY, JSON.stringify(account));
    else this.storage.removeItem(ACCOUNT_KEY);
  }

  /** E-mails a code. A new address gets an account. */
  async sendCode(email: string): Promise<void> {
    const { error } = await (
      await this.server()
    ).auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
    if (error) throw explain(error);
  }

  async verify(email: string, token: string): Promise<Account> {
    const server = await this.server();
    const { data, error } = await server.auth.verifyOtp({ email, token, type: 'email' });
    if (error) throw explain(error);
    const account: Account = { email };
    this.remember(account);
    return data.user ? await this.withName(data.user.id, account) : account;
  }

  private async withName(id: string, account: Account): Promise<Account> {
    const server = await this.server();
    const { data, error } = await server
      .from('profiles')
      .select('display_name')
      .eq('id', id)
      .maybeSingle();
    if (error) throw explain(error);
    const named = { ...account, name: (data as { display_name: string } | null)?.display_name };
    this.remember(named);
    return named;
  }

  private async userId(): Promise<string> {
    const { data, error } = await (await this.server()).auth.getSession();
    if (error) throw explain(error);
    if (!data.session) {
      this.remember(undefined);
      throw new Error('You are signed out. Sign in again.');
    }
    return data.session.user.id;
  }

  async saveName(name: string): Promise<Account> {
    const id = await this.userId();
    const profiles = (await this.server()).from('profiles');
    const display_name = name.trim();
    const current = this.remembered()!;
    const { error } = current.name
      ? await profiles.update({ display_name }).eq('id', id)
      : await profiles.insert({ id, display_name });
    if (error) throw explain(error);
    const named = { ...current, name: display_name };
    this.remember(named);
    return named;
  }

  /** Signs out this browser. It is forgotten here even if the server cannot be reached. */
  async signOut(): Promise<void> {
    try {
      await (await this.server()).auth.signOut({ scope: 'local' });
    } finally {
      this.storage.removeItem(SESSION_KEY);
      this.remember(undefined);
    }
  }
}
