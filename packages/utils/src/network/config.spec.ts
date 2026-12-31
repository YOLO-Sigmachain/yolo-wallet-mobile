import { NetworkPrefix } from '@minotaur-ergo/ergo-lib';
import {
  MAIN_NET_LABEL,
  NETWORK_BACKEND,
  TEST_NET_LABEL,
} from '@minotaur-ergo/types';
import { describe, expect, it, vi } from 'vitest';

// Record the URL each node client is built with, so the setUrl test can check
// that a new client uses the new URL.
const nodeClientUrls = vi.hoisted(() => [] as Array<string>);
vi.mock('@rosen-clients/ergo-node', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@rosen-clients/ergo-node')>();
  return {
    ...actual,
    default: (url: string) => {
      nodeClientUrls.push(url);
      return actual.default(url);
    },
  };
});

import {
  APP_ID,
  APP_NAME,
  availableNetworks,
  BLOCK_TIME_SECONDS,
  BLOCKS_PER_DAY,
  BLOCKS_PER_YEAR,
  COIN_DECIMALS,
  DEFAULT_NETWORK_LABEL,
  EXPLORER_BACKEND_ENABLED,
  EXPLORER_URL_PLACEHOLDER,
  getChain,
  getChainStrict,
  getNetworkConfig,
  isKnownNetwork,
  isPlaceholderUrl,
  MAINNET_NODE_URL_PLACEHOLDER,
  PRICE_FEEDS_ENABLED,
  setUrl,
  STORAGE_RENT_PERIOD_BLOCKS,
  TICKER,
  YOLO_MAINNET,
  YOLO_NETWORKS,
  YOLO_TESTNET,
} from '../index';
import ErgoNodeNetwork from './node';

