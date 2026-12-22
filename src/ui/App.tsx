import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { hasWebBluetooth } from '../ble/support';
import type { MockTrainer } from '../ble/mock';
import type { Controller } from '../controller';
import { NUDGE_W } from '../controller';
import type { ConnectionStatus } from '../types';
import { cadence, heartRate, power, power3s, SCALE_RULES, speedKmh } from '../graph';
import { HistoryGraph } from './HistoryGraph';
import { clock, dash, km, kmh, num } from './format';
import { CalibrationPanel } from './CalibrationPanel';
import { HistoryPanel } from './HistoryPanel';
import { SettingsPanel } from './SettingsPanel';
import { WorkoutCard } from './WorkoutCard';
import { WorkoutPanel } from './WorkoutPanel';
import { RouteCard } from './RouteCard';
import { RoutePanel } from './RoutePanel';
import { NoTrainer, StartDialog } from './StartDialog';
import { Onboarding } from './Onboarding';
import { KeysInfo } from './KeysInfo';
import { Menu } from './Menu';
import type { CoachSync } from '../coachSync';
import { CoachFolderPanel } from './CoachFolderPanel';
import { InboxDialog } from './InboxDialog';
import { ConfirmDialog } from './ConfirmDialog';
import { GradientPanel } from './GradientControl';
import { Logo } from './Logo';
import { Milestones } from './Milestones';
import { Relief } from './Relief';
import { markOnboarded, needsOnboarding, wasOnboarded } from '../settings';
import { loadEffort, type RouteLibrary } from '../routeLibrary';
import { formatTime, makeEstimator, routeFacts, timeParams } from '../routeFacts';
import type { WorkoutLibrary } from '../workoutLibrary';
import { PowerProfileDialog } from './PowerProfileDialog';
import { ResultCard } from './ResultCard';
import { PostRideDialog } from './PostRideDialog';
import type { CoachLinks } from '../coachLink';
import { LinkBanner, LinkDialog } from './CoachLinkNotice';
import { totalSeconds } from '../workout';
import type { UpdateNotice } from '../appUpdate';

/** Power above this for this long, with no ride on, opens the Start dialog */
const AUTO_PROMPT_W = 80;
const AUTO_PROMPT_MS = 10_000;
const FOCUS_KEY = 'trainer-app.focus';

interface Props {
  /** The message of a new version waiting to be installed, shown in the snack bar */
  updates: UpdateNotice;
  controller: Controller;
  mock: boolean;
  getMock: () => MockTrainer | undefined;
  sync: CoachSync;
  library: WorkoutLibrary;
  routes: RouteLibrary;
  links: CoachLinks;
}

const STATUS_LABEL: Record<ConnectionStatus, string> = {
  disconnected: 'disconnected',
  connecting: 'connecting…',
  connected: 'connected',
  reconnecting: 'reconnecting…',
};

function useRefresh(c: Controller) {
  const [, set] = useState(0);
  useEffect(() => {
    const off = c.subscribe(() => set((n) => n + 1));
    const id = setInterval(() => set((n) => n + 1), 250);
    return () => {
      off();
      clearInterval(id);
    };
  }, [c]);
}

