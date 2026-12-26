import type { ComponentChildren } from 'preact';
import { backdrop } from './backdrop';

/** In-app replacement for window.confirm: modal, same look as the other dialogs */
export function ConfirmDialog(props: {
  title: string;
  message?: string;
  confirmLabel: string;
  /** Red confirm button, for things that cannot be undone */
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  /** A choice that goes with the confirmation */
  children?: ComponentChildren;
}) {
  return (
    <div
      class="overlay confirm"
      role="alertdialog"
      aria-label={props.title}
      {...backdrop(props.onCancel)}
    >
      <div class="panel confirm-panel">
        <h2>{props.title}</h2>
        {props.message && <p class="hint">{props.message}</p>}
        {props.children}
        <div class="row">
          <button autofocus onClick={props.onCancel}>
            Cancel
          </button>
          <button class={props.danger ? 'danger' : 'primary'} onClick={props.onConfirm}>
            {props.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
