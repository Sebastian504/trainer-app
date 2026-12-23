import type { ConnectionStatus } from '../types';
import { Emitter } from './emitter';
import type { ShifterLink } from './link';
import { serialPortId } from './restore';

/** Baud rate the shifter sketch uses (hardware/shifter/shifter.ino) */
export const SHIFTER_BAUD = 115200;
const HARDER = 0x2b; // '+'
const EASIER = 0x2d; // '-'

/** Turns bytes from the shifter into shifts: '+' is one gear harder, '-' one easier, all else is ignored. */
export function parseShifts(bytes: Uint8Array): (1 | -1)[] {
  const out: (1 | -1)[] = [];
  for (const b of bytes) {
    if (b === HARDER) out.push(1);
    else if (b === EASIER) out.push(-1);
  }
  return out;
}

export interface SerialShifterOptions {
  requestPort?: () => Promise<SerialPort>;
  /** Override for tests; defaults to the ports the browser already permits */
  getPorts?: () => Promise<SerialPort[]>;
}

/**
 * Two handlebar buttons on a microcontroller, read over USB serial (Web Serial).
 * Unlike key presses, this works while another window has focus. Optional, never required for a ride.
 */
export class SerialShifter implements ShifterLink {
  status: ConnectionStatus = 'disconnected';

  private port?: SerialPort;
  private reader?: ReadableStreamDefaultReader<Uint8Array>;
  private closing = false;
  private shifts = new Emitter<1 | -1>();
  private statuses = new Emitter<ConnectionStatus>();

  constructor(private opts: SerialShifterOptions = {}) {}

  get deviceName(): string | undefined {
    const info = this.port?.getInfo?.();
    return info?.usbVendorId !== undefined
      ? 'USB shifter'
      : this.port
        ? 'Serial shifter'
        : undefined;
  }

  get deviceId(): string | undefined {
    return this.port && serialPortId(this.port);
  }

  async restore(id: string): Promise<boolean> {
    const port = await this.permittedPort(id);
    if (port) this.port = port;
    return !!port;
  }

  onShift(cb: (delta: 1 | -1) => void) {
    return this.shifts.on(cb);
  }
  onStatus(cb: (s: ConnectionStatus) => void) {
    return this.statuses.on(cb);
  }

  async connect(): Promise<void> {
    this.setStatus('connecting');
    try {
      // after a replug the browser hands out a new port object, and the old one stays dead
      const id = this.deviceId;
      if (id) this.port = (await this.permittedPort(id)) ?? this.port;
      this.port ??= await this.pickPort();
      this.closing = false;
      await this.port.open({ baudRate: SHIFTER_BAUD });
      this.setStatus('connected');
      void this.readLoop(this.port);
    } catch (e) {
      this.setStatus('disconnected');
      throw e;
    }
  }

  disconnect(): void {
    this.closing = true;
    void this.reader?.cancel().catch(() => undefined);
    this.setStatus('disconnected');
  }

  private async permittedPort(id: string): Promise<SerialPort | undefined> {
    const getPorts =
      this.opts.getPorts ??
      (typeof navigator !== 'undefined' && navigator.serial?.getPorts
        ? () => navigator.serial.getPorts()
        : undefined);
    return (await getPorts?.())?.find((p) => serialPortId(p) === id);
  }

  private async pickPort(): Promise<SerialPort> {
    if (this.opts.requestPort) return this.opts.requestPort();
    if (!('serial' in navigator)) throw new Error('Web Serial is not available');
    return navigator.serial.requestPort();
  }

  private async readLoop(port: SerialPort): Promise<void> {
    try {
      const readable = port.readable;
      if (readable && !this.closing) {
        this.reader = readable.getReader();
        try {
          for (;;) {
            const { value, done } = await this.reader.read();
            if (done) break;
            if (value) for (const d of parseShifts(value)) this.shifts.emit(d);
          }
        } finally {
          this.reader.releaseLock();
        }
      }
    } catch {
      // unplugged or errored: fall through to close
    }
    try {
      await port.close();
    } catch {
      // already closed
    }
    // An unplug while connected is reported so the controller can retry; a user disconnect is not
    this.setStatus('disconnected');
  }

  private setStatus(s: ConnectionStatus): void {
    if (this.status === s) return;
    this.status = s;
    this.statuses.emit(s);
  }
}
