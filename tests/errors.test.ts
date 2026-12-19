import { describe, expect, it } from 'vitest';
import { ConnectError, explainConnectError, isChooserCancelled } from '../src/ble/errors';

const dom = (name: string, message: string) => Object.assign(new Error(message), { name });

describe('explainConnectError', () => {
  it('names the device, the stage, advice, and keeps the original error', () => {
    const e = new ConnectError('gatt', dom('NetworkError', 'Connection attempt failed.'));
    const m = explainConnectError(e, 'trainer', 'KICKR 1234');
    expect(m).toContain(
      'Trainer “KICKR 1234” could not connect while opening the Bluetooth connection',
    );
    expect(m).toMatch(/Zwift/);
    expect(m).toContain('NetworkError: Connection attempt failed.');
  });

  it('lists the services a device offers when the expected one is missing', () => {
    const e = new ConnectError(
      'service',
      dom('NotFoundError', 'No Services matching UUID 1826 found in Device.'),
      ['0000180d'],
    );
    const m = explainConnectError(e, 'trainer');
    expect(m).toMatch(/standard Bluetooth trainer service/);
    expect(m).toContain('Services it offers: 0000180d');
  });

  it('still gives the raw error for unknown causes', () => {
    expect(explainConnectError(new Error('weird'), 'strap')).toContain('(Details: Error: weird)');
  });

  it('only treats a dismissed chooser as a cancel', () => {
    expect(
      isChooserCancelled(dom('NotFoundError', 'User cancelled the requestDevice() chooser.')),
    ).toBe(true);
    expect(isChooserCancelled(dom('NotFoundError', 'No Services matching UUID'))).toBe(false);
  });
});
