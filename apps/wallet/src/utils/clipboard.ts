import { Clipboard } from '@capacitor/clipboard';
import { Capacitor } from '@capacitor/core';
import clipboard from 'clipboardy';

type ManualPaste = () => Promise<string>;

// Browsers may refuse to let a page read the clipboard (Firefox does unless
// the user confirms a prompt). When that happens the app asks the user to
// paste into a text box instead. ManualPasteDialog registers the handler.
let manualPaste: ManualPaste | undefined;

const setManualPasteHandler = (handler: ManualPaste | undefined) => {
  manualPaste = handler;
};

const readClipBoard = async (): Promise<string> => {
  if (
    Capacitor.getPlatform() === 'android' ||
    Capacitor.getPlatform() === 'ios'
  ) {
    return (await Clipboard.read()).value;
  }
  try {
    return await clipboard.read();
  } catch (error) {
    if (manualPaste) return manualPaste();
    throw error;
  }
};

export { readClipBoard, setManualPasteHandler };
