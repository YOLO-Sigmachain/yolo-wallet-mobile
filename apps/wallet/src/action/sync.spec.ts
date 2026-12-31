import {
  MAIN_NET_LABEL,
  NETWORK_BACKEND,
  StateWallet,
  TEST_NET_LABEL,
  WalletType,
} from '@minotaur-ergo/types';
import {
  getChain,
  NodeIdentityError,
  setUrl,
  YOLO_TESTNET,
} from '@minotaur-ergo/utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { syncWallet } from './sync';

// ---- modules that pull in typeorm / capacitor / the redux store ----
const db = vi.hoisted(() => {
  const state = { processHeight: 0 };
  return {
    state,
    address: {
      getWalletAddresses: vi.fn(async () => [
        {
          id: 5,
          address: 'address-under-test',
          process_height: 8_000,
          network_type: '',
        },
      ]),
      updateAddressHeight: vi.fn(async (_id: number, height: number) => {
        state.processHeight = height;
      }),
      getAddressById: vi.fn(async () => [
        { id: 5, process_height: state.processHeight },
      ]),
    },
    value: {
      insertBalance: vi.fn(async () => undefined),
      getAddressBalances: vi.fn(async () => []),
    },
    asset: {
      createOrUpdateAsset: vi.fn(async () => undefined),
      getUnFetchedAssets: vi.fn(async () => []),
      getUnConfirmedAssets: vi.fn(async () => []),
    },
    box: {
      insertOrUpdateBox: vi.fn(async () => undefined),
      spendBox: vi.fn(async () => undefined),
      getAddressUnspentBoxes: vi.fn(async () => []),
      deleteBoxForAddress: vi.fn(async () => undefined),
    },
  };
});
vi.mock('@/action/db', () => ({
  AddressDbAction: { getInstance: () => db.address },
  AddressValueDbAction: { getInstance: () => db.value },
  AssetDbAction: { getInstance: () => db.asset },
  BoxDbAction: { getInstance: () => db.box },
}));
vi.mock('@/db/entities/AddressValueInfo', () => ({
  AddressValueType: { Confirmed: 'CONFIRMED', Unconfirmed: 'UNCONFIRMED' },
}));
vi.mock('@/store', () => ({
  default: {
    getState: () => ({ wallet: { balances: {} } }),
    dispatch: () => undefined,
  },
}));

const wallet = (networkType: string): StateWallet => ({
  id: 1,
  name: 'wallet',
  networkType,
  seed: '',
  xPub: '',
  type: WalletType.Normal,
  requiredSign: 1,
  version: 1,
  balance: '0',
  tokens: [],
  addresses: [],
  flags: [],
  archived: false,
  favorite: false,
  showTxDetails: false,
});

// Node at full height 10_000 whose index is at 9_000: syncBoxes saves the
// indexed height (see packages/utils/src/network/node.ts).
const FULL_HEIGHT = 10_000;
const INDEXED_HEIGHT = 9_000;

// blockOneId is what the node answers on /blocks/at/1 (the identity check).
const stubNetwork = (
  label: string,
  url: string,
  blockOneId = YOLO_TESTNET.genesisHeaderId,
) => {
  setUrl(label, { backend: NETWORK_BACKEND.NODE, node: url, explorer: '' });
  const network = getChain(label).getNetwork();
  Object.assign(network, { getHeaderIdsAt: async () => [blockOneId] });
  network.getHeight = async () => FULL_HEIGHT;
  network.getAddressInfo = async () => ({ nanoErgs: 0n, tokens: [] });
  const syncBoxes = vi.fn(
    async (
      _address: string,
      _addressHeight: number,
      updateAddressHeight: (height: number) => Promise<unknown>,
    ) => {
      await updateAddressHeight(INDEXED_HEIGHT);
      return true;
    },
  );
  network.syncBoxes = syncBoxes;
  return { network, syncBoxes };
};

beforeEach(() => {
  db.state.processHeight = 0;
  Object.values(db)
    .filter((item) => item !== db.state)
    .forEach((group) =>
      Object.values(group).forEach((fn) =>
        (fn as { mockClear: () => void }).mockClear(),
      ),
    );
});

describe('wallet sync', () => {
  /**
   * @target The balance safety-net check runs after a sync that saved the
   * indexed height
   * @scenario full height 10_000, index at 9_000; syncBoxes saves 9_000
   * @expect verifyAddress runs (it reads the unspent boxes). Gating on the
   * full height (10_000) never matched the saved 9_000
   */
  it('checks the address after a sync that saved the indexed height', async () => {
    const { syncBoxes } = stubNetwork(TEST_NET_LABEL, 'http://127.0.0.1:4');
    await syncWallet(wallet(TEST_NET_LABEL));
    expect(syncBoxes).toHaveBeenCalledTimes(1);
    expect(db.address.updateAddressHeight).toHaveBeenCalledWith(
      5,
      INDEXED_HEIGHT,
    );
    expect(db.box.getAddressUnspentBoxes).toHaveBeenCalledWith([5]);
  });

  /**
   * @target No safety-net check when nothing was saved
   * @scenario syncBoxes returns true without saving a height (already
   * synced)
   */
  it('does not check the address when no height was saved', async () => {
    const { syncBoxes } = stubNetwork(TEST_NET_LABEL, 'http://127.0.0.1:4');
    syncBoxes.mockImplementation(async () => true);
    await syncWallet(wallet(TEST_NET_LABEL));
    expect(db.box.getAddressUnspentBoxes).not.toHaveBeenCalled();
  });

  /**
   * @target Sync refuses a node that is not a YOLO mainnet node
   * @scenario the mainnet node answers 400 to a YOLO mainnet address (an
   * Ergo node)
   * @expect syncWallet throws a NodeIdentityError before any sync request
   */
  it('refuses to sync from a node that is not a YOLO node', async () => {
    const { network, syncBoxes } = stubNetwork(
      MAIN_NET_LABEL,
      'http://127.0.0.1:9053',
    );
    network.getAddressInfo = async () => {
      throw { response: { status: 400 } };
    };
    await expect(syncWallet(wallet(MAIN_NET_LABEL))).rejects.toBeInstanceOf(
      NodeIdentityError,
    );
    expect(syncBoxes).not.toHaveBeenCalled();
    expect(db.address.getWalletAddresses).not.toHaveBeenCalled();
  });

  /**
   * @target Testnet sync refuses a node of another chain
   * @scenario the node's block at height 1 is not the YOLO testnet's
   * @expect syncWallet throws a NodeIdentityError before any sync request
   */
  it('refuses a testnet node with another genesis block', async () => {
    const { syncBoxes } = stubNetwork(
      TEST_NET_LABEL,
      'http://127.0.0.1:9052',
      'b'.repeat(64),
    );
    await expect(syncWallet(wallet(TEST_NET_LABEL))).rejects.toBeInstanceOf(
      NodeIdentityError,
    );
    expect(syncBoxes).not.toHaveBeenCalled();
    expect(db.address.getWalletAddresses).not.toHaveBeenCalled();
  });
});
