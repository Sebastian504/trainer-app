import { useEffect, useState } from 'preact/hooks';
import {
  Cancelled,
  NAME_MAX,
  NAME_MIN,
  passkeysSupported,
  type Accounts,
  type Passkey,
} from '../account';
import { backdrop } from './backdrop';
import { ConfirmDialog } from './ConfirmDialog';

const day = (iso: string) => new Date(iso).toLocaleDateString();

/** Sign in with a passkey or an e-mailed code, pick a display name, manage passkeys, and sign out */
export function AccountDialog(props: { accounts: Accounts; onClose: () => void }) {
  const accounts = props.accounts;
  const [account, setAccount] = useState(() => accounts.remembered());
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(account?.name ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [passkeys, setPasskeys] = useState<Passkey[]>();
  const [removing, setRemoving] = useState<Passkey>();
  const supported = passkeysSupported();
  const signedIn = !!account?.name;

  const run = async (task: () => Promise<void>) => {
    setError(undefined);
    setBusy(true);
    try {
      await task();
    } catch (e) {
      // closing the browser's prompt is not a failure
      if (!(e instanceof Cancelled)) setError(e instanceof Error ? e.message : String(e));
      // the session may have ended
      setAccount(accounts.remembered());
    }
    setBusy(false);
  };

  const loadPasskeys = async () => setPasskeys(await accounts.passkeys());
  useEffect(() => {
    if (signedIn) void run(loadPasskeys);
    else setPasskeys(undefined);
  }, [signedIn]);

  const usePasskey = () =>
    void run(async () => {
      const found = await accounts.signInWithPasskey();
      setAccount(found);
      setName(found.name ?? '');
      setSent(false);
    });
  const addPasskey = () =>
    void run(async () => {
      await accounts.addPasskey();
      await loadPasskeys();
    });
  const removePasskey = (passkey: Passkey) => {
    setRemoving(undefined);
    void run(async () => {
      await accounts.removePasskey(passkey.id);
      await loadPasskeys();
    });
  };

  const submit = (task: () => Promise<void>) => (e: Event) => {
    e.preventDefault();
    void run(task);
  };

  const send = submit(async () => {
    await accounts.sendCode(email.trim());
    setCode('');
    setSent(true);
  });
  const verify = submit(async () => {
    const signedIn = await accounts.verify(email.trim(), code.trim());
    setAccount(signedIn);
    setName(signedIn.name ?? '');
    setSent(false);
  });
  const save = submit(async () => {
    setAccount(await accounts.saveName(name));
    setRenaming(false);
  });
  const signOut = () =>
    void run(async () => {
      try {
        await accounts.signOut();
      } finally {
        setAccount(undefined);
        setName('');
      }
    });

  const message = error && (
    <p class="error" role="alert">
      {error}
    </p>
  );
  const close = (
    <button type="button" onClick={props.onClose}>
      Close
    </button>
  );

  return (
    <div class="overlay" role="dialog" aria-label="Account" {...backdrop(props.onClose)}>
      <div class="panel">
        <h2>Account</h2>
        {!account && !sent && (
          <form onSubmit={send}>
            <p>
              An account is for the global boards, which are still being built. Everything else
              works without one.
            </p>
            {supported && (
              <div class="row">
                <button type="button" class="primary" disabled={busy} onClick={usePasskey}>
                  Sign in with a passkey
                </button>
              </div>
            )}
            <label>
              E-mail address
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onInput={(e) => setEmail(e.currentTarget.value)}
              />
            </label>
            <p class="hint">
              Your e-mail address and display name are stored with Supabase, which runs our server.
              Nothing about your rides is sent.{' '}
              <a href={`${import.meta.env.BASE_URL}privacy.html`} target="_blank" rel="noopener">
                Privacy notice
              </a>
            </p>
            {message}
            <div class="row">
              {close}
              <button class={supported ? undefined : 'primary'} disabled={busy}>
                Email me a code
              </button>
            </div>
          </form>
        )}
        {!account && sent && (
          <form onSubmit={verify}>
            <p>We sent a code to {email}.</p>
            <label>
              Code
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                maxLength={8}
                value={code}
                onInput={(e) => setCode(e.currentTarget.value)}
              />
            </label>
            {message}
            <div class="row">
              <button type="button" onClick={() => setSent(false)}>
                Use another address
              </button>
              <button class="primary" disabled={busy}>
                Sign in
              </button>
            </div>
          </form>
        )}
        {account && (!account.name || renaming) && (
          <form onSubmit={save}>
            <label>
              Display name, shown on the boards
              <input
                type="text"
                required
                minLength={NAME_MIN}
                maxLength={NAME_MAX}
                value={name}
                onInput={(e) => setName(e.currentTarget.value)}
              />
            </label>
            {message}
            <div class="row">
              <button type="button" disabled={busy} onClick={signOut}>
                Sign out
              </button>
              {close}
              <button class="primary" disabled={busy}>
                Save name
              </button>
            </div>
          </form>
        )}
        {account?.name && !renaming && (
          <>
            <p>
              Signed in as <strong>{account.name}</strong>
              <br />
              <span class="hint">{account.email}</span>
            </p>
            {supported && passkeys && (
              <>
                <h3>Passkeys</h3>
                {passkeys.length === 0 ? (
                  <p class="hint">
                    With a passkey you sign in with your fingerprint, face, or screen lock, without
                    waiting for an e-mail.
                  </p>
                ) : (
                  <ul class="passkeys">
                    {passkeys.map((k) => (
                      <li key={k.id}>
                        <span>
                          {k.label}
                          <span class="hint">
                            added {day(k.created)}
                            {k.lastUsed && `, last used ${day(k.lastUsed)}`}
                          </span>
                        </span>
                        <button disabled={busy} onClick={() => setRemoving(k)}>
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <div class="row">
                  <button disabled={busy} onClick={addPasskey}>
                    Add a passkey
                  </button>
                </div>
              </>
            )}
            {message}
            <div class="row">
              <button disabled={busy} onClick={signOut}>
                Sign out
              </button>
              <button disabled={busy} onClick={() => setRenaming(true)}>
                Change name
              </button>
              <button class="primary" onClick={props.onClose}>
                Close
              </button>
            </div>
          </>
        )}
      </div>
      {removing && (
        <ConfirmDialog
          title="Remove this passkey?"
          message={`${removing.label}, added ${day(removing.created)}, will no longer sign you in. You can still use an e-mail code. Delete it in your device or password manager too.`}
          confirmLabel="Remove"
          danger
          onConfirm={() => removePasskey(removing)}
          onCancel={() => setRemoving(undefined)}
        />
      )}
    </div>
  );
}
