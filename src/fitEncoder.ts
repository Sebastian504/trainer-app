/**
 * A small FIT file writer for the messages and fields of a cycling activity, and nothing more.
 *
 * A file is a 14-byte header, a run of records, and a CRC. A definition record says which fields the
 * following data records of one message carry; a data record holds only their values, little-endian.
 */

/** Unix time of the FIT epoch, 1989-12-31 00:00 UTC */
export const FIT_EPOCH_MS = Date.UTC(1989, 11, 31);

/** Base types: the code written into a definition, the size in bytes, and the range of valid values */
const BASE = {
  enum: { code: 0x00, size: 1, min: 0, max: 0xfe },
  uint8: { code: 0x02, size: 1, min: 0, max: 0xfe },
  uint16: { code: 0x84, size: 2, min: 0, max: 0xfffe },
  sint32: { code: 0x85, size: 4, min: -0x80000000, max: 0x7ffffffe },
  uint32: { code: 0x86, size: 4, min: 0, max: 0xfffffffe },
  uint32z: { code: 0x8c, size: 4, min: 1, max: 0xffffffff },
} as const;

interface Field {
  num: number;
  type: keyof typeof BASE;
  /** stored = (value + offset) * scale */
  scale?: number;
  offset?: number;
  /** names for the values of an enumeration */
  values?: Readonly<Record<string, number>>;
  /** given as a Date, stored as seconds since the FIT epoch */
  isDate?: boolean;
}

const EVENT = { timer: 0, session: 8, lap: 9, activity: 26 };
const EVENT_TYPE = { start: 0, stop: 1, stopAll: 4 };
const SPORT = { cycling: 2 };
const SUB_SPORT = { indoorCycling: 6, virtualActivity: 58 };
const MANUFACTURER = { development: 255 };

const timestamp: Field = { num: 253, type: 'uint32', isDate: true };
const messageIndex: Field = { num: 254, type: 'uint16' };
const event = (num: number): Field => ({ num, type: 'enum', values: EVENT });
const eventType = (num: number): Field => ({ num, type: 'enum', values: EVENT_TYPE });
const u8 = (num: number): Field => ({ num, type: 'uint8' });
const u16 = (num: number): Field => ({ num, type: 'uint16' });
const time = (num: number): Field => ({ num, type: 'uint32', scale: 1000 });
const speed = (num: number): Field => ({ num, type: 'uint32', scale: 1000 });
const distance = (num: number): Field => ({ num, type: 'uint32', scale: 100 });

/** Global message numbers and field numbers of the FIT profile, for what the app writes */
export const MESSAGES = {
  fileId: {
    num: 0,
    fields: {
      type: { num: 0, type: 'enum', values: { activity: 4 } },
      manufacturer: { num: 1, type: 'uint16', values: MANUFACTURER },
      product: u16(2),
      serialNumber: { num: 3, type: 'uint32z' },
      timeCreated: { num: 4, type: 'uint32', isDate: true },
    },
  },
  session: {
    num: 18,
    fields: {
      messageIndex,
      timestamp,
      event: event(0),
      eventType: eventType(1),
      startTime: { num: 2, type: 'uint32', isDate: true },
      sport: { num: 5, type: 'enum', values: SPORT },
      subSport: { num: 6, type: 'enum', values: SUB_SPORT },
      totalElapsedTime: time(7),
      totalTimerTime: time(8),
      totalDistance: distance(9),
      avgHeartRate: u8(16),
      maxHeartRate: u8(17),
      avgCadence: u8(18),
      maxCadence: u8(19),
      avgPower: u16(20),
      maxPower: u16(21),
      totalAscent: u16(22),
      totalDescent: u16(23),
      firstLapIndex: u16(25),
      numLaps: u16(26),
      enhancedAvgSpeed: speed(124),
      enhancedMaxSpeed: speed(125),
    },
  },
  lap: {
    num: 19,
    fields: {
      messageIndex,
      timestamp,
      event: event(0),
      eventType: eventType(1),
      startTime: { num: 2, type: 'uint32', isDate: true },
      totalElapsedTime: time(7),
      totalTimerTime: time(8),
      totalDistance: distance(9),
      avgHeartRate: u8(15),
      maxHeartRate: u8(16),
      avgCadence: u8(17),
      maxCadence: u8(18),
      avgPower: u16(19),
      maxPower: u16(20),
      totalAscent: u16(21),
      totalDescent: u16(22),
      sport: { num: 25, type: 'enum', values: SPORT },
      subSport: { num: 39, type: 'enum', values: SUB_SPORT },
      enhancedAvgSpeed: speed(110),
      enhancedMaxSpeed: speed(111),
    },
  },
  record: {
    num: 20,
    fields: {
      timestamp,
      positionLat: { num: 0, type: 'sint32' },
      positionLong: { num: 1, type: 'sint32' },
      heartRate: u8(3),
      cadence: u8(4),
      distance: distance(5),
      power: u16(7),
      enhancedSpeed: speed(73),
      enhancedAltitude: { num: 78, type: 'uint32', scale: 5, offset: 500 },
    },
  },
  event: {
    num: 21,
    fields: { timestamp, event: event(0), eventType: eventType(1) },
  },
  deviceInfo: {
    num: 23,
    fields: {
      timestamp,
      deviceIndex: { num: 0, type: 'uint8', values: { creator: 0 } },
      manufacturer: { num: 2, type: 'uint16', values: MANUFACTURER },
      product: u16(4),
      softwareVersion: { num: 5, type: 'uint16', scale: 100 },
    },
  },
  activity: {
    num: 34,
    fields: {
      timestamp,
      totalTimerTime: time(0),
      numSessions: u16(1),
      type: { num: 2, type: 'enum', values: { manual: 0 } },
      event: event(3),
      eventType: eventType(4),
      localTimestamp: { num: 5, type: 'uint32' },
    },
  },
} satisfies Record<string, { num: number; fields: Record<string, Field> }>;

