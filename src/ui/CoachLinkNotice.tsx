import { useState } from 'preact/hooks';
import type { LinkNotice } from '../coachLink';

/** After a link selected something, or was ignored because a ride is on (FR-16.9) */
export function LinkBanner(props: { notice: LinkNotice; onDismiss: () => void }) {
  const { notice } = props;
  const [open, setOpen] = useState(false);
  return (
    <div class={`link-banner${notice.kind === 'busy' ? ' busy' : ''}`} role="status">
      <div class="link-banner-row">
        <span class="link-banner-text">{notice.text}</span>
        {notice.details.length > 0 && (
          <button class="link" aria-expanded={open} onClick={() => setOpen(!open)}>
            Details
          </button>
        )}
        <button class="link" aria-label="Dismiss" onClick={props.onDismiss}>
          ✕
        </button>
      </div>
      {open && (
        <ul class="link-details">
          {notice.details.map((d, i) => (
            <li key={i}>{d}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A link that did not work: what to do in plain words, and the facts to paste to the coach */
export function LinkDialog(props: { notice: LinkNotice; onClose: () => void }) {
  const { notice } = props;
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(notice.report).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };
  return (
    <div class="overlay confirm" role="alertdialog" aria-label="Coach link">
      <div class="panel confirm-panel link-dialog">
        <h2>The coach link did not work</h2>
        <p>{notice.text}</p>
        <h3>Details for your coach</h3>
        <pre class="link-report">{notice.report}</pre>
        <div class="row">
          <button onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
          <button class="primary" autofocus onClick={props.onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

/** The link went to the tab that is already open; this one does nothing else (FR-16.8) */
export function HandedOver() {
  return (
    <main>
      <div class="panel confirm-panel handed-over">
        <h2>Link sent</h2>
        <p>
          Your coach’s link was sent to the Trainer tab you already have open. You can close this
          tab.
        </p>
      </div>
    </main>
  );
}
