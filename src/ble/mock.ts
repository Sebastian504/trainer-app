import { G, type EncodedSim, type InclinationRange } from '../gearing';
import type { BikeData, ConnectionStatus } from '../types';
import { ControlError, OP, parseIndoorBikeData } from './ftms';
import { parseHeartRate } from './hr';
import type { DeviceInfo } from '../trainerProfile';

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
  /** The steepest gradient really delivered, percent, whatever the range says */
  maxDeliveredPct?: number;
  /** Peak noise on the reported power and speed, as a share (0.05 = 5 %) */
  noise?: number;
  name?: string;
  deviceInfo?: DeviceInfo;
  /** Rider's cadence in rpm; may be changed during a ride */
  cadence?: number;
  /** Peak noise on cadence, rpm (0 = deterministic) */
  cadenceNoise?: number;
  random?: () => number;
  /** Modulate power and cadence with a rising sawtooth, for off-trainer testing (off by default) */
  sawtooth?: Sawtooth;
}

export interface Sawtooth {
  periodS: number;
  /** Peak deviation as a fraction of the base power: 0.3 swings between 70 % and 130 % */
  amplitude: number;
  /** The same for the cadence, in step with the power */
  cadenceAmplitude?: number;
}

export class MockTrainer {
  readonly deviceName: string;
  readonly deviceInfo?: DeviceInfo;
  status: ConnectionStatus = 'disconnected';
  cadence: number;
  readonly inclinationRange: InclinationRange;
  /** Last simulation command received, in FTMS units */
  lastSim: EncodedSim = { windSpeed: 0, gradient: 0, crr: 40, cw: 0 };
  /** Commands received, newest last (for the debug drawer and tests) */
  readonly commandLog: EncodedSim[] = [];
  /** If false, behaves like a trainer that ignores the crr and cw fields (as some trainers do) */
  honourCrrAndCw = true;
  /** Sawtooth on power and cadence; ERG holds its target power exactly */
  sawtooth?: Sawtooth;
  /** The rider's power in simulation mode, W; undefined: it follows from the resistance */
  riderPower?: number;
  /** Leaves out the sawtooth and the set power, without losing them */
  steady = false;
  /** If true, refuses Request Control */
  refuseControl = false;
  controlGranted = false;
  /** Feature field: can the trainer hold a target power? */
  supportsTargetPower = true;
  /** If true, answers Set Target Power with "not supported" */
  rejectTargetPower = false;
  powerRange?: { min: number; max: number };
  /** Target power in force, or undefined in simulation mode (power then follows cadence) */
  targetPower: number | undefined;
  /** Set Target Power commands received, newest last */
  readonly targetLog: number[] = [];

  private readonly opts: Required<
    Omit<MockTrainerOptions, 'cadence' | 'inclinationRange' | 'sawtooth' | 'name' | 'deviceInfo'>
  >;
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
      maxDeliveredPct: options.maxDeliveredPct ?? Infinity,
      noise: options.noise ?? 0,
    };
    this.deviceName = options.name ?? 'Mock trainer';
    this.deviceInfo = options.deviceInfo;
    this.cadence = options.cadence ?? 90;
    this.sawtooth = options.sawtooth;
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
    this.targetPower = undefined;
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
    this.targetPower = undefined;
    this.commandLog.push(sim);
  }

  setTargetPower(watts: number): void {
    if (this.status !== 'connected' || !this.controlGranted) {
      throw new Error('No control');
    }
    if (this.rejectTargetPower || !this.supportsTargetPower) {
      throw new ControlError(OP.setTargetPower, 0x02);
    }
    this.targetLog.push(watts);
    this.targetPower = watts;
  }

  /** Real flywheel speed at the current cadence, m/s */
  get realSpeed(): number {
    return (this.cadence / 60) * this.opts.realRatio * this.opts.wheelCircumference;
  }

  /** Power (W) the trainer would measure at the current cadence and resistance. */
  get power(): number {
    if (this.targetPower !== undefined) return this.targetPower;
    const factor = this.swing(this.sawtooth?.amplitude);
    if (this.riderPower !== undefined && !this.steady) {
      return this.cadence > 0 ? Math.max(0, this.riderPower * factor) : 0;
    }
    const v = this.realSpeed;
    // 0.01 % units -> fraction
    const s = Math.min(this.lastSim.gradient * 0.01, this.opts.maxDeliveredPct) * 0.01;
    const crr = this.honourCrrAndCw ? this.lastSim.crr * 0.0001 : 0.004;
    const cw = this.honourCrrAndCw ? this.lastSim.cw * 0.01 : 0;
    const force = this.opts.trainerMass * G * (s + crr) + cw * v * v;
    return Math.max(0, force * v * factor);
  }

  /** The sawtooth's factor on a value right now */
  private swing(amplitude = 0): number {
    const saw = this.sawtooth;
    if (!saw || this.steady) return 1;
    const phase = ((Date.now() / 1000) % saw.periodS) / saw.periodS;
    return 1 + amplitude * (2 * phase - 1);
  }

  /** Produce one notification (call directly in tests with a fake clock). */
  tick(): BikeData | undefined {
    if (this.status !== 'connected') return undefined;
    const noise = (this.opts.random() * 2 - 1) * this.opts.cadenceNoise;
    const rpm = Math.max(0, (this.cadence + noise) * this.swing(this.sawtooth?.cadenceAmplitude));
    const saved = this.cadence;
    this.cadence = rpm;
    const off = () => (this.opts.noise ? 1 + (this.opts.random() * 2 - 1) * this.opts.noise : 1);
    const bytes = encodeIndoorBikeData({
      speedMps: this.realSpeed * off(),
      cadenceRpm: rpm,
      powerW: Math.round(this.power * off()),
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
  readonly deviceName = 'Mock HR strap';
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

/** Fake handlebar buttons: call press() to shift. */
export class MockShifter {
  readonly deviceName = 'Mock shifter';
  status: ConnectionStatus = 'disconnected';
  private shiftListeners = new Set<Listener<1 | -1>>();
  private statusListeners = new Set<Listener<ConnectionStatus>>();

  onShift(cb: Listener<1 | -1>): () => void {
    this.shiftListeners.add(cb);
    return () => this.shiftListeners.delete(cb);
  }
  onStatus(cb: Listener<ConnectionStatus>): () => void {
    this.statusListeners.add(cb);
    return () => this.statusListeners.delete(cb);
  }
  async connect(): Promise<void> {
    this.setStatus('connected');
  }
  disconnect(): void {
    this.setStatus('disconnected');
  }
  /** The rider presses a button */
  press(delta: 1 | -1): void {
    if (this.status === 'connected') this.shiftListeners.forEach((cb) => cb(delta));
  }
  /** The cable is pulled out */
  unplug(): void {
    this.setStatus('disconnected');
  }
  private setStatus(s: ConnectionStatus): void {
    this.status = s;
    this.statusListeners.forEach((cb) => cb(s));
  }
}
