/** The version this page was built as, MAJOR.MINOR.REVISION */
export const APP_VERSION: string = __APP_VERSION__;

/** The version of the deployed app, or undefined when it cannot be read (offline, no file) */
export async function fetchLatestVersion(
  base: string,
  fetcher: typeof fetch = fetch,
): Promise<string | undefined> {
  try {
    const res = await fetcher(`${base}version.json`, { cache: 'no-store' });
    if (!res.ok) return undefined;
    const v = ((await res.json()) as { version?: unknown }).version;
    return typeof v === 'string' && /^\d+\.\d+\.\d+$/.test(v) ? v : undefined;
  } catch {
    return undefined;
  }
}

/** The text of the snack bar when a new version is waiting */
export function updateMessage(version: string | undefined, installsNow: boolean): string {
  const what = version ? `Version ${version} is available` : 'A new version is available';
  return installsNow ? `${what}. Updating now…` : `${what}. It installs when the ride is over.`;
}

/**
 * An update may only reload the page when nothing would be lost: no ride is running or paused,
 * and the dialog that offers the finished ride's .fit file is closed.
 */
export function canReload(status: string, hasPostRide: boolean): boolean {
  return (status === 'idle' || status === 'stopped') && !hasPostRide;
}

/** One value that the UI can watch: the text of the update message, if any */
export class UpdateNotice {
  message?: string;
  private listeners = new Set<() => void>();
  set(message: string): void {
    this.message = message;
    for (const l of this.listeners) l();
  }
  subscribe(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
}
