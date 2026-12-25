import { useEffect, useState } from 'preact/hooks';
import type { Controller } from '../controller';
import { savedWithoutPosition, totals } from '../fit';
import { buildRideCard, cardFigures, cardFilename, cardKind } from '../rideImage';
import { renderCardPng } from '../rideImageRaster';
import { downloadBlob } from '../download';
import {
  copyToClipboard,
  downloadAndOpenStrava,
  STRAVA_UPLOAD_URL,
  stravaDescription,
  stravaSteps,
} from '../stravaHandoff';
import type { Ride } from '../types';
import { highestHeld, isMaxHr } from '../zones';
import { CalibrationResult } from './RaceActivity';
import { RaceResult } from './RaceTimes';
import { ScoreResult } from './Board';
import { ZoneBars } from './ZoneBars';
import { clock, rideTitle } from './format';
import { backdrop } from './backdrop';

/** After Stop, and from the history: the .fit file and, for a route or workout ride, the card (FR-18.8) */
export function PostRideDialog(props: {
  c: Controller;
  ride: Ride;
  onClose: () => void;
  /** Only from the history: asks to delete this ride (FR-27.5) */
  onDelete?: () => void;
  /** Opens the calibration races, from a race without a threshold power */
  onCalibrate?: () => void;
}) {
  const { c, ride } = props;
  const [png, setPng] = useState<{ blob: Blob; url: string } | undefined>();
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showText, setShowText] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const ftp = c.profile.threshold;
  const rise = c.rise?.rideId === ride.id ? c.rise : undefined;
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
  const name = rideTitle(ride);
  // A heart rate held above the stored maximum is offered as the new one (FR-22.4)
  const stored = c.settings.maxHr;
  const held = highestHeld(ride.samples);
  const status = c.recorder.status;
  const higher =
    stored && isMaxHr(held) && held > stored && status !== 'running' && status !== 'paused'
      ? held
      : undefined;
  // Without a card to show them, the figures are listed in the dialog
  // (the duration is already in the line under the title)
  const figures = hasCard
    ? []
    : cardFigures(ride, cardKind(ride) ?? 'free', { ftp }).filter(
        (f) => f.label !== 'Time' && f.label !== 'Duration',
      );

  return (
    <div class="overlay" role="dialog" aria-label="Ride finished" {...backdrop(props.onClose)}>
      <div class="panel ride-dialog">
        <h2>{name}</h2>
        <p>
          {new Date(ride.startedAt).toLocaleString()} · {clock(totals(ride).timerSec)}
        </p>
        {rise && (
          <p class="race-outcome" role="status">
            Your threshold power is now <strong>{rise.now} W</strong> (was {rise.was} W). You're
            stronger than we thought. Workout targets and zones follow.
          </p>
        )}
        <CalibrationResult ride={ride} />
        {ride.scored ? (
          <ScoreResult c={c} ride={ride} onCalibrate={props.onCalibrate} />
        ) : (
          <RaceResult c={c} ride={ride} />
        )}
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
            {figures.length > 0 && (
              <dl class="ride-figures">
                {figures.map((f) => (
                  <div key={f.label}>
                    <dt>{f.label}</dt>
                    <dd>{f.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            <div class="row start">
              <button onClick={() => c.exportRide(ride)}>Download .fit only</button>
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
              <button
                class="primary"
                onClick={() => setBlocked(!downloadAndOpenStrava(() => c.exportRide(ride)))}
              >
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
            {savedWithoutPosition(ride) && (
              <p class="hint">
                Ridden below 100 % difficulty or with a skip, so the file has no positions: Strava
                shows no map and matches no segments.
              </p>
            )}
            <ol class="hint">
              {stravaSteps(hasCard, canShare).map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ol>
          </div>
        </div>
        <ZoneBars ride={ride} />
        {higher && (
          <div class="row left max-hr" role="status">
            <span>
              Maximum heart rate {higher}, yours is {stored}.
            </span>
            <button onClick={() => c.updateSettings({ ...c.settings, maxHr: higher })}>
              Use {higher}
            </button>
          </div>
        )}
        <div class="row">
          {props.onDelete && (
            <button class="danger delete-ride" onClick={props.onDelete}>
              Delete ride
            </button>
          )}
          <button onClick={props.onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
