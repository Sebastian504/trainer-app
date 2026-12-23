import type { ConnectionStatus } from '../types';
import { Emitter } from './emitter';
import { HR_MEASUREMENT, HR_SERVICE, parseHeartRate } from './hr';
import { ConnectError, type ConnectStage } from './errors';
import { findBluetoothDevice } from './restore';
import type { StrapLink } from './link';

export interface HrOptions {
  requestDevice?: () => Promise<BluetoothDevice>;
}

/** Optional heart-rate strap (FR-1.2). Never required for a ride. */
export class HrStrap implements StrapLink {
  status: ConnectionStatus = 'disconnected';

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
  private data = new Emitter<number>();
  private statuses = new Emitter<ConnectionStatus>();
  private logs = new Emitter<string>();

  constructor(private opts: HrOptions = {}) {}

  onData(cb: (bpm: number) => void) {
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
      stage = 'service';
      const service = await server.getPrimaryService(HR_SERVICE);
      stage = 'setup';
      const char = await service.getCharacteristic(HR_MEASUREMENT);
      this.teardown();
      const handler = () => char.value && this.data.emit(parseHeartRate(char.value));
      char.addEventListener('characteristicvaluechanged', handler);
      this.cleanup.push(() => char.removeEventListener('characteristicvaluechanged', handler));
      await char.startNotifications();
      this.setStatus('connected');
    } catch (e) {
      let found: string[] | undefined;
      if (stage === 'service' && server) {
        found = await server.getPrimaryServices().then(
          (all) => all.map((x) => x.uuid),
          () => undefined,
        );
      }
      this.logs.emit(`connect failed at ${stage}: ${e instanceof Error ? e.message : String(e)}`);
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

  private use(device: BluetoothDevice): void {
    this.device = device;
    device.addEventListener('gattserverdisconnected', () => {
      this.teardown();
      this.setStatus('disconnected');
    });
    this.logs.emit(`chosen "${device.name ?? '(no name)'}" id ${device.id}`);
  }

  private async pickDevice(): Promise<BluetoothDevice> {
    if (this.opts.requestDevice) return this.opts.requestDevice();
    if (!('bluetooth' in navigator)) throw new Error('Web Bluetooth is not available');
    const device = await navigator.bluetooth.requestDevice({
      filters: [{ services: [HR_SERVICE] }],
    });
    return device;
  }

  private teardown(): void {
    this.cleanup.forEach((f) => f());
    this.cleanup = [];
  }

  private setStatus(s: ConnectionStatus): void {
    if (this.status === s) return;
    this.status = s;
    this.statuses.emit(s);
  }
}
