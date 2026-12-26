import { useState } from 'preact/hooks';
import { NAME_MAX, NAME_MIN, type Accounts } from '../account';
import { backdrop } from './backdrop';

/** Sign in with a code sent by e-mail, pick a display name, and sign out */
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

  const run = async (task: () => Promise<void>) => {
    setError(undefined);
    setBusy(true);
    try {
      await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      // the session may have ended
      setAccount(accounts.remembered());
    }
    setBusy(false);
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
              Nothing else is sent.
            </p>
            {message}
            <div class="row">
              {close}
              <button class="primary" disabled={busy}>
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
    </div>
  );
}