export function App({
  controller: c,
  mock,
  getMock,
  sync,
  library,
  routes: routeLibrary,
  links,
  updates,
}: Props) {
  useRefresh(c);
  const [, setLinkRev] = useState(0);
  useEffect(() => links.subscribe(() => setLinkRev((n) => n + 1)), [links]);
  // Waiting coach links are applied once no dialog is open (FR-16.7)
  useEffect(() => void links.flush());
  const [showSettings, setShowSettings] = useState(false);
  const [showDebug, setShowDebug] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showCal, setShowCal] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(needsOnboarding);
  const [showKeys, setShowKeys] = useState(false);
  const [showCoach, setShowCoach] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  /** Start the picker at this workout's parameters */
  const [pickId, setPickId] = useState<string>();
  const coachMessage = sync.message;
  useEffect(() => {
    if (!coachMessage) return;
    const id = window.setTimeout(() => sync.clearMessage(), 8000);
    return () => window.clearTimeout(id);
  }, [coachMessage, sync]);
  /** Start: choose the kind of ride, then pick a workout or route (FR-10.3, FR-11.4) */
  const [startStep, setStartStep] = useState<'choose' | 'workout' | 'route'>();
  const startOpen = useRef(false);
  startOpen.current = !!startStep;
  const [climbFocus, setClimbFocus] = useState(() => localStorage.getItem(FOCUS_KEY) === 'climb');
  const toggleFocus = () =>
    setClimbFocus((v) => {
      localStorage.setItem(FOCUS_KEY, v ? 'ride' : 'climb');
      return !v;
    });

  /** Pause and resume as before; with no ride on, ask what to ride first */
  const play = () => {
    if (startOpen.current) return;
    if (c.recorder.status === 'running' || c.recorder.status === 'paused') c.toggleRecording();
    else if (links.selected)
      startRide(); // a coach link chose what to ride: Start rides it
    else openStart();
  };
  /** Ask what to ride, and meanwhile look in the coach folder's inbox (when one is set up) */
  const openStart = () => {
    setStartStep('choose');
    void sync.beforeStart();
  };
  // Pedalling hard with no ride on: the rider is probably about to start, so ask what to ride.
  // Only once per launch, so a cool-down after Stop does not bring it back.
  const prompted = useRef(false);
  const above = useRef<number | undefined>(undefined);
  useEffect(() => {
    const id = window.setInterval(() => {
      const idle = c.recorder.status === 'idle';
      const power = c.state.snapshot().power ?? 0;
      if (prompted.current || !idle || c.status.trainer !== 'connected' || power <= AUTO_PROMPT_W) {
        above.current = undefined;
        return;
      }
      above.current ??= Date.now();
      if (Date.now() - above.current < AUTO_PROMPT_MS) return;
      above.current = undefined;
      if (startOpen.current || document.querySelector('.overlay')) return; // already asking something
      prompted.current = true;
      openStart();
    }, 500);
    return () => window.clearInterval(id);
  }, [c]);
  /** The chosen route and its time, shown in the start dialog (FR-15.11) */
  const startRoute = (() => {
    if (!c.route) return undefined;
    const p = timeParams(c.settings, c.profile.profile.ftp?.value, loadEffort(), c.difficulty);
    const e = p && makeEstimator(p)(routeFacts(c.route).bands);
    return {
      name: c.route.name,
      estimate: p && e ? `${formatTime(e.seconds)} at ${p.power} W` : undefined,
    };
  })();
  const startRide = () => {
    links.dismiss();
    setStartStep(undefined);
    c.toggleRecording();
  };

  // Button labels in the title bar, only while it fits on one row
  const bar = useRef<HTMLElement>(null);
  const [labels, setLabels] = useState(true);
  const labelsFailedAt = useRef(0);
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el) return;
    const kids = Array.from(el.children) as HTMLElement[];
    const first = kids[0];
    // Items are centred, so compare the middles: another row is at least a button height lower
    const mid = (k: HTMLElement) => k.offsetTop + k.offsetHeight / 2;
    const wrapped = !!first && kids.some((k) => Math.abs(mid(k) - mid(first)) > 15);
    if (labels && wrapped) {
      labelsFailedAt.current = el.clientWidth;
      setLabels(false);
    } else if (!labels && el.clientWidth > labelsFailedAt.current + 24) {
      setLabels(true); // wider than when they last did not fit: try again
    }
  });

  const [snack, setSnack] = useState<string>();
  useEffect(
    () =>
      updates.subscribe(() => {
        setSnack(updates.message);
      }),
    [updates],
  );
  const massWarning = c.massWarning;
  useEffect(() => {
    if (massWarning) setSnack(massWarning.text);
  }, [massWarning?.id]);
  useEffect(() => {
    if (!snack) return;
    // a warning has to be readable from the saddle
    const t = setTimeout(() => setSnack(undefined), snack === massWarning?.text ? 15000 : 6000);
    return () => clearTimeout(t);
  }, [snack]);

  /** Switches the browser to full screen and says how to get out again */
  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
      return;
    }
    const el = document.documentElement;
    if (!el.requestFullscreen) {
      setSnack('Full screen is not available in this browser.');
      return;
    }
    el.requestFullscreen().then(
      () => setSnack('Full screen. Press Esc to exit, or use the ☰ menu.'),
      () => setSnack('The browser did not allow full screen.'),
    );
  };

  const [confirmStop, setConfirmStop] = useState(false);
  const stop = () => setConfirmStop(true);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const playRef = useRef(play);
  playRef.current = play;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('.overlay')) return; // a dialog is open: keys belong to it
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName)) return;
      const act: Record<string, () => void> = {
        ArrowRight: () => c.shift(1),
        ArrowLeft: () => c.shift(-1),
        ArrowUp: () => c.changeGradient(1),
        ArrowDown: () => c.changeGradient(-1),
        ' ': () => playRef.current(),
        n: () => c.skip(),
        N: () => c.skip(),
        v: () => c.route && toggleFocus(),
        V: () => c.route && toggleFocus(),
        d: () => setShowDebug((v) => !v),
        D: () => setShowDebug((v) => !v),
      };
      const fn = act[e.key];
      if (!fn) return;
      e.preventDefault();
      (document.activeElement as HTMLElement | null)?.blur();
      fn();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [c]);

  const physical = c.settings.gearing === 'physical';
  const linkNotice = links.notice;
  const live = c.state.snapshot();
  const rec = c.recorder;
  const active = rec.status === 'running' || rec.status === 'paused';
  const startLabel =
    rec.status === 'running' ? 'Pause' : rec.status === 'paused' ? 'Resume' : 'Start';
  const hist = c.graphHistory;
  const win = c.settings.historyWindowMin;
  const graph = (
    layers: Parameters<typeof HistoryGraph>[0]['layers'],
    rule: Parameters<typeof HistoryGraph>[0]['rule'],
    scaleFrom?: Parameters<typeof HistoryGraph>[0]['scaleFrom'],
  ) => (
    <HistoryGraph
      history={hist}
      windowMin={win}
      layers={layers}
      rule={rule}
      scaleFrom={scaleFrom}
    />
  );
  const powerLayers = [
    { get: power, cls: 'raw' as const },
    { get: power3s, cls: 'main' as const, fill: true },
  ];
  const ergMissing =
    c.status.trainer === 'connected' &&
    !c.ergAvailable &&
    !!c.workout?.steps.some((s) => s.control === 'erg');
  const avg = (v: number | undefined) => (v === undefined ? dash : v.toFixed(0));
  // Averages and maxima cover the recorded ride, so they only show while one is on (running or paused)
  const stats = (s: { avg?: number; max?: number }) => `avg ${avg(s.avg)} · max ${avg(s.max)}`;

  return (
    <main>
      {!hasWebBluetooth() && !mock && (
        <p class="warn">
          Web Bluetooth is not available. Use Chrome or Chromium over HTTPS or localhost. On Linux,
          enable chrome://flags/#enable-experimental-web-platform-features. To try the app without
          hardware, open it with <code>?mock</code>.
        </p>
      )}

      {linkNotice && linkNotice.kind !== 'error' && (
        <LinkBanner notice={linkNotice} onDismiss={() => links.dismiss()} />
      )}

      <header class={`topbar${labels ? '' : ' nolabels'}`} ref={bar}>
        <Logo />
        <DeviceButton
          label="Trainer"
          status={c.status.trainer}
          name={c.trainer?.deviceName}
          onClick={() =>
            c.status.trainer === 'disconnected' ? c.connect('trainer') : c.disconnect('trainer')
          }
        />
        <DeviceButton
          label="HR (optional)"
          status={c.status.strap}
          name={c.strap?.deviceName}
          onClick={() =>
            c.status.strap === 'disconnected' ? c.connect('strap') : c.disconnect('strap')
          }
        />
        {c.limited && <span class="limited">Resistance limited</span>}
        {c.ergActive && (
          <span class="badge erg" title="The trainer is holding the target power">
            ERG
          </span>
        )}
        {mock && <span class="badge">mock</span>}
        <span class="spacer" />
        <div class="controls">
          <button
            class="icon primary"
            aria-label={startLabel}
            title={`${startLabel} (space)`}
            onClick={play}
          >
            <span aria-hidden="true">{rec.status === 'running' ? '⏸' : '▶'}</span>
            <span class="lbl">{startLabel}</span>
          </button>
          {(c.workout || c.route) && (
            <button
              class="icon"
              aria-label={c.route ? 'Skip to the next gradient change' : 'Skip step'}
              title={c.route ? 'Skip to the next gradient change (N)' : 'Skip step (N)'}
              onClick={() => c.skip()}
              disabled={c.route ? !c.canSkipRoute : !c.currentStep}
            >
              <span aria-hidden="true">⏭</span>
              <span class="lbl">Skip</span>
            </button>
          )}
          <button
            class="icon"
            aria-label="Stop"
            title="Stop ride"
            onClick={stop}
            disabled={!active}
          >
            <span aria-hidden="true">⏹</span>
            <span class="lbl">Stop</span>
          </button>
        </div>
        <span class="ridemode" title="Chosen when you press Start">
          {c.route
            ? `Route: ${c.route.name}`
            : c.workout
              ? `Workout: ${c.workout.resolved.name}`
              : 'Free ride'}
        </span>
        <Menu
          groups={[
            {
              title: 'Training',
              items: [
                { label: 'History', onSelect: () => setShowHistory(true) },
                {
                  label: c.profile.profile.ftp
                    ? `Power profile · FTP ${c.profile.profile.ftp.value} W`
                    : 'Power profile · set your FTP',
                  onSelect: () => setShowProfile(true),
                },
                {
                  label:
                    sync.state === 'needs-permission'
                      ? 'Coach folder… (needs access)'
                      : 'Coach folder…',
                  onSelect: () => setShowCoach(true),
                },
              ],
            },
            {
              title: 'App',
              items: [
                { label: 'Settings', onSelect: () => setShowSettings(true) },
                {
                  label: document.fullscreenElement ? 'Exit full screen' : 'Full screen',
                  onSelect: toggleFullscreen,
                },
              ],
            },
            {
              title: 'Help',
              items: [
                {
                  label: 'User guide',
                  onSelect: () =>
                    window.open(`${import.meta.env.BASE_URL}user-guide.html`, '_blank'),
                },
                { label: 'Controls', onSelect: () => setShowKeys(true) },
              ],
            },
          ]}
        />
      </header>

      {c.errorEntries.map(([slot, m]) => (
        <div class="error-row" role="alert" key={slot}>
          <span class="error">{m}</span>
          <span class="row">
            {!showDebug && <button onClick={() => setShowDebug(true)}>Show details</button>}
            <button onClick={() => c.dismissError(slot)}>Dismiss</button>
          </span>
        </div>
      ))}

      {c.routeMessage && (
        <div class="banner" role="status">
          <span>
            <strong>Route complete</strong> · {c.route?.name}, {c.route ? km(c.route.length) : ''}{' '}
            km. Recording continues with a 0 % gradient; the gradient keys work as before.
          </span>
          <span class="row">
            <button onClick={stop}>Stop ride</button>
            <button onClick={() => c.dismissRouteMessage()}>Dismiss</button>
          </span>
        </div>
      )}

      {active && c.status.trainer === 'disconnected' && (
        <NoTrainer onConnect={() => void c.connect('trainer')} />
      )}

      {c.notice && <p class="warn">{c.notice}</p>}
      {c.workout && !c.notice && ergMissing && (
        <p class="warn">
          {physical
            ? 'This trainer cannot hold a target power. The ERG steps run as gradient steps: shift on your bike to reach the target shown.'
            : 'This trainer cannot hold a target power. The ERG steps run as gear-and-gradient steps: shift to reach the target shown.'}
        </p>
      )}

      <section class={`centre${c.route && climbFocus ? ' climb' : ''}`}>
        <div class="left">
          <Relief gradientPct={c.state.gradient * 100} />
          {c.route ? (
            <RouteCard c={c} climb={climbFocus} onToggle={toggleFocus} />
          ) : (
            <>
              <WorkoutCard c={c} />
              <GradientPanel c={c} />
            </>
          )}
          {/* on a route they stand beside the map, inside the route card */}
          {!c.route && <Milestones c={c} />}
        </div>
        <div class="tiles">
          <Tile
            label="Power W"
            value={num(live.power)}
            sub={active ? stats(c.state.power) : undefined}
            target={
              active && c.currentTarget !== undefined
                ? { watts: c.currentTarget, easing: c.softStarting }
                : undefined
            }
            graph={graph(powerLayers, SCALE_RULES.power)}
            big
          />
          <Tile
            opt
            label="3 s power W"
            value={num(live.power3s)}
            graph={graph([{ get: power3s, cls: 'main', fill: true }], SCALE_RULES.power, [
              power,
              power3s,
            ])}
          />
          <Tile
            label="Cadence rpm"
            value={num(live.cadence)}
            sub={active ? stats(c.state.cadence) : undefined}
            graph={graph([{ get: cadence, cls: 'main', fill: true }], SCALE_RULES.cadence)}
          />
          <Tile
            label="Heart rate bpm"
            value={num(live.heartRate)}
            sub={active ? stats(c.state.heartRate) : undefined}
            graph={graph([{ get: heartRate, cls: 'main', fill: true }], SCALE_RULES.heartRate)}
          />
          <Tile
            label="Speed km/h"
            value={kmh(live.speed)}
            graph={graph([{ get: speedKmh, cls: 'main', fill: true }], SCALE_RULES.speed)}
          />
          <Tile opt label="Distance km" value={km(live.distance)} />
          <Tile
            label="Time"
            value={clock(rec.timerSeconds)}
            sub={rec.autoPaused ? 'auto-paused' : rec.status}
          />
        </div>
      </section>

      {confirmStop && (
        <ConfirmDialog
          title="Stop and finish this ride?"
          message="The ride is saved to your history and can be exported."
          confirmLabel="Stop ride"
          danger
          onConfirm={() => {
            setConfirmStop(false);
            void c.stop();
          }}
          onCancel={() => setConfirmStop(false)}
        />
      )}

      {(!physical || c.ergActive) && (
        <footer class={`bottombar${c.ergActive ? ' erg' : ''}`}>
          <button
            class="shift"
            onClick={() => c.shift(-1)}
            disabled={c.ergActive ? !c.canNudge : live.gear <= 1}
            title={c.canNudge ? 'Lower the target power by 5 W for this step' : undefined}
          >
            {c.ergActive ? `−${NUDGE_W} W` : '◀ Easier'}
          </button>
          <div class="gear">
            <div class="label">{c.ergActive ? 'Target W' : 'Gear'}</div>
            <div class={`gear-num${c.ergActive ? ' erg' : ''}`}>
              {c.ergActive ? num(c.currentTarget) : live.gear}
            </div>
            <div class="ratio">
              {c.ergActive
                ? c.nudgeWatts
                  ? `ERG ${c.nudgeWatts > 0 ? '+' : '−'}${Math.abs(c.nudgeWatts)}`
                  : 'ERG'
                : live.ratio.toFixed(2)}
            </div>
          </div>
          <button
            class="shift"
            onClick={() => c.shift(1)}
            disabled={c.ergActive ? !c.canNudge : !c.canShiftHarder}
            title={c.canNudge ? 'Raise the target power by 5 W for this step' : undefined}
          >
            {c.ergActive ? `+${NUDGE_W} W` : 'Harder ▶'}
          </button>
        </footer>
      )}

      {showDebug && <DebugDrawer c={c} mock={getMock()} onCalibrate={() => setShowCal(true)} />}

      {c.recovered && (
        <div class="overlay" role="dialog" aria-label="Recover ride">
          <div class="panel">
            <h2>Ride interrupted</h2>
            <p>
              A ride from {new Date(c.recovered.startedAt).toLocaleString()} with{' '}
              {c.recovered.samples.length} samples was not finished.
            </p>
            <div class="row">
              <button onClick={() => c.exportRide(c.recovered!)}>Export .fit</button>
              <button onClick={() => setConfirmDiscard(true)}>Discard</button>
              <button class="primary" onClick={() => c.resumeRecovered()}>
                Resume ride
              </button>
            </div>
          </div>
        </div>
      )}

      {c.recovered && confirmDiscard && (
        <ConfirmDialog
          title="Discard this ride?"
          message="It is deleted from this device and cannot be brought back. To keep a copy, cancel and export the .fit file first."
          confirmLabel="Discard ride"
          danger
          onConfirm={() => {
            setConfirmDiscard(false);
            void c.discardRecovered();
          }}
          onCancel={() => setConfirmDiscard(false)}
        />
      )}

      {c.ftpResult && <ResultCard c={c} />}

      {c.ftpOffer !== undefined && !c.ftpResult && (
        <div class="overlay" role="dialog" aria-label="FTP suggestion">
          <div class="panel">
            <h2>A new FTP?</h2>
            <p>
              Your best 20 minutes in this ride suggest an FTP of <strong>{c.ftpOffer} W</strong>
              {c.profile.profile.ftp ? `, higher than your ${c.profile.profile.ftp.value} W` : ''}.
              It is a rough estimate (95 % of the best 20 minute power).
            </p>
            <div class="row">
              <button onClick={() => c.dismissFtpOffer()}>Not now</button>
              <button class="primary" onClick={() => c.acceptFtpOffer()}>
                Set as my FTP
              </button>
            </div>
          </div>
        </div>
      )}

      {c.postRide && !c.ftpResult && c.ftpOffer === undefined && (
        <PostRideDialog c={c} ride={c.postRide} onClose={() => c.closePostRide()} />
      )}

      {showProfile && (
        <PowerProfileDialog
          c={c}
          onClose={() => setShowProfile(false)}
          onRideNext={() => {
            const cpTest = library
              .list()
              .find((e) => e.def.parameters.some((p) => p.source === 'cpNextEffort'));
            setShowProfile(false);
            if (cpTest) {
              setPickId(cpTest.id);
              setStartStep('workout');
            }
          }}
        />
      )}

      {c.workoutComplete && !c.ftpResult && (
        <div class="overlay" role="dialog" aria-label="Workout complete">
          <div class="panel">
            <h2>Workout complete</h2>
            <p>
              {c.workout?.resolved.name}, {c.workout ? clock(totalSeconds(c.workout.steps)) : ''}{' '}
              planned. Recording continues in simulation with your last gear and gradient.
            </p>
            <div class="row">
              <button onClick={() => void c.stop()}>Stop ride</button>
              <button class="primary" onClick={() => c.dismissWorkoutComplete()}>
                Keep riding
              </button>
            </div>
          </div>
        </div>
      )}

      {startStep === 'choose' && (
        <StartDialog
          route={startRoute}
          onConnect={
            c.status.trainer === 'disconnected' ? () => void c.connect('trainer') : undefined
          }
          onFree={() => {
            c.selectWorkout(undefined);
            startRide();
          }}
          onWorkout={() => setStartStep('workout')}
          onRoute={() => setStartStep('route')}
          onCancel={() => setStartStep(undefined)}
        />
      )}

      {startStep === 'route' && (
        <RoutePanel
          controller={c}
          library={routeLibrary}
          onClose={() => setStartStep('choose')}
          onSelected={startRide}
        />
      )}

      {startStep === 'workout' && (
        <WorkoutPanel
          controller={c}
          library={library}
          openId={pickId}
          onClose={() => {
            setPickId(undefined);
            setStartStep('choose');
          }}
          onSelected={() => {
            setPickId(undefined);
            startRide();
          }}
        />
      )}

      {linkNotice?.kind === 'error' && (
        <LinkDialog notice={linkNotice} onClose={() => links.dismiss()} />
      )}

      {showCoach && <CoachFolderPanel sync={sync} onClose={() => setShowCoach(false)} />}

      {sync.pending.length > 0 && (
        <InboxDialog
          items={sync.pending}
          onAdd={() => void sync.addPending()}
          onLater={() => sync.later()}
        />
      )}

      {sync.message && !showCoach && (
        <div class="snack" role="status" onClick={() => sync.clearMessage()}>
          {sync.message}
        </div>
      )}

      {showHistory && <HistoryPanel controller={c} onClose={() => setShowHistory(false)} />}

      {showSettings && (
        <SettingsPanel
          settings={c.settings}
          lockGearing={active}
          onSetup={() => {
            setShowSettings(false);
            setShowOnboarding(true);
          }}
          onSave={(s) => {
            c.updateSettings(s);
            setShowSettings(false);
          }}
          onClose={() => setShowSettings(false)}
          onCalibrate={() => {
            setShowSettings(false);
            setShowCal(true);
          }}
          debugShown={showDebug}
          onToggleDebug={() => {
            setShowSettings(false);
            setShowDebug((v) => !v);
          }}
        />
      )}

      {showOnboarding && (
        <Onboarding
          settings={c.settings}
          chosen={wasOnboarded()}
          onSave={(s) => {
            c.updateSettings(s);
            markOnboarded();
            setShowOnboarding(false);
            setShowKeys(true);
          }}
          onSkip={(gearing) => {
            c.updateSettings({ ...c.settings, gearing });
            markOnboarded();
            setShowOnboarding(false);
            setShowKeys(true);
          }}
        />
      )}

      {showKeys && <KeysInfo physical={physical} onClose={() => setShowKeys(false)} />}

      {snack && (
        <div class="snack" role="status" onClick={() => setSnack(undefined)}>
          {snack}
        </div>
      )}

      {showCal && <CalibrationPanel controller={c} onClose={() => setShowCal(false)} />}
    </main>
  );
}

