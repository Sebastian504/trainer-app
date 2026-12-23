import type { EncodedSim, InclinationRange } from '../gearing';
import type { DeviceInfo } from '../trainerProfile';
import type { BikeData, ConnectionStatus } from '../types';

type Unsubscribe = () => void;

/** What the controller needs from a trainer. Implemented by MockTrainer and FtmsTrainer. */
export interface TrainerLink {
  readonly status: ConnectionStatus;
  /** The name the device advertises, once chosen */
  readonly deviceName?: string;
  readonly inclinationRange: InclinationRange;
  /** From the Device Information service, when the trainer offers it (FR-26.1) */
  readonly deviceInfo?: DeviceInfo;
  /** From the feature field; undefined when unknown (FR-10.8) */
  readonly supportsTargetPower?: boolean;
  /** Supported Power Range, when the trainer reports it */
  readonly powerRange?: { min: number; max: number };
  onData(cb: (d: BikeData) => void): Unsubscribe;
  onStatus(cb: (s: ConnectionStatus) => void): Unsubscribe;
  /** Set once a device is chosen; it finds the same one again with restore() */
  readonly deviceId?: string;
  /** Take up a device picked before, without the chooser. False if the browser no longer offers it. */
  restore?(id: string): Promise<boolean>;
  /** Connect, take control, start. Throws a readable error if the trainer refuses. */
  connect(): Promise<void>;
  disconnect(): void;
  /** Protocol lines for the debug drawer (control-point responses, status messages) */
  onLog?(cb: (line: string) => void): Unsubscribe;
  /** Resolves when the trainer has acknowledged the command */
  setSimulation(sim: EncodedSim): void | Promise<void>;
  /** ERG: hold this power. Rejects with a ControlError if the trainer refuses (FR-10.6). */
  setTargetPower?(watts: number): void | Promise<void>;
}

export interface StrapLink {
  readonly status: ConnectionStatus;
  readonly deviceName?: string;
  onData(cb: (bpm: number) => void): Unsubscribe;
  onStatus(cb: (s: ConnectionStatus) => void): Unsubscribe;
  /** Set once a device is chosen; it finds the same one again with restore() */
  readonly deviceId?: string;
  /** Take up a device picked before, without the chooser. False if the browser no longer offers it. */
  restore?(id: string): Promise<boolean>;
  connect(): Promise<void>;
  disconnect(): void;
  onLog?(cb: (line: string) => void): Unsubscribe;
}

/** Two handlebar buttons. +1 shifts harder, -1 easier. */
export interface ShifterLink {
  readonly status: ConnectionStatus;
  readonly deviceName?: string;
  onShift(cb: (delta: 1 | -1) => void): Unsubscribe;
  onStatus(cb: (s: ConnectionStatus) => void): Unsubscribe;
  /** Set once a device is chosen; it finds the same one again with restore() */
  readonly deviceId?: string;
  /** Take up a device picked before, without the chooser. False if the browser no longer offers it. */
  restore?(id: string): Promise<boolean>;
  connect(): Promise<void>;
  disconnect(): void;
}
