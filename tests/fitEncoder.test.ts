// The Garmin SDK is used here, and only in tests, as an independent check of our own encoder.
import { Decoder, Profile, Stream } from '@garmin/fitsdk';
import { describe, expect, it } from 'vitest';
import { FitEncoder, MESSAGES } from '../src/fitEncoder';

interface SdkField {
  name: string;
  baseType: string;
  scale?: number | number[];
  offset?: number | number[];
}
const profile = Profile.messages as unknown as Record<number, { fields: Record<number, SdkField> }>;

function decode(bytes: Uint8Array) {
  const stream = () => Stream.fromByteArray(Array.from(bytes));
  expect(new Decoder(stream()).checkIntegrity()).toBe(true);
  return new Decoder(stream()).read();
}

describe('FIT encoder', () => {
  it('uses the field numbers, types, scales, and offsets of the FIT profile', () => {
    for (const message of Object.values(MESSAGES)) {
      for (const [name, field] of Object.entries(message.fields)) {
        const sdk = profile[message.num]!.fields[field.num]!;
        const scale = 'scale' in field ? field.scale : 1;
        const offset = 'offset' in field ? field.offset : 0;
        expect([sdk.name, [sdk.scale].flat()[0] ?? 1, [sdk.offset].flat()[0] ?? 0]).toEqual([
          name,
          scale,
          offset,
        ]);
        expect(sdk.baseType).toBe(field.type);
      }
    }
  });

  it('defines a message again when its set of fields changes', () => {
    const encoder = new FitEncoder();
    encoder.write('record', { power: 100, heartRate: 120 });
    encoder.write('record', { power: 110, heartRate: undefined });
    encoder.write('record', { power: 120, heartRate: 130 });
    const { messages, errors } = decode(encoder.close());
    expect(errors).toEqual([]);
    expect(messages.recordMesgs).toEqual([
      { power: 100, heartRate: 120 },
      { power: 110 },
      { power: 120, heartRate: 130 },
    ]);
  });

  it('leaves out a value that does not fit its field', () => {
    const encoder = new FitEncoder();
    encoder.write('record', { power: 70_000, cadence: -1, heartRate: NaN, distance: 5 });
    expect(decode(encoder.close()).messages.recordMesgs).toEqual([{ distance: 5 }]);
  });
});