export type MessageName = keyof typeof MESSAGES;
export type FieldValue = number | string | Date | undefined;
export type MessageValues<M extends MessageName> = Partial<
  Record<keyof (typeof MESSAGES)[M]['fields'], FieldValue>
>;

/** The number to store, or undefined if there is no value or it does not fit the field. */
function stored(field: Field, value: FieldValue): number | undefined {
  let n: number | undefined;
  if (value instanceof Date) {
    // whole seconds, truncated
    n = field.isDate ? Math.floor((value.getTime() - FIT_EPOCH_MS) / 1000) : undefined;
  } else if (typeof value === 'string') {
    n = field.values?.[value];
    if (n === undefined) throw new Error(`Unknown FIT value "${value}"`);
  } else if (value !== undefined) {
    n = (value + (field.offset ?? 0)) * (field.scale ?? 1);
  }
  if (n === undefined || !Number.isFinite(n)) return undefined;
  n = Math.round(n);
  const { min, max } = BASE[field.type];
  return n >= min && n <= max ? n : undefined;
}

const le = (value: number, size: number) =>
  Array.from({ length: size }, (_, i) => (value >>> (8 * i)) & 0xff);

/** CRC-16 with the reflected polynomial 0xA001 and a start value of 0, as FIT uses it */
export function fitCrc(bytes: ArrayLike<number>): number {
  let crc = 0;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i]!;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xa001 : crc >>> 1;
  }
  return crc;
}

const PROTOCOL_VERSION = 0x20; // 2.0
/** The profile release the numbers above were checked against, 212.23 */
const PROFILE_VERSION = 21223;

export class FitEncoder {
  private readonly body: number[] = [];
  /** the field list last defined for each message, by its local message number */
  private readonly defined = new Map<number, string>();

  /** Append one message. Fields without a value are left out of the file. */
  write<M extends MessageName>(name: M, values: MessageValues<M>): void {
    const message: { num: number; fields: Record<string, Field> } = MESSAGES[name];
    const local = Object.keys(MESSAGES).indexOf(name);
    const present: [Field, number][] = [];
    for (const [key, value] of Object.entries(values as Record<string, FieldValue>)) {
      const field = message.fields[key];
      if (!field) throw new Error(`Unknown FIT field "${name}.${key}"`);
      const n = stored(field, value);
      if (n !== undefined) present.push([field, n]);
    }

    const layout = present.map(([f]) => f.num).join();
    if (this.defined.get(local) !== layout) {
      this.defined.set(local, layout);
      // definition record: header, reserved, little-endian, message number, field count, fields
      this.body.push(0x40 | local, 0, 0, ...le(message.num, 2), present.length);
      for (const [f] of present) this.body.push(f.num, BASE[f.type].size, BASE[f.type].code);
    }
    this.body.push(local);
    for (const [f, n] of present) this.body.push(...le(n, BASE[f.type].size));
  }

  /** The whole file: header, records, and CRC. */
  close(): Uint8Array {
    const header = [14, PROTOCOL_VERSION, ...le(PROFILE_VERSION, 2), ...le(this.body.length, 4)];
    header.push(...[...'.FIT'].map((c) => c.charCodeAt(0)));
    header.push(...le(fitCrc(header), 2));

    const file = new Uint8Array(header.length + this.body.length + 2);
    file.set(header);
    file.set(this.body, header.length);
    file.set(le(fitCrc(file.subarray(0, -2)), 2), file.length - 2);
    return file;
  }
}
