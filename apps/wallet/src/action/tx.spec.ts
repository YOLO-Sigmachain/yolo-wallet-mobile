import * as wasm from '@minotaur-ergo/ergo-lib';
import {
  MAIN_NET_LABEL,
  NETWORK_BACKEND,
  TEST_NET_LABEL,
} from '@minotaur-ergo/types';
import {
  getChain,
  NodeIdentityError,
  setUrl,
  YOLO_MAINNET,
} from '@minotaur-ergo/utils';
import { describe, expect, it, vi } from 'vitest';

import { generateCandidates, openTxInBrowser, sendSignedTx } from './tx';

const opened = vi.hoisted(() => [] as Array<string>);

// ---- modules that pull in typeorm / capacitor ----
vi.mock('@/action/db', () => ({}));
vi.mock('@/action/wallet', () => ({ getProver: async () => undefined }));
vi.mock('@/utils/browser', () => ({
  default: (url: string) => opened.push(url),
}));

const addressFor = (seed: number, prefix: wasm.NetworkPrefix) =>
  wasm.SecretKey.dlog_from_bytes(Uint8Array.from(Buffer.alloc(32, seed)))
    .get_address()
    .to_base58(prefix);

describe('send candidates', () => {
  /**
   * @target A send never pays an Ergo ("9...") address
   * @scenario two receivers, the second an Ergo mainnet address
   * @expect generateCandidates throws naming the address
   */
  it('refuses an Ergo recipient', () => {
    const ergo = addressFor(9, wasm.NetworkPrefix.Mainnet);
    expect(ergo.startsWith('9')).toBe(true);
    const receivers = [
      {
        address: addressFor(2, YOLO_MAINNET.prefix),
        amount: 10_000_000n,
        tokens: [],
      },
      { address: ergo, amount: 10_000_000n, tokens: [] },
    ];
    expect(() =>
      generateCandidates(100, receivers, YOLO_MAINNET.prefix),
    ).toThrow(`Invalid receiver address: ${ergo}`);
  });

  it('refuses a YOLO testnet recipient on mainnet', () => {
    const receivers = [
      {
        address: addressFor(2, wasm.NetworkPrefix.Testnet),
        amount: 10_000_000n,
        tokens: [],
      },
    ];
    expect(() =>
      generateCandidates(100, receivers, YOLO_MAINNET.prefix),
    ).toThrow(/Invalid receiver address/);
  });

  it('builds candidates for YOLO recipients', () => {
    const receivers = [
      {
        address: addressFor(2, YOLO_MAINNET.prefix),
        amount: 10_000_000n,
        tokens: [],
      },
    ];
    const candidates = generateCandidates(100, receivers, YOLO_MAINNET.prefix);
    expect(candidates.length).toBe(1);
    expect(candidates[0].value().as_i64().to_str()).toBe('10000000');
  });
});

describe('sending a signed transaction', () => {
  const signed = {} as wasm.Transaction;
  const nodeAt = (url: string, acceptsYoloAddress: boolean) => {
    setUrl(MAIN_NET_LABEL, {
      backend: NETWORK_BACKEND.NODE,
      node: url,
      explorer: '',
    });
    const network = getChain(MAIN_NET_LABEL).getNetwork();
    const sent: Array<unknown> = [];
    network.sendTx = async (tx) => {
      sent.push(tx);
      return { txId: 'id' };
    };
    network.getAddressInfo = async () => {
      if (!acceptsYoloAddress) throw { response: { status: 400 } };
      return { nanoErgs: 0n, tokens: [] };
    };
    return sent;
  };

  /**
   * @target A transaction is never sent to a node that is not a YOLO node
   * @scenario the mainnet node is an Ergo node (answers 400 to a YOLO
   * mainnet address)
   * @expect NodeIdentityError, nothing sent
   */
  it('refuses to send to a node that is not a YOLO mainnet node', async () => {
    const sent = nodeAt('http://127.0.0.1:9053', false);
    await expect(sendSignedTx(MAIN_NET_LABEL, signed)).rejects.toBeInstanceOf(
      NodeIdentityError,
    );
    expect(sent).toEqual([]);
  });

  it('sends to a YOLO mainnet node', async () => {
    const sent = nodeAt('http://127.0.0.1:9153', true);
    await expect(sendSignedTx(MAIN_NET_LABEL, signed)).resolves.toEqual({
      txId: 'id',
    });
    expect(sent).toEqual([signed]);
  });
});

describe('transaction link', () => {
  /**
   * @target The link uses the YOLO explorer's page shape, /tx/{id}
   * @expect testnet opens the transaction page; mainnet has no explorer yet,
   * so nothing is opened
   */
  it('opens the explorer page of a transaction', () => {
    const txId = 'a'.repeat(64);
    openTxInBrowser(MAIN_NET_LABEL, txId);
    expect(opened).toEqual([]);
    openTxInBrowser(TEST_NET_LABEL, txId);
    expect(opened).toEqual([
      `https://testnet-explorer.yolochain.org/tx/${txId}`,
    ]);
  });
});