function DeviceButton(props: {
  label: string;
  status: ConnectionStatus;
  name?: string;
  onClick: () => void;
}) {
  return (
    <button
      class="device"
      title={`${props.name && props.status !== 'disconnected' ? `${props.name}: ` : ''}${STATUS_LABEL[props.status]}`}
      onClick={props.onClick}
    >
      <span class={`dot ${props.status}`} />
      {props.status === 'disconnected' ? `Connect ${props.label}` : props.label}
      {(props.status === 'connecting' || props.status === 'reconnecting') && (
        <small>{STATUS_LABEL[props.status]}</small>
      )}
    </button>
  );
}

function Tile(props: {
  label: string;
  value: string;
  sub?: string;
  /** The power to hold now, shown large beside the value */
  target?: { watts: number; easing: boolean };
  big?: boolean;
  /** Left out in the climb view */
  opt?: boolean;
  graph?: ComponentChildren;
}) {
  return (
    <div class={`tile${props.big ? ' big' : ''}${props.opt ? ' opt' : ''}`}>
      {props.graph}
      <div class="label">{props.label}</div>
      <div class="vrow">
        {/* 5: a clock past one hour is too wide for the normal size */}
        <div
          class={`value${props.value.length > 5 ? ' long' : props.value.length === 5 ? ' mid' : ''}`}
        >
          {props.value}
        </div>
        {props.target && (
          <div class="target">
            <div class="label">{props.target.easing ? 'Target W, easing in' : 'Target W'}</div>
            <div class="tval">{props.target.watts}</div>
          </div>
        )}
      </div>
      {props.sub && <div class="sub">{props.sub}</div>}
    </div>
  );
}

