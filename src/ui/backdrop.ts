/** Where the last pointer went down: a click only counts if it began on the background too */
let pressedOnBackdrop = false;

/**
 * Props for a dialog's overlay: a click on the background (not on the panel) closes it, unless
 * `allowed` says the dialog holds something the rider would lose. A drag that starts in the panel
 * and ends on the background, for example selecting text, does not close it.
 */
export function backdrop(
  onClose: () => void,
  allowed: (overlay: HTMLElement) => boolean = () => true,
) {
  return {
    onPointerDown: (e: PointerEvent) => {
      pressedOnBackdrop = e.target === e.currentTarget;
    },
    onClick: (e: MouseEvent) => {
      const hit = pressedOnBackdrop && e.target === e.currentTarget;
      pressedOnBackdrop = false;
      if (hit && allowed(e.currentTarget as HTMLElement)) onClose();
    },
  };
}

/** True when the dialog has no open text field, so closing loses nothing typed */
export const noFieldsOpen = (overlay: HTMLElement): boolean =>
  !overlay.querySelector(
    'input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), textarea',
  );
