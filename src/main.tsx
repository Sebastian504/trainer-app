import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import type { ShifterLink, StrapLink, TrainerLink } from './ble/link';
import type { MockTrainer } from './ble/mock';
import { FtmsTrainer } from './ble/ftmsLink';
import { HrStrap } from './ble/hrLink';
import { SerialShifter } from './ble/serialShifter';
import { hasWebSerial } from './ble/support';
import { CoachSync } from './coachSync';
import { Controller } from './controller';
import { downloadFit } from './download';
import { loadSettings } from './settings';
import { RouteLibrary } from './routeLibrary';
import { IdbStore } from './storage';
import { WorkoutLibrary } from './workoutLibrary';
import skill from '../skills/trainer-coach-folder/SKILL.md?raw';
import { App } from './ui/App';
import './ui/styles.css';

const mock = new URLSearchParams(location.search).has('mock');
let mockTrainer: MockTrainer | undefined;

async function createTrainer(): Promise<TrainerLink> {
  if (!mock) return new FtmsTrainer();
  const { MockTrainer } = await import('./ble/mock');
  mockTrainer ??= new MockTrainer({ cadenceNoise: 2, sawtooth: { periodS: 20, amplitude: 0.3 } });
  return mockTrainer;
}

async function createStrap(): Promise<StrapLink> {
  if (!mock) return new HrStrap();
  const { MockStrap } = await import('./ble/mock');
  return new MockStrap({ bpm: 142 });
}

let mockShifter: import('./ble/mock').MockShifter | undefined;
async function createShifter(): Promise<ShifterLink> {
  if (!mock) return new SerialShifter();
  const { MockShifter } = await import('./ble/mock');
  mockShifter ??= new MockShifter();
  return mockShifter;
}

const controller: Controller = new Controller({
  settings: loadSettings(),
  store: new IdbStore(),
  createTrainer,
  createStrap,
  createShifter: mock || hasWebSerial() ? createShifter : undefined,
  download: downloadFit,
  onRideSaved: (ride) => sync.onRideSaved(ride),
});

const sync: CoachSync = new CoachSync({
  workouts: new WorkoutLibrary(),
  routes: new RouteLibrary(),
  getSettings: () => controller.settings,
  getHistory: () => controller.history(),
  skill,
});
void sync.init();

// Apply an app update as soon as no ride is on: the page reloads once, so a launch
// after a deploy ends up on the new version without a second restart.
const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    const apply = () => {
      if (controller.recorder.status === 'idle') void updateSW(true);
      else setTimeout(apply, 5000);
    };
    apply();
  },
});
// For tests in a real browser: the page's private file system stands in for the folder picker
if (mock) Object.assign(window, { __trainer: { controller, sync } });

render(
  <App
    controller={controller}
    getMock={() => (mock ? mockTrainer : undefined)}
    mock={mock}
    sync={sync}
  />,
  document.getElementById('app')!,
);