function DebugDrawer(props: { c: Controller; mock?: MockTrainer; onCalibrate: () => void }) {
  const { c, mock } = props;
  const live = c.state.snapshot();
  return (
    <aside class="debug">
      <h3>Debug (D to hide)</h3>
      <pre>
        {`real speed ${num(c.state.realSpeed() === undefined ? undefined : c.state.realSpeed()! * 3.6, 1)} km/h · k ${c.state.k.toFixed(3)} · ${c.settings.gearing} gears · mode ${c.settings.gearingMode}\n`}
        {`raw: power ${num(live.power)} W · cadence ${num(live.cadence)} rpm\n`}
        {`last command: ${c.lastSim ? JSON.stringify(c.lastSim) : dash}`}
      </pre>
      {mock && (
        <div class="row">
          <label>
            Mock cadence
            <input
              type="range"
              min="0"
              max="130"
              value={mock.cadence}
              onInput={(e) => (mock.cadence = e.currentTarget.valueAsNumber)}
            />
            {mock.cadence} rpm
          </label>
          <button onClick={() => mock.dropConnection()}>Drop trainer</button>
        </div>
      )}
      {c.settings.gearing !== 'physical' && (
        <div class="row">
          <button onClick={props.onCalibrate}>Calibration ride…</button>
        </div>
      )}
      <h4>Commands</h4>
      <pre>{c.commandLog.slice(-8).join('\n') || dash}</pre>
      <h4>Session log (also saved to the coach folder)</h4>
      <pre class="session-log">{c.sessionLog.slice(-30).join('\n') || dash}</pre>
      <h4>Reconnects</h4>
      <pre>{c.reconnectLog.slice(-8).join('\n') || dash}</pre>
    </aside>
  );
}
