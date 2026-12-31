import * as wasm from '@minotaur-ergo/ergo-lib';
import { MAIN_NET_LABEL } from '@minotaur-ergo/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { isValidAddress } from '../wasm';
import { YOLO_MAINNET, YOLO_TESTNET, YoloNetworkConfig } from './config';
import {
  checkNodeIdentity,
  clearNodeIdentityCache,
  NODE_REQUEST_TIMEOUT_MS,
  verifyNodeIdentity,
} from './identity';
import ErgoNodeNetwork from './node';

const GENESIS = 'a'.repeat(64);

// Block 1 of the public YOLO testnet.
const TESTNET_GENESIS =
  '766a3b2b89e7def1ec3718a304685f42f1924c07fdd39cce012b7cf3901df76b';

// A node network whose two identity requests are stubbed.
const stubNode = (
  url: string,
  answers: {
    headerIds?: () => Promise<Array<string>>;
    balance?: (address: string) => Promise<unknown>;
  },
) => {
  const network = new ErgoNodeNetwork(url);
  const asked: Array<string> = [];
  network.getHeaderIdsAt = async (height: number) => {
    asked.push(`blocks/at/${height}`);
    if (!answers.headerIds) throw new Error('not stubbed');
    return answers.headerIds();
  };
  network.getAddressInfo = (async (address: string) => {
    asked.push(`balance ${address}`);
    if (!answers.balance) throw new Error('not stubbed');
    return answers.balance(address);
  }) as ErgoNodeNetwork['getAddressInfo'];
  return { network, asked };
};

const badRequest = () => {
  throw { response: { status: 400 } };
};

beforeEach(() => clearNodeIdentityCache());
afterEach(() => vi.useRealTimers());

