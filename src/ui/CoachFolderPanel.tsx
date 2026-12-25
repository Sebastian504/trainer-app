import type { CoachSync } from '../coachSync';
import { backdrop } from './backdrop';

/** ☰ → Coach folder: the folder shared with a local harness (coach or agent) */
export function CoachFolderPanel({ sync, onClose }: { sync: CoachSync; onClose: () => void }) {
  const s = sync.state;
  return (
    <div class="overlay" role="dialog" aria-label="Coach folder" {...backdrop(onClose)}>
      <div class="panel">
        <h2>Coach folder</h2>
        <p class="hint">
          A folder on this computer that you share with a coach or an AI agent. Workouts and routes
          they put in <code>inbox/</code> show up here, and every finished ride is written to{' '}
          <code>rides/</code>, with your threshold power in <code>profile.json</code>. Nothing
          leaves this computer. <code>SKILL.md</code> in the folder tells the agent how it works.
        </p>

        {s === 'unsupported' && (
          <p class="error">
            This browser cannot share a folder. Use Chrome, Edge, or Chromium on a computer.
          </p>
        )}

        {s === 'none' && (
          <p>
            Pick an empty folder of your own, for example <code>~/trainer</code>. The browser does
            not allow your home folder itself, Downloads, or system folders.
          </p>
        )}

        {(s === 'ready' || s === 'needs-permission') && (
          <p>
            Folder: <strong>{sync.folder?.name}</strong>
            {s === 'needs-permission' && (
              <>
                {' '}
                · <span class="error-text">the browser needs your OK again</span>
              </>
            )}
          </p>
        )}

        {sync.message && (
          <p role="status" class="hint">
            {sync.message}
          </p>
        )}

        <div class="row">
          {s === 'none' && (
            <button class="primary" onClick={() => void sync.choose()}>
              Choose folder…
            </button>
          )}
          {s === 'needs-permission' && (
            <button class="primary" onClick={() => void sync.reconnect()}>
              Allow access
            </button>
          )}
          {s === 'ready' && (
            <>
              <button onClick={() => void sync.check()}>Check inbox now</button>
              <button onClick={() => void sync.writeHistory()}>Save history to folder</button>
            </>
          )}
          {(s === 'ready' || s === 'needs-permission') && (
            <button onClick={() => void sync.forget()}>Stop sharing</button>
          )}
          <button onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
