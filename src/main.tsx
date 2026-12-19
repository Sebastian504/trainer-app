import { render } from 'preact';
import type { StrapLink, TrainerLink } from './ble/link';
import type { MockTrainer } from './ble/mock';
import { Controller } from './controller';
import { loadSettings } from './settings';
import { IdbStore } from './storage';
import { App } from './ui/App';
import './ui/styles.css';

const mock = new URLSearchParams(location.search).has('mock');
let mockTrainer: MockTrainer | undefined;

async function createTrainer(): Promise<TrainerLink> {
  if (!mock) {
    throw new Error('The Bluetooth FTMS link is not written yet. Open the page with ?mock.');
  }
  const { MockTrainer } = await import('./ble/mock');
  mockTrainer ??= new MockTrainer({ cadenceNoise: 2 });
  return mockTrainer;
}

async function createStrap(): Promise<StrapLink> {
  if (!mock) {
    throw new Error('The Bluetooth heart-rate link is not written yet. Open the page with ?mock.');
  }
  const { MockStrap } = await import('./ble/mock');
  return new MockStrap({ bpm: 142 });
}

const controller = new Controller({
  settings: loadSettings(),
  store: new IdbStore(),
  createTrainer,
  createStrap,
});

render(
  <App controller={controller} getMock={() => (mock ? mockTrainer : undefined)} mock={mock} />,
  document.getElementById('app')!,
);
