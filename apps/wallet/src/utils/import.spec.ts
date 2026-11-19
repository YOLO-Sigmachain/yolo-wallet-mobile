import {
  ImportProcessingState,
  RestoreWalletWithSelection,
  WalletType,
} from '@minotaur-ergo/types';
import { describe, expect, it, vi } from 'vitest';

import { importWallet } from './import';

// ---- modules that pull in typeorm / capacitor ----
const createWallet = vi.fn();
vi.mock('@/action/db', () => ({
  AddressDbAction: { getInstance: () => ({}) },
  MultiSigDbAction: { getInstance: () => ({}) },
  WalletDbAction: { getInstance: () => ({ createWallet }) },
}));
vi.mock('@/action/address', () => ({
  addWalletAddresses: async () => undefined,
  deriveMultiSigWalletAddress: async () => undefined,
}));
vi.mock('@/db/entities/Address', () => ({ default: class {} }));
vi.mock('@/db/entities/Wallet', () => ({ default: class {} }));

const restore = (network: string): RestoreWalletWithSelection => ({
  wallet: {
    name: 'imported',
    network,
    seed: '',
    xPub: '',
    type: WalletType.ReadOnly,
    version: 1,
    addresses: [],
  },
  selected: false,
  flags: {},
  status: ImportProcessingState.Pending,
});

describe('wallet import', () => {
  /**
   * @target An upstream Minotaur export is not imported as a YOLO wallet
   * @scenario exports labelled 'Main Net' and 'Test Net' (upstream labels)
   * @expect importWallet throws before anything is stored
   */
  it('refuses the upstream network labels', async () => {
    await expect(importWallet(restore('Main Net'))).rejects.toThrow(
      'Wallet network "Main Net" is not a YOLO network',
    );
    await expect(importWallet(restore('Test Net'))).rejects.toThrow(
      'Wallet network "Test Net" is not a YOLO network',
    );
    expect(createWallet).not.toHaveBeenCalled();
  });
});
