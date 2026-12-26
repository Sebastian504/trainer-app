import { useState } from 'preact/hooks';
import { backupFilename, parseBackup, type Backup } from '../backup';
import type { Controller } from '../controller';
import { downloadText } from '../download';
import { backdrop } from './backdrop';
import { ConfirmDialog } from './ConfirmDialog';

const counted = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** Download everything as one file, or bring such a file in */
export function BackupDialog(props: {
  controller: Controller;
  /** No export or import while riding */
  riding: boolean;
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState<Backup>();
  const [error, setError] = useState<string>();
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const c = props.controller;

  const run = async (what: string, task: () => Promise<void>) => {
    setError(undefined);
    setBusy(true);
    try {
      await task();
    } catch (e) {
      setError(`${what}: ${e instanceof Error ? e.message : String(e)}`);
    }
    setBusy(false);
  };

  const download = () =>
    run('The backup could not be made', async () => {
      const backup = await c.makeBackup();
      downloadText(backupFilename(Date.now()), JSON.stringify(backup), 'application/json');
    });

  const choose = (input: HTMLInputElement) => {
    const file = input.files?.[0];
    input.value = ''; // so that the same file can be chosen again
    if (!file) return;
    void run('The file could not be read', async () => {
      const parsed = parseBackup(await file.text());
      if (parsed.ok) {
        setReplace(false);
        setChosen(parsed.value);
      } else setError(parsed.error);
    });
  };

  const restore = (backup: Backup) => {
    setChosen(undefined);
    void run('The backup could not be imported', async () => {
      await c.restoreBackup(backup, { replace });
      location.reload();
    });
  };

  return (
    <div class="overlay" role="dialog" aria-label="Backup data" {...backdrop(props.onClose)}>
      <div class="panel">
        <h2>Backup data</h2>
        <p>
          One file with your rides, settings, power profile, race times and boards, trainer
          profiles, and imported workouts and routes.
        </p>
        <p class="hint">
          It holds your heart rate and weight, so keep it to yourself. The coach folder and the
          paired devices are not in it: choose them again after an import.
        </p>
        <div class="row">
          <button class="primary" disabled={props.riding || busy} onClick={() => void download()}>
            Download backup
          </button>
        </div>
        <label>
          Import a backup
          <input
            type="file"
            accept=".json,application/json"
            disabled={props.riding || busy}
            onChange={(e) => choose(e.currentTarget)}
          />
        </label>
        {props.riding && <p class="error">Stop the ride first.</p>}
        {error && (
          <p class="error" role="alert">
            {error}
          </p>
        )}
        <div class="row">
          <button onClick={props.onClose}>Close</button>
        </div>
      </div>
      {chosen && (
        <ConfirmDialog
          title="Import this backup?"
          message={`Made on ${chosen.made.slice(0, 10)}, with ${counted(chosen.history.length, 'ride')}. ${
            replace
              ? 'Its rides, race times, and boards take the place of those here, which are deleted for good.'
              : 'Its rides and race times are added to those here.'
          } Its settings, power profile, and libraries replace yours. The app then restarts.`}
          confirmLabel="Import"
          danger={replace}
          onConfirm={() => restore(chosen)}
          onCancel={() => setChosen(undefined)}
        >
          <label class="check">
            <input
              type="checkbox"
              checked={replace}
              onChange={(e) => setReplace(e.currentTarget.checked)}
            />
            Delete the rides, race times, and boards here
          </label>
        </ConfirmDialog>
      )}
    </div>
  );
}
