import { beforeEach, describe, expect, it, vi } from 'vitest';

import { readClipBoard, setManualPasteHandler } from './clipboard';

const platform = vi.hoisted(() => ({ value: 'web' }));
const browserRead = vi.hoisted(() => vi.fn());
const nativeRead = vi.hoisted(() => vi.fn());

vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => platform.value },
}));
vi.mock('@capacitor/clipboard', () => ({ Clipboard: { read: nativeRead } }));
vi.mock('clipboardy', () => ({ default: { read: browserRead } }));

describe('readClipBoard', () => {
  beforeEach(() => {
    platform.value = 'web';
    browserRead.mockReset();
    nativeRead.mockReset();
    setManualPasteHandler(undefined);
  });

  it('returns the browser clipboard when the browser allows it', async () => {
    browserRead.mockResolvedValue('abc');
    const manual = vi.fn();
    setManualPasteHandler(manual);
    expect(await readClipBoard()).toBe('abc');
    expect(manual).not.toHaveBeenCalled();
  });

  it('asks the user to paste when the browser refuses', async () => {
    browserRead.mockRejectedValue(new Error('not allowed'));
    setManualPasteHandler(async () => 'typed');
    expect(await readClipBoard()).toBe('typed');
  });

  it('passes on a cancelled manual paste', async () => {
    browserRead.mockRejectedValue(new Error('not allowed'));
    setManualPasteHandler(() => Promise.reject(new Error('Paste cancelled')));
    await expect(readClipBoard()).rejects.toThrow('Paste cancelled');
  });

  it('keeps the browser error when no dialog is mounted', async () => {
    browserRead.mockRejectedValue(new Error('not allowed'));
    await expect(readClipBoard()).rejects.toThrow('not allowed');
  });

  it('uses the native clipboard on a phone, with no fallback', async () => {
    platform.value = 'android';
    nativeRead.mockResolvedValue({ value: 'native' });
    expect(await readClipBoard()).toBe('native');
    expect(browserRead).not.toHaveBeenCalled();
  });
});
