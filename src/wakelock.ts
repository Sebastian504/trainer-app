/** Keep the screen on while riding; ask again when the page becomes visible. */
let sentinel: WakeLockSentinel | undefined;
let wanted = false;

async function request(): Promise<void> {
  if (!wanted || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
  try {
    sentinel = await navigator.wakeLock.request('screen');
  } catch {
    /* denied or unsupported: riding still works */
  }
}

document.addEventListener('visibilitychange', () => void request());

export function keepScreenOn(on: boolean): void {
  wanted = on;
  if (on) void request();
  else void sentinel?.release().catch(() => {});
}
