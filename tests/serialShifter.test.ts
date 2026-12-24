import { describe, expect, it } from 'vitest';
import { MockShifter } from '../src/ble/mock';
import { parseShifts, SerialShifter } from '../src/ble/serialShifter';
import { Controller } from '../src/controller';
import { MockTrainer } from '../src/ble/mock';
import { MemoryStore } from '../src/storage';
import { DEFAULT_SETTINGS } from '../src/types';

function fakePort() {
  let push!: (b: Uint8Array) => void;
  let end!: () => void;
  const readable = new ReadableStream<Uint8Array>({
    start(c) {
      push = (b) => c.enqueue(b);
      end = () => c.close();
    },
  });
  const port = {
    readable,
    open: async () => undefined,
    close: async () => undefined,
    getInfo: () => ({}),
  } as unknown as SerialPort;
  return { port, push, end };
}

const bytes = (s: string) => new TextEncoder().encode(s);
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('parseShifts', () => {
  it('maps + and - and ignores everything else', () => {
    expect(parseShifts(bytes('+-\r\n+x'))).toEqual([1, -1, 1]);
  });
});

describe('SerialShifter', () => {
  it('emits a shift per character and reports an unplug', async () => {
    const { port, push, end } = fakePort();
    const s = new SerialShifter({ requestPort: async () => port });
    const got: number[] = [];
    const statuses: string[] = [];
    s.onShift((d) => got.push(d));
    s.onStatus((st) => statuses.push(st));
    await s.connect();
    push(bytes('+'));
    push(bytes('-+'));
    await tick();
    expect(got).toEqual([1, -1, 1]);
    end();
    await tick();
    await tick();
    expect(statuses).toEqual(['connecting', 'connected', 'disconnected']);
  });
});

describe('Controller with a shifter', () => {
  it('shifts on button presses and stays disconnected after an unplug', async () => {
    const shifter = new MockShifter();
    const c = new Controller({
      settings: { ...DEFAULT_SETTINGS },
      store: new MemoryStore(),
      createTrainer: async () => new MockTrainer(),
      createStrap: async () => {
        throw new Error('no strap');
      },
      createShifter: async () => shifter,
    });
    expect(c.hasShifter).toBe(true);
    await c.connect('shifter');
    shifter.press(1);
    shifter.press(1);
    shifter.press(-1);
    expect(c.state.gear).toBe(13);
    expect(c.status.shifter).toBe('connected');
    shifter.unplug();
    expect(c.status.shifter).toBe('disconnected');
    c.dispose();
  });
});
