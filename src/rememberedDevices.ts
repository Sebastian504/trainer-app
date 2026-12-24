/** Which devices the rider connected, so the app can connect them again at the next start */

/** The shifter is left out: reconnecting it by itself could leave it connected but silent */
export type DeviceKind = 'trainer' | 'strap';

export interface RememberedDevices {
  get(kind: DeviceKind): string | undefined;
  set(kind: DeviceKind, id: string | undefined): void;
}

export const DEVICES_KEY = 'trainer-app.devices';

export function rememberedDevices(
  storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage,
): RememberedDevices {
  const load = (): Partial<Record<DeviceKind, string>> => {
    try {
      return JSON.parse(storage.getItem(DEVICES_KEY) ?? '{}') ?? {};
    } catch {
      return {};
    }
  };
  return {
    get: (kind) => load()[kind],
    set: (kind, id) => storage.setItem(DEVICES_KEY, JSON.stringify({ ...load(), [kind]: id })),
  };
}
