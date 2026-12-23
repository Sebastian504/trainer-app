import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ControlQueue,
  buildSimulationCommand,
  parseControlResponse,
  parseInclinationRange,
  supportsSimulation,
} from '../src/ble/ftms';
import { FtmsTrainer } from '../src/ble/ftmsLink';
import { HrStrap } from '../src/ble/hrLink';
import { encodeIndoorBikeData } from '../src/ble/mock';

const dv = (...b: number[]) => new DataView(new Uint8Array(b).buffer);

describe('FTMS protocol helpers', () => {
  it('builds Set Indoor Bike Simulation Parameters', () => {
    const b = buildSimulationCommand({ windSpeed: 0, gradient: 550, crr: 40, cw: 19 });
    expect(Array.from(b)).toEqual([0x11, 0, 0, 0x26, 0x02, 40, 19]);
    const neg = buildSimulationCommand({ windSpeed: 0, gradient: -250, crr: 40, cw: 19 });
    expect(Array.from(neg.slice(3, 5))).toEqual([0x06, 0xff]);
  });
  it('parses the inclination range', () => {
    // -10.0 %, +20.0 %, step 0.5 %
    expect(parseInclinationRange(dv(0x9c, 0xff, 0xc8, 0x00, 0x05, 0x00))).toEqual({
      minPct: -10,
      maxPct: 20,
    });
  });
  it('reads the range in 0.1 % steps, as the Decathlon RCR sends 0 to 27 %', () => {
    expect(parseInclinationRange(dv(0x00, 0x00, 0x0e, 0x01, 0x01, 0x00))).toEqual({
      minPct: 0,
      maxPct: 27,
    });
  });
  it('reads the simulation bit of the feature field', () => {
    expect(supportsSimulation(dv(0, 0, 0, 0, 0x00, 0x20, 0, 0))).toBe(true);
    expect(supportsSimulation(dv(0, 0, 0, 0, 0x00, 0x00, 0, 0))).toBe(false);
  });
  it('parses control responses', () => {
    expect(parseControlResponse(dv(0x80, 0x11, 0x01))).toEqual({ requestOp: 0x11, result: 1 });
    expect(parseControlResponse(dv(0x42, 0x11, 0x01))).toBeUndefined();
  });
});

describe('ControlQueue', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const sim = (g: number) => buildSimulationCommand({ windSpeed: 0, gradient: g, crr: 40, cw: 19 });

  it('writes one command at a time, waiting for each response', async () => {
    const written: number[][] = [];
    const q = new ControlQueue(async (b) => void written.push(Array.from(b)));
    const a = q.send(new Uint8Array([0x00]));
    const b = q.send(new Uint8Array([0x07]));
    await vi.advanceTimersByTimeAsync(0);
    expect(written).toHaveLength(1);
    q.handleResponse({ requestOp: 0x00, result: 1 });
    await expect(a).resolves.toBe('ok');
    await vi.advanceTimersByTimeAsync(0);
    expect(written).toHaveLength(2);
    q.handleResponse({ requestOp: 0x07, result: 1 });
    await expect(b).resolves.toBe('ok');
  });

  it('drops a waiting simulation command when a newer one arrives', async () => {
    const written: number[][] = [];
    const q = new ControlQueue(async (b) => void written.push(Array.from(b)));
    const first = q.send(sim(100));
    const stale = q.send(sim(200));
    const latest = q.send(sim(300));
    await vi.advanceTimersByTimeAsync(0);
    await expect(stale).resolves.toBe('dropped');
    q.handleResponse({ requestOp: 0x11, result: 1 });
    await first;
    await vi.advanceTimersByTimeAsync(0);
    q.handleResponse({ requestOp: 0x11, result: 1 });
    await expect(latest).resolves.toBe('ok');
    expect(written.map((w) => w[3])).toEqual([100 & 0xff, 300 & 0xff]);
  });

  it('rejects on failure codes and on a 2 s timeout, then carries on', async () => {
    const q = new ControlQueue(async () => {});
    const failed = q.send(sim(1));
    const failedCheck = expect(failed).rejects.toThrow(/invalid parameter/);
    await vi.advanceTimersByTimeAsync(0);
    q.handleResponse({ requestOp: 0x11, result: 3 });
    await failedCheck;

    const slow = q.send(new Uint8Array([0x00]));
    const slowCheck = expect(slow).rejects.toThrow(/timed out/);
    await vi.advanceTimersByTimeAsync(2100);
    await slowCheck;

    const next = q.send(new Uint8Array([0x07]));
    await vi.advanceTimersByTimeAsync(0);
    q.handleResponse({ requestOp: 0x07, result: 1 });
    await expect(next).resolves.toBe('ok');
  });
});

// ---- fake GATT device ----

class FakeChar extends EventTarget {
  value?: DataView;
  writes: number[][] = [];
  constructor(
    private read?: DataView,
    private onWrite?: (bytes: number[], self: FakeChar) => void,
  ) {
    super();
  }
  async readValue() {
    if (!this.read) throw new Error('not readable');
    return this.read;
  }
  async startNotifications() {
    return this;
  }
  async writeValueWithResponse(b: Uint8Array) {
    const bytes = Array.from(b);
    this.writes.push(bytes);
    this.onWrite?.(bytes, this);
  }
  emit(bytes: Uint8Array | number[]) {
    this.value = new DataView(new Uint8Array(bytes).buffer);
    this.dispatchEvent(new Event('characteristicvaluechanged'));
  }
}

