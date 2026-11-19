import * as wasm from '@minotaur-ergo/ergo-lib';
import { MAIN_NET_LABEL, TEST_NET_LABEL } from '@minotaur-ergo/types';
import { YOLO_MAINNET } from '@minotaur-ergo/utils';
import { describe, expect, it, vi } from 'vitest';

import { createReadOnlyWallet } from './wallet';

// ---- modules that pull in typeorm / capacitor ----
const createWallet = vi.fn();
vi.mock('@/action/db', () => ({
  AddressDbAction: { getInstance: () => ({}) },
  MultiSigDbAction: { getInstance: () => ({}) },
  WalletDbAction: { getInstance: () => ({ createWallet }) },
}));
vi.mock('@/db/entities/Address', () => ({ default: class {} }));
vi.mock('@/db/entities/Wallet', () => ({ default: class {} }));
vi.mock('@/store', () => ({
  default: {
    getState: () => ({ config: { pin: { activePinType: '' } } }),
    dispatch: () => undefined,
  },
}));

const addressFor = (prefix: wasm.NetworkPrefix) =>
  wasm.SecretKey.dlog_from_bytes(Uint8Array.from(Buffer.alloc(32, 5)))
    .get_address()
    .to_base58(prefix);

describe('read-only wallet creation', () => {
  /**
   * @target A read-only wallet refuses an address with the wrong prefix
   * @scenario an Ergo "9..." address and a YOLO testnet address on YOLO
   * mainnet, and a mainnet address on testnet
   * @expect each throws before anything is stored
   */
  it('refuses an address with the wrong prefix', async () => {
    await expect(
      createReadOnlyWallet(
        'ergo',
        addressFor(wasm.NetworkPrefix.Mainnet),
        '',
        MAIN_NET_LABEL,
      ),
    ).rejects.toThrow(/not valid on YOLO Mainnet/);
    await expect(
      createReadOnlyWallet(
        'testnet',
        addressFor(wasm.NetworkPrefix.Testnet),
        '',
        MAIN_NET_LABEL,
      ),
    ).rejects.toThrow(/not valid on YOLO Mainnet/);
    await expect(
      createReadOnlyWallet(
        'mainnet',
        addressFor(YOLO_MAINNET.prefix),
        '',
        TEST_NET_LABEL,
      ),
    ).rejects.toThrow(/not valid on YOLO Testnet/);
    expect(createWallet).not.toHaveBeenCalled();
  });

  it('refuses an unknown network label', async () => {
    await expect(
      createReadOnlyWallet(
        'old',
        addressFor(wasm.NetworkPrefix.Mainnet),
        '',
        'Main Net',
      ),
    ).rejects.toThrow(/Unknown network: Main Net/);
    expect(createWallet).not.toHaveBeenCalled();
  });
});
