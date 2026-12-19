import { G, type EncodedSim, type InclinationRange } from '../gearing';
import type { BikeData, ConnectionStatus } from '../types';
import { parseIndoorBikeData } from './ftms';
import { parseHeartRate } from './hr';

/**
 * Fake trainer and strap for development and end-to-end tests without hardware.
 * Data is produced from the resistance last set: the trainer applies
 * F = M g (s' + crr') + cw' v^2 at the real flywheel speed, and power = F v.
 * Readings are encoded to FTMS / HR bytes and run through the real parsers.
 */

type Listener<T> = (value: T) => void;

export interface MockTrainerOptions {
  /** Trainer's own assumed mass M, kg */
  trainerMass?: number;
  /** Real ratio (chainring / cog) */
  realRatio?: number;
  wheelCircumference?: number;
  inclinationRange?: InclinationRange;
  /** Rider's cadence in rpm; may be changed during a ride */
  cadence?: number;
  /** Peak noise on cadence, rpm (0 = deterministic) */
  cadenceNoise?: number;
  random?: () => number;
}

export class MockTrainer {
  status: ConnectionStatus = 'disconnected';
  cadence: number;
  readonly inclinationRange: InclinationRange;
  /** Last simulation command received, in FTMS units */
  lastSim: EncodedSim = { windSpeed: 0, gradient: 0, crr: 40, cw: 0 };
  /** Commands received, newest last (for the debug drawer and tests) */
  readonly commandLog: EncodedSim[] = [];
  /** If false, behaves like a trainer that ignores the crr and cw fields (mode B testing) */
  honourCrrAndCw = true;
  /** If true, refuses Request Control */
  refuseControl = false;
  controlGranted = false;

  private readonly opts: Required<Omit<MockTrainerOptions, 'cadence' | 'inclinationRange'>>;
  private timer: ReturnType<typeof setInterval> | undefined;
  private dataListeners = new Set<Listener<BikeData>>();
  private statusListeners = new Set<Listener<ConnectionStatus>>();

  constructor(options: MockTrainerOptions = {}) {
    this.opts = {
      trainerMass: options.trainerMass ?? 75,
      realRatio: options.realRatio ?? 34 / 14,
      wheelCircumference: options.wheelCircumference ?? 2.105,
      cadenceNoise: options.cadenceNoise ?? 0,
      random: options.random ?? Math.random,
    };
    this.cadence = options.cadence ?? 90;
    this.inclinationRange = options.inclinationRange ?? { minPct: -10, maxPct: 20 };
  }

  onData(cb: Listener<BikeData>): () => void {
    this.dataListeners.add(cb);
    return () => this.dataListeners.delete(cb);
  }

  onStatus(cb: Listener<ConnectionStatus>): () => void {
    this.statusListeners.add(cb);
    return () => this.statusListeners.delete(cb);
  }

  /** Connect, request control and start emitting once per second (pass 0 to drive via tick()). */
  async connect(intervalMs = 1000): Promise<void> {
    this.setStatus('connecting');
    this.controlGranted = !this.refuseControl;
    if (this.refuseControl) {
      this.setStatus('disconnected');
      throw new Error('Trainer refused control');
    }
    this.setStatus('connected');
    if (intervalMs > 0) this.timer = setInterval(() => this.tick(), intervalMs);
  }

  disconnect(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    this.controlGranted = false;
    this.setStatus('disconnected');
  }

  /** Simulate the trainer powering off; the app is expected to reconnect. */
  dropConnection(): void {
    this.disconnect();
  }

  setSimulation(sim: EncodedSim): void {
    if (this.status !== 'connected' || !this.controlGranted) {
      throw new Error('No control');
    }
    this.lastSim = sim;
    this.commandLog.push(sim);
  }

  /** Real flywheel speed at the current cadence, m/s */
  get realSpeed(): number {
    return (this.cadence / 60) * this.opts.realRatio * this.opts.wheelCircumference;
  }

  /** Power (W) the trainer would measure at the current cadence and resistance. */
  get power(): number {
    const v = this.realSpeed;
    const s = this.lastSim.gradient * 0.01 * 0.01; // 0.01 % units -> fraction
    const crr = this.honourCrrAndCw ? this.lastSim.crr * 0.0001 : 0.004;
    const cw = this.honourCrrAndCw ? this.lastSim.cw * 0.01 : 0;
    const force = this.opts.trainerMass * G * (s + crr) + cw * v * v;
    return Math.max(0, force * v);
  }

  /** Produce one notification (call directly in tests with a fake clock). */
  tick(): BikeData | undefined {
    if (this.status !== 'connected') return undefined;
    const noise = (this.opts.random() * 2 - 1) * this.opts.cadenceNoise;
    const rpm = Math.max(0, this.cadence + noise);
    const saved = this.cadence;
    this.cadence = rpm;
    const bytes = encodeIndoorBikeData({
      speedMps: this.realSpeed,
      cadenceRpm: rpm,
      powerW: Math.round(this.power),
    });
    this.cadence = saved;
    const data = parseIndoorBikeData(new DataView(bytes.buffer));
    this.dataListeners.forEach((cb) => cb(data));
    return data;
  }

  private setStatus(s: ConnectionStatus): void {
    this.status = s;
    this.statusListeners.forEach((cb) => cb(s));
  }
}

export interface MockStrapOptions {
  bpm?: number;
  /** Use the 16-bit encoding */
  wide?: boolean;
}

export class MockStrap {
  status: ConnectionStatus = 'disconnected';
  bpm: number;
  private readonly wide: boolean;
  private timer: ReturnType<typeof setInterval> | undefined;
  private dataListeners = new Set<Listener<number>>();
  private statusListeners = new Set<Listener<ConnectionStatus>>();

  constructor(options: MockStrapOptions = {}) {
    this.bpm = options.bpm ?? 140;
    this.wide = options.wide ?? false;
  }

  onData(cb: Listener<number>): () => void {
    this.dataListeners.add(cb);
    return () => this.dataListeners.delete(cb);
  }

  onStatus(cb: Listener<ConnectionStatus>): () => void {
    this.statusListeners.add(cb);
    return () => this.statusListeners.delete(cb);
  }

  async connect(intervalMs = 1000): Promise<void> {
    this.setStatus('connected');
    if (intervalMs > 0) this.timer = setInterval(() => this.tick(), intervalMs);
  }

  disconnect(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    this.setStatus('disconnected');
  }

  tick(): number | undefined {
    if (this.status !== 'connected') return undefined;
    const bytes = this.wide
      ? new Uint8Array([0x01, this.bpm & 0xff, this.bpm >> 8])
      : new Uint8Array([0x00, this.bpm & 0xff]);
    const bpm = parseHeartRate(new DataView(bytes.buffer));
    this.dataListeners.forEach((cb) => cb(bpm));
    return bpm;
  }

  private setStatus(s: ConnectionStatus): void {
    this.status = s;
    this.statusListeners.forEach((cb) => cb(s));
  }
}

/** Encode Indoor Bike Data with speed, cadence and power present (flags 0x0044). */
export function encodeIndoorBikeData(d: Required<BikeData>): Uint8Array {
  const view = new DataView(new ArrayBuffer(8));
  view.setUint16(0, 0x0044, true);
  view.setUint16(2, Math.round((d.speedMps * 3.6) / 0.01), true);
  view.setUint16(4, Math.round(d.cadenceRpm / 0.5), true);
  view.setInt16(6, d.powerW, true);
  return new Uint8Array(view.buffer);
}
