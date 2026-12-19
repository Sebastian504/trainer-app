export const HR_SERVICE = 0x180d;
export const HR_MEASUREMENT = 0x2a37;

/** Parse Heart Rate Measurement (0x2A37): 8- or 16-bit value. */
export function parseHeartRate(view: DataView): number {
  const flags = view.getUint8(0);
  return flags & 0x01 ? view.getUint16(1, true) : view.getUint8(1);
}

// TODO: connect/subscribe/reconnect (FR-1.2).
