import { useEffect, useState } from 'preact/hooks';
import type { Controller } from '../controller';
import { totals } from '../fit';
import { buildRideCard, cardFilename } from '../rideImage';
import { renderCardPng } from '../rideImageRaster';
import { downloadBlob } from '../download';
import { fileBase } from '../rideSummary';
import {
  copyToClipboard,
  downloadAndOpenStrava,
  STRAVA_UPLOAD_URL,
  stravaDescription,
  stravaSteps,
} from '../stravaHandoff';
import type { Ride } from '../types';
import { clock } from './format';
import { backdrop } from './backdrop';

/** After Stop, and from the history: the .fit file and, for a route or workout ride, the card (FR-18.8) */
export function PostRideDialog(props: { c: Controller; ride: Ride; onClose: () => void }) {
  const { c, ride } = props;
  const [png, setPng] = useState<{ blob: Blob; url: string } | undefined>();
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showText, setShowText] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const ftp = c.profile.profile.ftp?.value;
  const filename = cardFilename(ride);

  useEffect(() => {
    let url: string | undefined;
    let live = true;
    const svg = buildRideCard(ride, { ftp });
    if (svg) {
      renderCardPng(svg)
        .then((blob) => {
          if (!live) return;
          url = URL.createObjectURL(blob);
          setPng({ blob, url });
        })
        .catch(() => live && setFailed(true));
    }
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [ride, ftp]);

  const file = png && filename ? new File([png.blob], filename, { type: 'image/png' }) : undefined;
  const canShare = !!file && !!navigator.canShare?.({ files: [file] });
  const description = stravaDescription(ride, { ftp });
  const hasCard = !!filename && !failed;
  const name = ride.route?.file.name ?? ride.workout?.resolved.name ?? fileBase(ride);

  return (
    <div class="overlay" role="dialog" aria-label="Ride finished" {...backdrop(props.onClose)}>
      <div class="panel ride-dialog">
        <h2>{name}</h2>
        <p>
          {new Date(ride.startedAt).toLocaleString()} · {clock(totals(ride).timerSec)}
        </p>
        <div class="ride-cols">
          <div class="ride-left">
            {filename && !failed && (
              <>
                {png ? (
                  <img class="ride-card" src={png.url} alt="Ride card" />
                ) : (
                  <p class="hint">Drawing the card…</p>
                )}
              </>
            )}
            {failed && <p class="warn">The card could not be drawn in this browser.</p>}
            <div class="row">
              <button onClick={() => c.exportRide(ride)}>Download .fit</button>
              {png && filename && (
                <button onClick={() => downloadBlob(filename, png.blob)}>Download PNG</button>
              )}
              {canShare && file && (
                <button
                  onClick={() =>
                    void navigator.share({ files: [file], title: name }).catch(() => undefined)
                  }
                >
                  Share
                </button>
              )}
            </div>
          </div>
          <div class="strava">
            <h3>Strava</h3>
            <div class="row left">
              <button onClick={() => setBlocked(!downloadAndOpenStrava(() => c.exportRide(ride)))}>
                Download .fit and open Strava
              </button>
              {description && (
                <button
                  onClick={() =>
                    void copyToClipboard(description).then((ok) => {
                      if (!ok) return setShowText(true);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    })
                  }
                >
                  {copied ? 'Copied' : 'Copy description'}
                </button>
              )}
            </div>
            {blocked && (
              <p class="hint">
                The browser blocked the new tab.{' '}
                <a href={STRAVA_UPLOAD_URL} target="_blank" rel="noopener noreferrer">
                  {STRAVA_UPLOAD_URL}
                </a>
              </p>
            )}
            {showText && description && (
              <textarea
                readOnly
                rows={2}
                value={description}
                onFocus={(e) => e.currentTarget.select()}
              />
            )}
            <ol class="hint">
              {stravaSteps(hasCard, canShare).map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ol>
          </div>
        </div>
        <div class="row">
          <button class="primary" onClick={props.onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
