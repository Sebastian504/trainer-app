import type { EncodedSim, InclinationRange } from '../gearing';
import type { BikeData } from '../types';

export const FTMS_SERVICE = 0x1826;
export const CHAR = {
  feature: 0x2acc,
  inclinationRange: 0x2ad5,
  powerRange: 0x2ad8,
  indoorBikeData: 0x2ad2,
  status: 0x2ada,
  controlPoint: 0x2ad9,
} as const;

export const DEVICE_INFO_SERVICE = 0x180a;
/** Characteristics of the Device Information service; the serial number is blocked by browsers */
export const INFO_CHAR = { manufacturer: 0x2a29, model: 0x2a24, firmware: 0x2a26 } as const;

export const OP = {
  requestControl: 0x00,
  setTargetPower: 0x05,
  start: 0x07,
  setSimulation: 0x11,
  response: 0x80,
} as const;

/**
 * Parse Indoor Bike Data (0x2AD2). Only fields present in this notification are returned.
 * Flags bit 0 is inverted: 0 means instantaneous speed is present.
 */
export function parseIndoorBikeData(view: DataView): BikeData {
  const flags = view.getUint16(0, true);
  let o = 2;
  const out: BikeData = {};
  if ((flags & 0x0001) === 0) {
    out.speedMps = (view.getUint16(o, true) * 0.01) / 3.6;
    o += 2;
  }
  if (flags & 0x0002) o += 2; // average speed
  if (flags & 0x0004) {
    out.cadenceRpm = view.getUint16(o, true) * 0.5;
    o += 2;
  }
  if (flags & 0x0008) o += 2; // average cadence
  if (flags & 0x0010) o += 3; // total distance (uint24)
  if (flags & 0x0020) o += 2; // resistance level
  if (flags & 0x0040) {
    out.powerW = view.getInt16(o, true);
  }
  return out;
}

export const RESULT_NAMES: Record<number, string> = {
  0x01: 'success',
  0x02: 'not supported',
  0x03: 'invalid parameter',
  0x04: 'operation failed',
  0x05: 'control not permitted',
};

/** Set Indoor Bike Simulation Parameters (0x11): wind sint16, grade sint16, crr uint8, cw uint8. */
export function buildSimulationCommand(sim: EncodedSim): Uint8Array {
  const view = new DataView(new ArrayBuffer(7));
  view.setUint8(0, OP.setSimulation);
  view.setInt16(1, sim.windSpeed, true);
  view.setInt16(3, sim.gradient, true);
  view.setUint8(5, sim.crr);
  view.setUint8(6, sim.cw);
  return new Uint8Array(view.buffer);
}

/** Set Target Power (0x05): sint16 watts. */
export function buildTargetPowerCommand(watts: number): Uint8Array {
  const view = new DataView(new ArrayBuffer(3));
  view.setUint8(0, OP.setTargetPower);
  view.setInt16(1, Math.round(watts), true);
  return new Uint8Array(view.buffer);
}

/** Supported Power Range (0x2AD8): min and max sint16 W, increment uint16. */
export function parsePowerRange(view: DataView): { min: number; max: number } {
  return { min: view.getInt16(0, true), max: view.getInt16(2, true) };
}

/** Fitness Machine Feature (0x2ACC): does the trainer accept a target power (bit 3)? */
export function supportsTargetPower(view: DataView): boolean {
  return (view.getUint32(4, true) & (1 << 3)) !== 0;
}

/** Supported Inclination Range (0x2AD5): min and max sint16, increment uint16, all 0.1 %. */
export function parseInclinationRange(view: DataView): InclinationRange {
  return { minPct: view.getInt16(0, true) / 10, maxPct: view.getInt16(2, true) / 10 };
}

/** Fitness Machine Feature (0x2ACC): does the trainer accept simulation parameters? */
export function supportsSimulation(view: DataView): boolean {
  const targetSettings = view.getUint32(4, true);
  return (targetSettings & (1 << 13)) !== 0;
}

export interface ControlResponse {
  requestOp: number;
  result: number;
}

/** Control Point indication: 0x80, request opcode, result code. */
export function parseControlResponse(view: DataView): ControlResponse | undefined {
  if (view.byteLength < 3 || view.getUint8(0) !== OP.response) return undefined;
  return { requestOp: view.getUint8(1), result: view.getUint8(2) };
}

export class ControlError extends Error {
  constructor(
    readonly op: number,
    readonly result: number,
  ) {
    super(`Command 0x${op.toString(16)} failed: ${RESULT_NAMES[result] ?? `code ${result}`}`);
  }
}

interface Queued {
  bytes: Uint8Array;
  resolve: (outcome: 'ok' | 'dropped') => void;
  reject: (e: Error) => void;
}

/**
 * Control-point commands go out one at a time: each waits for its 0x80 response (2 s timeout)
 * before the next is written. A simulation or target-power command still waiting is dropped when a
 * newer one arrives.
 */
export class ControlQueue {
  private waiting: Queued[] = [];
  private current: { op: number; item: Queued; timer: ReturnType<typeof setTimeout> } | undefined;

  constructor(
    private write: (bytes: Uint8Array) => Promise<void>,
    private timeoutMs = 2000,
  ) {}

  /** Resolves 'ok' on success, 'dropped' if superseded; rejects on failure or timeout. */
  send(bytes: Uint8Array): Promise<'ok' | 'dropped'> {
    return new Promise((resolve, reject) => {
      const op = bytes[0] as number;
      if (op === OP.setSimulation || op === OP.setTargetPower) {
        // A newer control-mode command makes any waiting one stale
        this.waiting = this.waiting.filter((w) => {
          if (w.bytes[0] !== OP.setSimulation && w.bytes[0] !== OP.setTargetPower) return true;
          w.resolve('dropped');
          return false;
        });
      }
      this.waiting.push({ bytes, resolve, reject });
      void this.pump();
    });
  }

  handleResponse(r: ControlResponse): void {
    const cur = this.current;
    if (!cur || cur.op !== r.requestOp) return;
    clearTimeout(cur.timer);
    this.current = undefined;
    if (r.result === 0x01) cur.item.resolve('ok');
    else cur.item.reject(new ControlError(r.requestOp, r.result));
    void this.pump();
  }

  /** Fail everything outstanding, e.g. on disconnect. */
  reset(reason: Error): void {
    if (this.current) {
      clearTimeout(this.current.timer);
      this.current.item.reject(reason);
      this.current = undefined;
    }
    for (const w of this.waiting) w.reject(reason);
    this.waiting = [];
  }

  private async pump(): Promise<void> {
    if (this.current) return;
    const item = this.waiting.shift();
    if (!item) return;
    const op = item.bytes[0] as number;
    const timer = setTimeout(() => {
      if (this.current?.item !== item) return;
      this.current = undefined;
      item.reject(new Error(`Command 0x${op.toString(16)} timed out (no response in 2 s)`));
      void this.pump();
    }, this.timeoutMs);
    this.current = { op, item, timer };
    try {
      await this.write(item.bytes);
    } catch (e) {
      if (this.current?.item !== item) return;
      clearTimeout(timer);
      this.current = undefined;
      item.reject(e instanceof Error ? e : new Error(String(e)));
      void this.pump();
    }
  }
}
