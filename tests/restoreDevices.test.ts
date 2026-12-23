import { describe, expect, it } from 'vitest';
import { MockShifter, MockTrainer } from '../src/ble/mock';
import { SerialShifter } from '../src/ble/serialShifter';
import { Controller } from '../src/controller';
import { rememberedDevices } from '../src/rememberedDevices';
import { MemoryStore } from '../src/storage';
import { DEFAULT_SETTINGS } from '../src/types';

function storage() {
  const items = new Map<string, string>();
  return {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
  };
}

class RememberedShifter extends MockShifter {
  readonly deviceId = 'board';
  constructor(
    private found = true,
    private fails = false,
  ) {
    super();
  }
  async restore(id: string) {
    return this.found && id === this.deviceId;
  }
  override async connect() {
    if (this.fails) throw new Error('switched off');
    await super.connect();
  }
}

function setup(shifter: () => MockShifter, remembered = rememberedDevices(storage())) {
  const c = new Controller({
    settings: { ...DEFAULT_SETTINGS },
    store: new MemoryStore(),
    createTrainer: async () => new MockTrainer(),
    createStrap: async () => {
      throw new Error('no strap');
    },
    createShifter: async () => shifter(),
    remembered,
  });
  return { c, remembered };
}

describe('devices of last time', () => {
  it('are remembered on connect and forgotten on disconnect', async () => {
    const { c, remembered } = setup(() => new RememberedShifter());
    await c.connect('shifter');
    expect(remembered.get('shifter')).toBe('board');
    c.disconnect('shifter');
    expect(remembered.get('shifter')).toBeUndefined();
    c.dispose();
  });

  it('connect again at start', async () => {
    const { c, remembered } = setup(() => new RememberedShifter());
    remembered.set('shifter', 'board');
    await c.restoreDevices();
    expect(c.status.shifter).toBe('connected');
    c.dispose();
  });

  it.each([
    ['the browser no longer offers it', false, false],
    ['it does not answer', true, true],
  ])('stay quiet when %s', async (_, found, fails) => {
    const { c, remembered } = setup(() => new RememberedShifter(found, fails));
    remembered.set('shifter', 'board');
    await c.restoreDevices();
    expect(c.status.shifter).toBe('disconnected');
    expect(c.errorList).toEqual([]);
    expect(remembered.get('shifter')).toBe('board');
    c.dispose();
  });
});

describe('SerialShifter after a replug', () => {
  it('opens the new port object of the same board', async () => {
    const opened: string[] = [];
    const port = (name: string) =>
      ({
        open: async () => void opened.push(name),
        close: async () => undefined,
        getInfo: () => ({ usbVendorId: 0x1a86, usbProductId: 0x7523 }),
      }) as unknown as SerialPort;
    let permitted = [port('first')];
    const s = new SerialShifter({
      requestPort: async () => permitted[0] as SerialPort,
      getPorts: async () => permitted,
    });
    await s.connect();
    s.disconnect();
    permitted = [port('second')];
    await s.connect();
    expect(opened).toEqual(['first', 'second']);
    expect(s.deviceId).toBe('6790:29987');
  });
});
