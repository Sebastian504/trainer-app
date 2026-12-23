import type { EncodedSim, InclinationRange } from '../gearing';
import type { BikeData, ConnectionStatus } from '../types';
import { Emitter } from './emitter';
import {
  CHAR,
  ControlError,
  ControlQueue,
  DEVICE_INFO_SERVICE,
  FTMS_SERVICE,
  INFO_CHAR,
  OP,
  buildSimulationCommand,
  buildTargetPowerCommand,
  parsePowerRange,
  supportsTargetPower,
  parseControlResponse,
  parseIndoorBikeData,
  parseInclinationRange,
  supportsSimulation,
} from './ftms';
import { ConnectError, type ConnectStage } from './errors';
import { findBluetoothDevice } from './restore';
import type { TrainerLink } from './link';
import type { DeviceInfo } from '../trainerProfile';

const DEFAULT_RANGE: InclinationRange = { minPct: -10, maxPct: 20 };
const hex = (v: DataView) =>
  Array.from(new Uint8Array(v.buffer, v.byteOffset, v.byteLength), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join(' ');

export interface FtmsOptions {
  /** Override for tests; defaults to the browser chooser filtered on the FTMS service. */
  requestDevice?: () => Promise<BluetoothDevice>;
}

/**
 * Real trainer over Web Bluetooth FTMS (FR-1.1, FR-2). The first connect() opens the browser's
 * device chooser, so it must run from a user gesture. Later connect() calls reuse the chosen
 * device, which is how the controller reconnects after a drop.
 */
export class FtmsTrainer implements TrainerLink {
  status: ConnectionStatus = 'disconnected';
  inclinationRange: InclinationRange = DEFAULT_RANGE;
  supportsTargetPower?: boolean;
  powerRange?: { min: number; max: number };
  deviceInfo?: DeviceInfo;

  private device?: BluetoothDevice;

  get deviceName(): string | undefined {
    return this.device?.name || undefined;
  }
  private cleanup: (() => void)[] = [];

  get deviceId(): string | undefined {
    return this.device?.id;
  }

  async restore(id: string): Promise<boolean> {
    const device = await findBluetoothDevice(id);
    if (device) this.use(device);
    return !!device;
  }
  private queue?: ControlQueue;
  private data = new Emitter<BikeData>();
  private statuses = new Emitter<ConnectionStatus>();
  private logs = new Emitter<string>();

  constructor(private opts: FtmsOptions = {}) {}

  onData(cb: (d: BikeData) => void) {
    return this.data.on(cb);
  }
  onStatus(cb: (s: ConnectionStatus) => void) {
    return this.statuses.on(cb);
  }
  onLog(cb: (line: string) => void) {
    return this.logs.on(cb);
  }

  async connect(): Promise<void> {
    this.setStatus('connecting');
    let stage: ConnectStage = 'gatt';
    let server: BluetoothRemoteGATTServer | undefined;
    try {
      if (!this.device) {
        this.use(await this.pickDevice());
      }
      const gatt = this.device?.gatt;
      if (!gatt) throw new Error('Device has no GATT server');
      server = await gatt.connect();
      this.log('GATT connected');
      stage = 'service';
      const service = await server.getPrimaryService(FTMS_SERVICE);
      stage = 'setup';
      await this.setup(service);
      await this.readDeviceInfo(server);
      this.setStatus('connected');
    } catch (e) {
      const found = stage === 'service' ? await listServices(server) : undefined;
      this.log(
        `connect failed at ${stage}: ${errText(e)}${found ? ` (services: ${found.join(', ') || 'none'})` : ''}`,
      );
      this.teardown();
      this.device?.gatt?.disconnect();
      this.setStatus('disconnected');
      throw e instanceof ConnectError || (stage === 'gatt' && !this.device)
        ? e
        : new ConnectError(stage, e, found);
    }
  }

  disconnect(): void {
    this.device?.gatt?.disconnect();
    this.teardown();
    this.setStatus('disconnected');
  }

  async setSimulation(sim: EncodedSim): Promise<void> {
    const q = this.queue;
    if (!q || this.status !== 'connected') throw new Error('Trainer not connected');
    const cmd = buildSimulationCommand(sim);
    try {
      await q.send(cmd);
    } catch (e) {
      // Control can be lost (e.g. the trainer was reset): take it back once and retry
      if (e instanceof ControlError && e.result === 0x05) {
        await this.takeControl(q);
        await q.send(cmd);
      } else throw e;
    }
  }

  async setTargetPower(watts: number): Promise<void> {
    const q = this.queue;
    if (!q || this.status !== 'connected') throw new Error('Trainer not connected');
    const cmd = buildTargetPowerCommand(watts);
    try {
      await q.send(cmd);
    } catch (e) {
      if (e instanceof ControlError && e.result === 0x05) {
        await this.takeControl(q);
        await q.send(cmd);
      } else throw e;
    }
  }

  private use(device: BluetoothDevice): void {
    this.device = device;
    device.addEventListener('gattserverdisconnected', () => this.onDropped());
    this.log(`chosen "${device.name ?? '(no name)'}" id ${device.id}`);
    this.log(`browser ${navigator.userAgent}`);
  }

  private async pickDevice(): Promise<BluetoothDevice> {
    if (this.opts.requestDevice) return this.opts.requestDevice();
    if (!('bluetooth' in navigator)) throw new Error('Web Bluetooth is not available');
    const device = await navigator.bluetooth.requestDevice({
      filters: [{ services: [FTMS_SERVICE] }],
      optionalServices: [DEVICE_INFO_SERVICE],
    });
    return device;
  }

  /** FR-26.1: who made it and what it runs. Everything works without it. */
  private async readDeviceInfo(server: BluetoothRemoteGATTServer): Promise<void> {
    const info: DeviceInfo = {};
    try {
      const service = await server.getPrimaryService(DEVICE_INFO_SERVICE);
      for (const [key, id] of Object.entries(INFO_CHAR) as [keyof DeviceInfo, number][]) {
        try {
          const value = await (await service.getCharacteristic(id)).readValue();
          const text = new TextDecoder().decode(value).replaceAll('\0', '').trim();
          if (text) info[key] = text;
        } catch {
          // not every trainer has every value
        }
      }
    } catch (e) {
      this.log(`device information unavailable: ${errText(e)}`);
    }
    this.deviceInfo = info;
    const found = Object.values(info);
    if (found.length) this.log(`device ${found.join(', ')}`);
  }

  private onDropped(): void {
    this.teardown();
    this.log('disconnected');
    this.setStatus('disconnected');
  }

  private async setup(service: BluetoothRemoteGATTService): Promise<void> {
    this.teardown();
    const get = (id: number) => service.getCharacteristic(id);

    // FR-2.1: read feature and inclination range, subscribe to the three notifying characteristics
    try {
      const feature = await (await get(CHAR.feature)).readValue();
      if (!supportsSimulation(feature)) this.log('WARNING: trainer does not advertise simulation');
      this.supportsTargetPower = supportsTargetPower(feature);
      this.log(`target power ${this.supportsTargetPower ? 'supported' : 'not supported'}`);
    } catch (e) {
      this.log(`feature read failed: ${errText(e)}`);
    }
    try {
      const range = parseInclinationRange(await (await get(CHAR.inclinationRange)).readValue());
      if (range.maxPct > range.minPct) this.inclinationRange = range;
      this.log(`inclination range ${range.minPct}% to ${range.maxPct}%`);
    } catch (e) {
      this.log(`inclination range unavailable, using default: ${errText(e)}`);
    }

    try {
      this.powerRange = parsePowerRange(await (await get(CHAR.powerRange)).readValue());
      this.log(`power range ${this.powerRange.min} W to ${this.powerRange.max} W`);
    } catch (e) {
      this.powerRange = undefined;
      this.log(`power range unavailable: ${errText(e)}`);
    }

    const bike = await get(CHAR.indoorBikeData);
    this.listen(bike, (v) => this.data.emit(parseIndoorBikeData(v)));
    await bike.startNotifications();

    const status = await get(CHAR.status);
    this.listen(status, (v) => this.log(`status ${hex(v)}`));
    await status.startNotifications();

    const cp = await get(CHAR.controlPoint);
    const queue = new ControlQueue(async (bytes) => {
      this.log(`→ ${hex(new DataView(bytes.buffer))}`);
      await cp.writeValueWithResponse(bytes as BufferSource);
    });
    this.listen(cp, (v) => {
      this.log(`← ${hex(v)}`);
      const r = parseControlResponse(v);
      if (r) queue.handleResponse(r);
    });
    await cp.startNotifications(); // indications
    this.queue = queue;

    await this.takeControl(queue);
  }

  /** FR-2.2: Request Control, then Start or Resume. */
  private async takeControl(queue: ControlQueue): Promise<void> {
    try {
      await queue.send(new Uint8Array([OP.requestControl]));
    } catch (e) {
      if (e instanceof ControlError)
        throw new Error(`Trainer refused control (${e.message})`, { cause: e });
      throw e;
    }
    await queue.send(new Uint8Array([OP.start]));
  }

  private listen(char: BluetoothRemoteGATTCharacteristic, fn: (v: DataView) => void): void {
    const handler = () => char.value && fn(char.value);
    char.addEventListener('characteristicvaluechanged', handler);
    this.cleanup.push(() => char.removeEventListener('characteristicvaluechanged', handler));
  }

  private teardown(): void {
    this.cleanup.forEach((f) => f());
    this.cleanup = [];
    this.queue?.reset(new Error('Trainer disconnected'));
    this.queue = undefined;
  }

  private setStatus(s: ConnectionStatus): void {
    if (this.status === s) return;
    this.status = s;
    this.statuses.emit(s);
  }

  private log(line: string): void {
    this.logs.emit(line);
  }
}

/** Service UUIDs the device exposes to us; empty when the browser hides them or the read fails. */
async function listServices(server?: BluetoothRemoteGATTServer): Promise<string[] | undefined> {
  try {
    return server ? (await server.getPrimaryServices()).map((x) => x.uuid) : undefined;
  } catch {
    return undefined;
  }
}

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
