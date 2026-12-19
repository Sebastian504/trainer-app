import type { BikeData } from '../types';

export const FTMS_SERVICE = 0x1826;
export const CHAR = {
  feature: 0x2acc,
  inclinationRange: 0x2ad5,
  indoorBikeData: 0x2ad2,
  status: 0x2ada,
  controlPoint: 0x2ad9,
} as const;

export const OP = {
  requestControl: 0x00,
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

// TODO: connect, take control, command queue (one at a time, 2 s timeout, drop superseded
// simulation commands), notifications, reconnect with backoff (FR-1, FR-2).
