import type { EncodedSim, InclinationRange } from '../gearing';
import type { BikeData, ConnectionStatus } from '../types';

type Unsubscribe = () => void;

/** What the controller needs from a trainer. Implemented by MockTrainer and (later) the FTMS link. */
export interface TrainerLink {
  readonly status: ConnectionStatus;
  readonly inclinationRange: InclinationRange;
  onData(cb: (d: BikeData) => void): Unsubscribe;
  onStatus(cb: (s: ConnectionStatus) => void): Unsubscribe;
  /** Connect, take control, start. Throws a readable error if the trainer refuses. */
  connect(): Promise<void>;
  disconnect(): void;
  /** Resolves when the trainer has acknowledged the command */
  setSimulation(sim: EncodedSim): void | Promise<void>;
}

export interface StrapLink {
  readonly status: ConnectionStatus;
  onData(cb: (bpm: number) => void): Unsubscribe;
  onStatus(cb: (s: ConnectionStatus) => void): Unsubscribe;
  connect(): Promise<void>;
  disconnect(): void;
}
