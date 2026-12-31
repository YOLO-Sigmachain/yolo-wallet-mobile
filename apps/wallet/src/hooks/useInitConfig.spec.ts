import {
  EXPLORER_NETWORK,
  MAIN_NET_LABEL,
  NETWORK_BACKEND,
  NODE_NETWORK,
  TEST_NET_LABEL,
} from '@minotaur-ergo/types';
import { isPlaceholderUrl } from '@minotaur-ergo/utils';
import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_NODE } from '@/utils/const';

import {
  loadBackend,
  loadNodeUrl,
  splitKnownNetworkWallets,
} from './useInitConfig';

// ---- modules that pull in typeorm / capacitor ----
vi.mock('@/action/db', () => ({}));
vi.mock('@/action/initialize', () => ({ getInitializeData: async () => ({}) }));
vi.mock('@/db/entities/Address', () => ({ default: class {} }));
vi.mock('@/db/entities/Wallet', () => ({ default: class {} }));

describe('stored config and wallets on load', () => {
  /**
   * @target A stored 'Explorer' backend (older build) maps to the node backend
   * @expect EXPLORER_NETWORK and NODE_NETWORK both give NETWORK_BACKEND.NODE
   */
  it('maps a stored Explorer backend to the node backend', () => {
    expect(EXPLORER_NETWORK).toBe('Explorer');
    expect(loadBackend(EXPLORER_NETWORK)).toBe(NETWORK_BACKEND.NODE);
    expect(loadBackend('Explorer')).toBe(NETWORK_BACKEND.NODE);
    expect(loadBackend(NODE_NETWORK)).toBe(NETWORK_BACKEND.NODE);
    expect(loadBackend('')).toBe(NETWORK_BACKEND.NODE);
  });

  /**
   * @target An empty saved node URL gives the network's default node
   * @expect empty and blank values give the default, any other value is kept;
   * the mainnet default is still the placeholder, so its warning still shows
   */
  it('uses the default node when the saved node URL is empty', () => {
    expect(loadNodeUrl('', DEFAULT_NODE.testnet)).toBe(DEFAULT_NODE.testnet);
    expect(loadNodeUrl('  ', DEFAULT_NODE.testnet)).toBe(DEFAULT_NODE.testnet);
    expect(loadNodeUrl('http://node:9153', DEFAULT_NODE.testnet)).toBe(
      'http://node:9153',
    );
    expect(isPlaceholderUrl(loadNodeUrl('', DEFAULT_NODE.mainnet))).toBe(true);
  });

  /**
   * @target Wallets with a label that is not a YOLO network are left out of
   * the active set and counted for the warning banner
   */
  it('leaves out wallets on unknown networks', () => {
    const wallets = [
      { id: 1, networkType: MAIN_NET_LABEL },
      { id: 2, networkType: 'Main Net' },
      { id: 3, networkType: TEST_NET_LABEL },
      { id: 4, networkType: 'Test Net' },
    ];
    const { known, unknown } = splitKnownNetworkWallets(wallets);
    expect(known.map((item) => item.id)).toEqual([1, 3]);
    expect(unknown).toBe(2);
    expect(wallets.length).toBe(4);
  });
});
