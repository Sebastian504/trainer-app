import { describe, expect, it } from 'vitest';
import { parseIndoorBikeData } from '../src/ble/ftms';
import { parseHeartRate } from '../src/ble/hr';

const dv = (...b: number[]) => new DataView(new Uint8Array(b).buffer);

describe('parsers', () => {
  it('indoor bike data: speed, cadence, power', () => {
    // flags 0x0044: cadence + power, speed present (bit0 = 0)
    const d = parseIndoorBikeData(dv(0x44, 0x00, 0x10, 0x27, 0xb4, 0x00, 0xc8, 0x00));
    expect(d.speedMps).toBeCloseTo(100 / 3.6, 6);
    expect(d.cadenceRpm).toBe(90);
    expect(d.powerW).toBe(200);
  });
  it('indoor bike data: power only (speed bit set)', () => {
    const d = parseIndoorBikeData(dv(0x41, 0x00, 0x96, 0x00));
    expect(d).toEqual({ powerW: 150 });
  });
  it('heart rate 8 and 16 bit', () => {
    expect(parseHeartRate(dv(0x00, 142))).toBe(142);
    expect(parseHeartRate(dv(0x01, 0x2c, 0x01))).toBe(300);
  });
});
