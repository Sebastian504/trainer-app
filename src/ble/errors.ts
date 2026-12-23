/** Stage of a connect attempt, so a failure says where it happened. */
export type ConnectStage = 'gatt' | 'service' | 'setup';

const STAGE_TEXT: Record<ConnectStage, string> = {
  gatt: 'opening the Bluetooth connection',
  service: 'looking for the expected Bluetooth service',
  setup: 'starting data and control',
};

/**
 * Wraps a connect failure with the stage it happened in. It keeps the original name and message,
 * so callers that look at them (such as the chooser-cancel check) still work.
 */
export class ConnectError extends Error {
  constructor(
    readonly stage: ConnectStage,
    readonly original: unknown,
    /** Service UUIDs the device did expose, when known (helps when the expected one is missing) */
    readonly servicesFound?: string[],
  ) {
    super(original instanceof Error ? original.message : String(original));
    this.name = original instanceof Error ? original.name : 'Error';
    this.cause = original;
  }
}

const LABEL = { trainer: 'Trainer', strap: 'Heart-rate strap', shifter: 'Shifter' } as const;
type Kind = keyof typeof LABEL;

/** Web Bluetooth and Web Serial reject with NotFoundError when the user dismisses the chooser. */
export function isChooserCancelled(e: unknown): boolean {
  return (
    e instanceof Error && e.name === 'NotFoundError' && /cancel|no port selected/i.test(e.message)
  );
}

const raw = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));

/** Advice for the most common causes. First match wins. */
function hint(e: unknown, kind: Kind): string | undefined {
  const name = e instanceof Error ? e.name : '';
  const msg = e instanceof Error ? e.message : String(e);
  // the shifter is a serial port, so none of the Bluetooth advice fits it
  if (kind === 'shifter')
    return /failed to open/i.test(msg)
      ? 'Close any other program that uses the port (a serial monitor, say). On Linux, your user must be in the dialout or uucp group.'
      : undefined;
  const other =
    kind === 'trainer'
      ? 'Zwift, a phone app, or another computer'
      : 'a watch, phone, or bike computer';
  if (/refused control/i.test(msg))
    return `Another app (${other}) probably already controls it. Close it, then connect again.`;
  if (/no services matching|service not found|not found in device/i.test(msg))
    return kind === 'trainer'
      ? 'This device does not offer the standard Bluetooth trainer service (FTMS). Check that you picked the trainer, not a power meter or another device with a similar name.'
      : 'This device does not offer the standard heart-rate service. Check that you picked the strap.';
  if (name === 'SecurityError' || name === 'NotAllowedError')
    return 'The browser blocked Bluetooth. Allow Bluetooth for this site in the browser settings, and use HTTPS or localhost.';
  if (/bluetooth adapter not available|adapter is off|powered off/i.test(msg))
    return 'Bluetooth appears to be off on this computer. Turn it on and try again.';
  if (
    name === 'NetworkError' ||
    /connection attempt failed|gatt server is disconnected|unreachable|timed out|disconnected/i.test(
      msg,
    )
  )
    return `The device did not answer. Wake it up (spin the pedals or put the strap on), move closer, and make sure no other app (${other}) is connected to it. Most devices accept only one connection.`;
  if (/gatt error|not supported|not permitted/i.test(msg))
    return `The device rejected the request. Disconnect it from any other app (${other}) and try again.`;
  if (/web bluetooth is not available/i.test(msg))
    return 'Use Chrome or Chromium over HTTPS or localhost.';
  return undefined;
}

/**
 * One readable message for a failed connect: what failed, the device name, the stage, advice
 * where the cause is known, and the original browser error for bug reports.
 */
export function explainConnectError(e: unknown, kind: Kind, deviceName?: string): string {
  const who = deviceName ? `${LABEL[kind]} “${deviceName}”` : LABEL[kind];
  const stage = e instanceof ConnectError ? ` while ${STAGE_TEXT[e.stage]}` : '';
  const advice = hint(e, kind);
  const found =
    e instanceof ConnectError && e.servicesFound
      ? ` Services it offers: ${e.servicesFound.length ? e.servicesFound.join(', ') : 'none visible'}.`
      : '';
  return `${who} could not connect${stage}.${advice ? ` ${advice}` : ''}${found} (Details: ${raw(e)})`;
}
