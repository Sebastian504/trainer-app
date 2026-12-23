/** Where the last pointer went down: a click only counts if it began on the background too */
let pressedOnBackdrop = false;

/** How to close each overlay that may be dismissed, for the Escape key */
const dismiss = new WeakMap<Element, () => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.repeat) return;
    // Only the topmost dialog answers: a confirmation is above the others, else the last drawn
    const all = document.querySelectorAll('.overlay');
    const confirms = document.querySelectorAll('.overlay.confirm');
    const top = confirms.length ? confirms[confirms.length - 1] : all[all.length - 1];
    if (top) dismiss.get(top)?.();
  });
}

/**
 * Props for a dialog's overlay: a click on the background (not on the panel) or Escape closes it, unless
 * `allowed` says the dialog holds something the rider would lose. A drag that starts in the panel
 * and ends on the background, for example selecting text, does not close it.
 */
export function backdrop(
  onClose: () => void,
  allowed: (overlay: HTMLElement) => boolean = () => true,
) {
  return {
    ref: (el: HTMLElement | null) => {
      if (el) dismiss.set(el, () => allowed(el) && onClose());
    },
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
