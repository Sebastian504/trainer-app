export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

/** Fields are undefined when the device sent no value (never invented). */
export interface BikeData {
  speedMps?: number;
  cadenceRpm?: number;
  powerW?: number;
}

export interface Sample {
  /** Unix ms, wall clock */
  t: number;
  power?: number;
  cadence?: number;
  heartRate?: number;
  /** Virtual speed, m/s */
  speed?: number;
  /** Virtual distance, m */
  distance: number;
  gear: number;
  gradient: number;
}

export type GearingMode = 'A' | 'B';

export interface Settings {
  chainring: number;
  cog: number;
  wheelCircumference: number;
  riderMass: number;
  bikeMass: number;
  cda: number;
  crr: number;
  trainerMass: number;
  gearPreset: 'default';
  gearingMode: GearingMode;
  autoPause: boolean;
  fitSubSport: 'indoor_cycling' | 'virtual_activity';
}

export const DEFAULT_SETTINGS: Settings = {
  chainring: 34,
  cog: 14,
  wheelCircumference: 2.105,
  riderMass: 75,
  bikeMass: 10,
  cda: 0.32,
  crr: 0.004,
  trainerMass: 75,
  gearPreset: 'default',
  gearingMode: 'A',
  autoPause: true,
  fitSubSport: 'indoor_cycling',
};

export interface TimerEvent {
  /** Unix ms */
  t: number;
  type: 'start' | 'stop';
}

export interface Ride {
  id: string;
  startedAt: number;
  samples: Sample[];
  events: TimerEvent[];
  /** 'stopped' once finished; anything else means it was interrupted */
  status: 'running' | 'paused' | 'stopped';
  endedAt?: number;
}
