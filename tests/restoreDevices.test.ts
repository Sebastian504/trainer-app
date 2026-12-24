import { describe, expect, it } from 'vitest';
import { MockTrainer } from '../src/ble/mock';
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

class RememberedTrainer extends MockTrainer {
  readonly deviceId = 'kickr';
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

function setup(trainer: () => MockTrainer, remembered = rememberedDevices(storage())) {
  const c = new Controller({
    settings: { ...DEFAULT_SETTINGS },
    store: new MemoryStore(),
    createTrainer: async () => trainer(),
    createStrap: async () => {
      throw new Error('no strap');
    },
    remembered,
  });
  return { c, remembered };
}

describe('devices of last time', () => {
  it('are remembered on connect and forgotten on disconnect', async () => {
    const { c, remembered } = setup(() => new RememberedTrainer());
    await c.connect('trainer');
    expect(remembered.get('trainer')).toBe('kickr');
    c.disconnect('trainer');
    expect(remembered.get('trainer')).toBeUndefined();
    c.dispose();
  });

  it('connect again at start', async () => {
    const { c, remembered } = setup(() => new RememberedTrainer());
    remembered.set('trainer', 'kickr');
    await c.restoreDevices();
    expect(c.status.trainer).toBe('connected');
    c.dispose();
  });

  it.each([
    ['the browser no longer offers it', false, false],
    ['it does not answer', true, true],
  ])('stay quiet when %s', async (_, found, fails) => {
    const { c, remembered } = setup(() => new RememberedTrainer(found, fails));
    remembered.set('trainer', 'kickr');
    await c.restoreDevices();
    expect(c.status.trainer).toBe('disconnected');
    expect(c.errorList).toEqual([]);
    expect(remembered.get('trainer')).toBe('kickr');
    c.dispose();
  });
});
