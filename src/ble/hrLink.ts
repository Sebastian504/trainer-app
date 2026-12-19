import type { ConnectionStatus } from '../types';
import { Emitter } from './emitter';
import { HR_MEASUREMENT, HR_SERVICE, parseHeartRate } from './hr';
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
  private data = new Emitter<number>();
  private statuses = new Emitter<ConnectionStatus>();

  constructor(private opts: HrOptions = {}) {}

  onData(cb: (bpm: number) => void) {
    return this.data.on(cb);
  }
  onStatus(cb: (s: ConnectionStatus) => void) {
    return this.statuses.on(cb);
  }

  async connect(): Promise<void> {
    this.setStatus('connecting');
    try {
      if (!this.device) {
        this.device = await this.pickDevice();
        this.device.addEventListener('gattserverdisconnected', () => {
          this.teardown();
          this.setStatus('disconnected');
        });
      }
      const gatt = this.device.gatt;
      if (!gatt) throw new Error('Device has no GATT server');
      const server = await gatt.connect();
      const service = await server.getPrimaryService(HR_SERVICE);
      const char = await service.getCharacteristic(HR_MEASUREMENT);
      this.teardown();
      const handler = () => char.value && this.data.emit(parseHeartRate(char.value));
      char.addEventListener('characteristicvaluechanged', handler);
      this.cleanup.push(() => char.removeEventListener('characteristicvaluechanged', handler));
      await char.startNotifications();
      this.setStatus('connected');
    } catch (e) {
      this.teardown();
      this.device?.gatt?.disconnect();
      this.setStatus('disconnected');
      throw e;
    }
  }

  disconnect(): void {
    this.device?.gatt?.disconnect();
    this.teardown();
    this.setStatus('disconnected');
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