function fakeTrainerDevice(opts: { refuse?: boolean; notPermittedOnce?: boolean } = {}) {
  let notPermitted = opts.notPermittedOnce ?? false;
  const bike = new FakeChar();
  const cp = new FakeChar(undefined, (bytes, self) => {
    const op = bytes[0]!;
    let result = 1;
    if (op === 0x00 && opts.refuse) result = 4;
    if (op === 0x11 && notPermitted) {
      notPermitted = false;
      result = 5;
    }
    queueMicrotask(() => self.emit([0x80, op, result]));
  });
  const chars: Record<number, FakeChar> = {
    0x2acc: new FakeChar(dv(0, 0, 0, 0, 0x00, 0x20, 0, 0)),
    0x2ad5: new FakeChar(dv(0x9c, 0xff, 0xc8, 0x00, 0x05, 0x00)),
    0x2ad2: bike,
    0x2ada: new FakeChar(),
    0x2ad9: cp,
  };
  const target = new EventTarget();
  let connects = 0;
  const gatt = {
    connect: async () => {
      connects++;
      return {
        getPrimaryService: async () => ({ getCharacteristic: async (id: number) => chars[id] }),
      };
    },
    disconnect: () => target.dispatchEvent(new Event('gattserverdisconnected')),
  };
  const device = Object.assign(target, { gatt }) as unknown as BluetoothDevice;
  return { device, bike, cp, connects: () => connects };
}

describe('FtmsTrainer', () => {
  it('connects, takes control, reads the range and streams bike data', async () => {
    const f = fakeTrainerDevice();
    const t = new FtmsTrainer({ requestDevice: async () => f.device });
    const statuses: string[] = [];
    t.onStatus((s) => statuses.push(s));
    const data: unknown[] = [];
    t.onData((d) => data.push(d));
    await t.connect();
    expect(statuses).toEqual(['connecting', 'connected']);
    expect(t.inclinationRange).toEqual({ minPct: -10, maxPct: 20 });
    expect(f.cp.writes).toEqual([[0x00], [0x07]]);
    f.bike.emit(encodeIndoorBikeData({ speedMps: 10, cadenceRpm: 90, powerW: 200 }));
    expect(data[0]).toMatchObject({ cadenceRpm: 90, powerW: 200 });
  });

  it('sends simulation commands and waits for the response', async () => {
    const f = fakeTrainerDevice();
    const t = new FtmsTrainer({ requestDevice: async () => f.device });
    await t.connect();
    await t.setSimulation({ windSpeed: 0, gradient: 550, crr: 40, cw: 19 });
    expect(f.cp.writes.at(-1)).toEqual([0x11, 0, 0, 0x26, 0x02, 40, 19]);
  });

  it('shows a clear error when the trainer refuses control', async () => {
    const f = fakeTrainerDevice({ refuse: true });
    const t = new FtmsTrainer({ requestDevice: async () => f.device });
    await expect(t.connect()).rejects.toThrow(/refused control.*operation failed/);
    expect(t.status).toBe('disconnected');
  });

  it('says in which stage a connect failed and keeps the original error', async () => {
    const f = fakeTrainerDevice();
    (f.device.gatt as unknown as { connect: () => Promise<never> }).connect = async () => {
      throw Object.assign(new Error('Connection attempt failed.'), { name: 'NetworkError' });
    };
    const t = new FtmsTrainer({ requestDevice: async () => f.device });
    const logs: string[] = [];
    t.onLog((l) => logs.push(l));
    const err = await t.connect().catch((e: unknown) => e);
    expect(err).toMatchObject({ stage: 'gatt', name: 'NetworkError' });
    expect(logs.join('\n')).toMatch(/connect failed at gatt/);
  });

  it('takes control back once if a command is "not permitted"', async () => {
    const f = fakeTrainerDevice({ notPermittedOnce: true });
    const t = new FtmsTrainer({ requestDevice: async () => f.device });
    await t.connect();
    await t.setSimulation({ windSpeed: 0, gradient: 0, crr: 40, cw: 19 });
    expect(f.cp.writes.map((w) => w[0])).toEqual([0x00, 0x07, 0x11, 0x00, 0x07, 0x11]);
  });

  it('reports a drop and reconnects to the same device without the chooser', async () => {
    const f = fakeTrainerDevice();
    const pick = vi.fn(async () => f.device);
    const t = new FtmsTrainer({ requestDevice: pick });
    await t.connect();
    f.device.gatt!.disconnect();
    expect(t.status).toBe('disconnected');
    await t.connect();
    expect(t.status).toBe('connected');
    expect(pick).toHaveBeenCalledTimes(1);
    expect(f.connects()).toBe(2);
    expect(f.cp.writes.map((w) => w[0])).toEqual([0x00, 0x07, 0x00, 0x07]);
  });
});

describe('HrStrap', () => {
  it('streams heart rate and survives a drop', async () => {
    const hr = new FakeChar();
    const target = new EventTarget();
    const device = Object.assign(target, {
      gatt: {
        connect: async () => ({
          getPrimaryService: async () => ({ getCharacteristic: async () => hr }),
        }),
        disconnect: () => target.dispatchEvent(new Event('gattserverdisconnected')),
      },
    }) as unknown as BluetoothDevice;
    const s = new HrStrap({ requestDevice: async () => device });
    const got: number[] = [];
    s.onData((b) => got.push(b));
    await s.connect();
    hr.emit([0x00, 141]);
    hr.emit([0x01, 0x2c, 0x01]);
    expect(got).toEqual([141, 300]);
    device.gatt!.disconnect();
    expect(s.status).toBe('disconnected');
    await s.connect();
    hr.emit([0x00, 150]);
    expect(got).toEqual([141, 300, 150]);
  });
});