describe('YOLO chain config', () => {
  /**
   * @target Network prefixes match the YOLO chain
   * @expect mainnet 32, testnet 16, and Ergo mainnet (0) is not offered
   */
  it('uses prefix 32 for mainnet and 16 for testnet', () => {
    expect(YOLO_MAINNET.prefix).toBe(32);
    expect(NetworkPrefix.YoloMainnet).toBe(32);
    expect(YOLO_TESTNET.prefix).toBe(16);
    expect(YOLO_NETWORKS.map((item) => item.prefix).sort()).toEqual([16, 32]);
    expect(availableNetworks.map((item) => item.prefix).sort()).toEqual([
      16, 32,
    ]);
    expect(
      availableNetworks.some((item) => item.prefix === NetworkPrefix.Mainnet),
    ).toBe(false);
  });

  /**
   * @target Labels are YOLO labels, not upstream Minotaur labels
   */
  it('uses YOLO network labels', () => {
    expect(MAIN_NET_LABEL).toBe('YOLO Mainnet');
    expect(TEST_NET_LABEL).toBe('YOLO Testnet');
    expect(getChain(MAIN_NET_LABEL).prefix).toBe(32);
    expect(getChain(TEST_NET_LABEL).prefix).toBe(16);
    expect(isKnownNetwork(MAIN_NET_LABEL)).toBe(true);
    expect(isKnownNetwork(TEST_NET_LABEL)).toBe(true);
    expect(isKnownNetwork('Main Net')).toBe(false);
    expect(isKnownNetwork('Test Net')).toBe(false);
    expect(() => getNetworkConfig('Main Net')).toThrow();
    expect(DEFAULT_NETWORK_LABEL).toBe(TEST_NET_LABEL);
  });

  /**
   * @target getChainStrict refuses a label that is not a YOLO network
   * @scenario look up the upstream Ergo labels and an empty label
   * @expect getChainStrict throws; known labels resolve to their own chain
   */
  it('getChainStrict throws on an unknown label', () => {
    expect(() => getChainStrict('Main Net')).toThrow(/Unknown network/);
    expect(() => getChainStrict('Test Net')).toThrow(/Unknown network/);
    expect(() => getChainStrict('')).toThrow(/Unknown network/);
    expect(getChainStrict(MAIN_NET_LABEL).prefix).toBe(32);
    expect(getChainStrict(TEST_NET_LABEL).prefix).toBe(16);
  });

  /**
   * @target Default node URLs
   * @expect testnet the public testnet node over https, mainnet a placeholder
   * that never resolves
   */
  it('has the expected default node URLs', () => {
    expect(YOLO_TESTNET.defaultNodeUrl).toBe(
      'https://testnet-node.yolochain.org',
    );
    expect(YOLO_MAINNET.defaultNodeUrl).toBe(MAINNET_NODE_URL_PLACEHOLDER);
    expect(new URL(MAINNET_NODE_URL_PLACEHOLDER).hostname).toMatch(
      /\.invalid$/,
    );
    expect(isPlaceholderUrl(MAINNET_NODE_URL_PLACEHOLDER)).toBe(true);
    expect(isPlaceholderUrl(YOLO_TESTNET.defaultNodeUrl)).toBe(false);
    expect(isPlaceholderUrl('')).toBe(true);
    expect(isPlaceholderUrl('not a url')).toBe(true);
    expect(isPlaceholderUrl('https://node.example.org:9153')).toBe(false);
  });

  /**
   * @target Explorer link base
   * @expect testnet the public testnet explorer, mainnet still a placeholder,
   * and no Ergo host remains
   */
  it('has the expected explorer hosts and no Ergo explorer host', () => {
    expect(isPlaceholderUrl(EXPLORER_URL_PLACEHOLDER)).toBe(true);
    expect(getChain(MAIN_NET_LABEL).getExplorerFront()).toBe(
      EXPLORER_URL_PLACEHOLDER,
    );
    expect(getChain(TEST_NET_LABEL).getExplorerFront()).toBe(
      'https://testnet-explorer.yolochain.org',
    );
    for (const chain of availableNetworks) {
      expect(chain.getExplorerFront()).not.toContain('ergoplatform');
    }
  });

  /**
   * @target Block time constants for 30 second blocks
   */
  it('uses 2,880 blocks per day', () => {
    expect(BLOCK_TIME_SECONDS).toBe(30);
    expect(BLOCKS_PER_DAY).toBe(2880);
    expect(BLOCKS_PER_YEAR).toBe(1051200);
    expect(STORAGE_RENT_PERIOD_BLOCKS).toBe(1051200);
  });

  /**
   * @target Brand and coin values
   */
  it('has the YOLO brand values', () => {
    expect(APP_NAME).toBe('Yolo Mobile Wallet');
    expect(APP_ID).toBe('org.yolo.wallet');
    expect(TICKER).toBe('YOLO');
    expect(COIN_DECIMALS).toBe(9);
  });

  /**
   * @target Ergo-only services are off
   */
  it('disables price feeds and the explorer backend', () => {
    expect(PRICE_FEEDS_ENABLED).toBe(false);
    expect(EXPLORER_BACKEND_ENABLED).toBe(false);
  });

  /**
   * @target setUrl always builds a node client and picks up a new URL
   * @scenario
   * - set an explorer backend config, then change the node URL
   * @expect
   * - the network is an ErgoNodeNetwork built from the node URL
   * - a changed URL gives a new client (upstream kept the old one), and the
   *   new client is built with the new URL
   */
  it('always uses the node backend and applies URL changes', () => {
    const chain = getChain(TEST_NET_LABEL);
    setUrl(TEST_NET_LABEL, {
      backend: NETWORK_BACKEND.EXPLORER,
      explorer: 'https://explorer.example.org',
      node: 'http://127.0.0.1:9153',
    });
    const first = chain.getNetwork();
    expect(first).toBeInstanceOf(ErgoNodeNetwork);
    expect(nodeClientUrls.at(-1)).toBe('http://127.0.0.1:9153');
    const builtBefore = nodeClientUrls.length;
    setUrl(TEST_NET_LABEL, {
      backend: NETWORK_BACKEND.NODE,
      explorer: '',
      node: 'http://127.0.0.1:9153',
    });
    expect(chain.getNetwork()).toBe(first);
    expect(nodeClientUrls.length).toBe(builtBefore);
    setUrl(TEST_NET_LABEL, {
      backend: NETWORK_BACKEND.NODE,
      explorer: '',
      node: 'http://127.0.0.1:9082',
    });
    expect(chain.getNetwork()).not.toBe(first);
    expect(chain.getNetwork()).toBeInstanceOf(ErgoNodeNetwork);
    expect(nodeClientUrls.length).toBe(builtBefore + 1);
    expect(nodeClientUrls.at(-1)).toBe('http://127.0.0.1:9082');
  });
});
