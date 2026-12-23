/**
 * Finding a device again that the rider picked before, without the browser's chooser. It works only
 * while the browser still holds the permission; otherwise nothing is found and the rider connects
 * with the button, as before.
 */

/** How long to wait for a remembered Bluetooth device to be heard before trying it anyway */
const ADVERTISEMENT_WAIT_MS = 15_000;

/**
 * The permitted device with this id. `getDevices()` is behind a flag in Chrome, so it is often
 * missing. Chrome may not connect to such a device before it has heard it, so this waits for an
 * advertisement first.
 */
export async function findBluetoothDevice(
  id: string,
  waitMs = ADVERTISEMENT_WAIT_MS,
): Promise<BluetoothDevice | undefined> {
  if (typeof navigator === 'undefined' || !navigator.bluetooth?.getDevices) return undefined;
  const device = (await navigator.bluetooth.getDevices()).find((d) => d.id === id);
  if (!device?.watchAdvertisements) return device;
  const abort = new AbortController();
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, waitMs);
    const heard = () => {
      clearTimeout(timer);
      resolve();
    };
    device.addEventListener('advertisementreceived', heard, { once: true });
    device.watchAdvertisements({ signal: abort.signal }).catch(heard);
  });
  abort.abort();
  return device;
}

/** What tells one kind of USB serial board from another; a port has no id of its own */
export function serialPortId(port: SerialPort): string | undefined {
  const info = port.getInfo?.();
  return info?.usbVendorId !== undefined
    ? `${info.usbVendorId}:${info.usbProductId ?? ''}`
    : undefined;
}