describe('node identity check', () => {
  it('has the testnet genesis header id, and none for mainnet yet', () => {
    expect(YOLO_MAINNET.genesisHeaderId).toBeUndefined();
    expect(YOLO_TESTNET.genesisHeaderId).toBe(TESTNET_GENESIS);
  });

  /**
   * @target A YOLO mainnet node accepts the prefix-32 probe address
   * @expect valid; the probe is a valid YOLO mainnet address; the result is
   * cached per URL, so a second check does not ask the node again
   */
  it('accepts a mainnet node that accepts a YOLO mainnet address', async () => {
    const { network, asked } = stubNode('http://yolo-node:9153', {
      balance: async () => ({ nanoErgs: 0n, tokens: [] }),
    });
    const result = await checkNodeIdentity(YOLO_MAINNET, network);
    expect(result).toEqual({ valid: true, unreachable: false, message: '' });
    expect(asked.length).toBe(1);
    const probe = asked[0].replace('balance ', '');
    expect(isValidAddress(probe, wasm.NetworkPrefix.YoloMainnet)).toBe(true);
    expect(
      wasm.Address.from_base58(probe).to_base58(wasm.NetworkPrefix.Mainnet),
    ).not.toBe(probe);
    expect((await checkNodeIdentity(YOLO_MAINNET, network)).valid).toBe(true);
    expect(asked.length).toBe(1);
  });

  /**
   * @target An Ergo mainnet node is refused on YOLO mainnet
   * @scenario the user sets http://127.0.0.1:9053 (an Ergo node); it answers
   * 400 to the prefix-32 address
   * @expect invalid, not "unreachable", plain message
   */
  it('refuses a mainnet node that rejects a YOLO mainnet address', async () => {
    const { network } = stubNode('http://127.0.0.1:9053', {
      balance: async () => badRequest(),
    });
    const result = await checkNodeIdentity(YOLO_MAINNET, network);
    expect(result.valid).toBe(false);
    expect(result.unreachable).toBe(false);
    expect(result.message).toMatch(
      /is not a YOLO Mainnet node: it does not accept YOLO Mainnet addresses/,
    );
  });

  /**
   * @target A node that cannot be asked is refused and not cached
   */
  it('refuses when the node cannot be asked, and asks again later', async () => {
    let up = false;
    const { network, asked } = stubNode('http://yolo-node-down:9153', {
      balance: async () => {
        if (!up) throw new Error('connect ECONNREFUSED');
        return { nanoErgs: 0n, tokens: [] };
      },
    });
    const result = await checkNodeIdentity(YOLO_MAINNET, network);
    expect(result.valid).toBe(false);
    expect(result.unreachable).toBe(true);
    expect(result.message).toMatch(/Could not ask the node/);
    up = true;
    expect((await checkNodeIdentity(YOLO_MAINNET, network)).valid).toBe(true);
    expect(asked.length).toBe(2);
  });

  /**
   * @target A node that never answers does not hang the check
   * @expect after NODE_REQUEST_TIMEOUT_MS (10 s) the check is "unreachable"
   */
  it('times out after 10 s', async () => {
    expect(NODE_REQUEST_TIMEOUT_MS).toBe(10_000);
    vi.useFakeTimers();
    const { network } = stubNode('http://yolo-node-slow:9153', {
      balance: () => new Promise(() => undefined),
    });
    const pending = checkNodeIdentity(YOLO_MAINNET, network);
    await vi.advanceTimersByTimeAsync(NODE_REQUEST_TIMEOUT_MS);
    const result = await pending;
    expect(result.valid).toBe(false);
    expect(result.unreachable).toBe(true);
  });

  /**
   * @target With genesisHeaderId set, the block id at height 1 must match
   * @scenario a testnet config with a genesis id: a node with another block
   * at height 1, then a node with the right one
   * @expect the first is refused, the second accepted; only /blocks/at/1 is
   * asked (testnet has no address probe)
   */
  it('checks the block id at height 1 when genesisHeaderId is set', async () => {
    const config: YoloNetworkConfig = {
      ...YOLO_TESTNET,
      genesisHeaderId: GENESIS,
    };
    const wrong = stubNode('http://ergo-testnet:9052', {
      headerIds: async () => ['b'.repeat(64)],
    });
    const refused = await checkNodeIdentity(config, wrong.network);
    expect(refused.valid).toBe(false);
    expect(refused.unreachable).toBe(false);
    expect(refused.message).toMatch(/is not the YOLO Testnet genesis block/);

    const right = stubNode('http://yolo-testnet:9153', {
      headerIds: async () => [GENESIS],
    });
    expect((await checkNodeIdentity(config, right.network)).valid).toBe(true);
    expect(right.asked).toEqual(['blocks/at/1']);
  });

  /**
   * @target On mainnet with genesisHeaderId set, both checks run
   */
  it('runs the genesis and address checks on mainnet', async () => {
    const config: YoloNetworkConfig = {
      ...YOLO_MAINNET,
      genesisHeaderId: GENESIS,
    };
    const ok = stubNode('http://yolo-mainnet:9153', {
      headerIds: async () => [GENESIS],
      balance: async () => ({ nanoErgs: 0n, tokens: [] }),
    });
    expect((await checkNodeIdentity(config, ok.network)).valid).toBe(true);
    expect(ok.asked.length).toBe(2);

    const ergo = stubNode('http://ergo-mainnet:9053', {
      headerIds: async () => ['c'.repeat(64)],
      balance: async () => badRequest(),
    });
    expect((await checkNodeIdentity(config, ergo.network)).valid).toBe(false);
  });

  /**
   * @target The YOLO testnet config is checked against its genesis block
   * @scenario a node with another block at height 1, then a YOLO testnet node
   * @expect the first is refused, the second accepted
   */
  it('checks a testnet node against the testnet genesis block', async () => {
    const other = stubNode('http://127.0.0.1:9052', {
      headerIds: async () => ['b'.repeat(64)],
    });
    const refused = await checkNodeIdentity(YOLO_TESTNET, other.network);
    expect(refused.valid).toBe(false);
    expect(refused.unreachable).toBe(false);

    const yolo = stubNode('http://127.0.0.1:9153', {
      headerIds: async () => [TESTNET_GENESIS],
    });
    expect((await checkNodeIdentity(YOLO_TESTNET, yolo.network)).valid).toBe(
      true,
    );
    expect(yolo.asked).toEqual(['blocks/at/1']);
  });

  /**
   * @target A testnet config without a genesis id: no check and no request
   */
  it('does not check a testnet node when genesisHeaderId is unset', async () => {
    const config: YoloNetworkConfig = {
      ...YOLO_TESTNET,
      genesisHeaderId: undefined,
    };
    const { network, asked } = stubNode('http://127.0.0.1:9052', {});
    expect((await checkNodeIdentity(config, network)).valid).toBe(true);
    expect(asked).toEqual([]);
  });

  /**
   * @target An unknown network label is refused
   */
  it('refuses an unknown network', async () => {
    expect((await verifyNodeIdentity('Main Net')).valid).toBe(false);
    expect(MAIN_NET_LABEL).toBe(YOLO_MAINNET.label);
  });
});
