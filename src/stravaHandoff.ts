import { totals } from './fit';
import { cardFigures, cardKind, MIN_CARD_S, testResultLine } from './rideImage';
import type { Ride } from './types';

/** Strava hand-off (FR-19): a description to paste, and the steps. No network use. */

export const STRAVA_UPLOAD_URL = 'https://www.strava.com/upload/select';

/**
 * The text for Strava's description field: an optional test result line, then the figures
 * of the ride card (or the free-ride list). Undefined when there is nothing to say (FR-19.4).
 */
export function stravaDescription(ride: Ride, opts: { ftp?: number } = {}): string | undefined {
  const t = totals(ride);
  if (t.timerSec < MIN_CARD_S && t.power.avg === undefined) return undefined;
  const parts = cardFigures(ride, cardKind(ride) ?? 'free', opts).map((f) => f.plain);
  const difficulty = ride.route?.difficulty;
  if (difficulty !== undefined && difficulty < 100)
    parts.push(`Difficulty ${Math.round(difficulty)} %`);
  const lines = [testResultLine(ride), parts.join(' · ')].filter((l): l is string => !!l);
  return lines.length > 0 ? lines.join('\n') : undefined;
}

/** The hint under the buttons, in the order Strava needs the steps (FR-19.6) */
export function stravaSteps(hasCard: boolean, canShare: boolean): string[] {
  const steps = [
    'Choose the downloaded file on Strava’s upload page and paste the description.',
    'Save the activity on Strava.',
  ];
  if (hasCard)
    steps.push(
      canShare
        ? 'Add the picture: Download PNG and attach it on Strava, or Share it on a phone.'
        : 'Add the picture: Download PNG and attach it on Strava.',
    );
  return steps;
}

/**
 * Download the file, then open Strava's upload page in a new tab (FR-19.2). Returns false when
 * the browser blocked the tab, so the dialog can show the address as a link. The opener is
 * cut by hand, since `noopener` in the features would hide whether the tab opened.
 */
export function downloadAndOpenStrava(
  download: () => void,
  open: (url: string, target: string) => Window | null = (u, t) => window.open(u, t),
): boolean {
  download();
  const w = open(STRAVA_UPLOAD_URL, '_blank');
  if (!w) return false;
  w.opener = null;
  return true;
}

/** Put text on the clipboard; false when the browser refuses (FR-19.3) */
export async function copyToClipboard(
  text: string,
  clipboard: Pick<Clipboard, 'writeText'> | undefined = navigator.clipboard,
): Promise<boolean> {
  try {
    if (!clipboard) return false;
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
