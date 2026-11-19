import * as wasm from '@minotaur-ergo/ergo-lib';
import {
  MAIN_NET_LABEL,
  NETWORK_BACKEND,
  StateWallet,
  TEST_NET_LABEL,
  WalletType,
} from '@minotaur-ergo/types';
import {
  fakeContext,
  getChain,
  MAINNET_NODE_URL_PLACEHOLDER,
  setUrl,
  YOLO_MAINNET,
} from '@minotaur-ergo/utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  checkColdSignInputs,
  checkColdSignRequest,
  COLD_SIGN_CHAIN_WARNING,
  COLD_SIGN_NODE_UNREACHABLE,
  findColdSignWallet,
} from './coldSignWallet';

// ---- modules that pull in typeorm / capacitor / the redux store ----
vi.mock('@/action/db', () => ({}));
vi.mock('@/action/wallet', () => ({ getProver: async () => undefined }));
vi.mock('@/utils/browser', () => ({ default: () => undefined }));
vi.mock('@/action/multi-sig/store', () => ({
  fetchMultiSigRows: async () => [],
  storeMultiSigRow: async () => undefined,
  updateMultiSigRow: async () => undefined,
}));
vi.mock('@/action/multi-sig/wallet-keys', () => ({
  getInputMap: () => ({}),
  getInputPks: async () => [],
  getMyInputPks: async () => [],
}));

// The same key gives a YOLO address ("5...") and an Ergo address ("9...").
const secret = wasm.SecretKey.dlog_from_bytes(
  Uint8Array.from(Buffer.alloc(32, 11)),
);
const yoloAddress = secret.get_address().to_base58(YOLO_MAINNET.prefix);
const ergoAddress = secret.get_address().to_base58(wasm.NetworkPrefix.Mainnet);
const otherYoloAddress = wasm.SecretKey.dlog_from_bytes(
  Uint8Array.from(Buffer.alloc(32, 12)),
)
  .get_address()
  .to_base58(YOLO_MAINNET.prefix);

const wallet = (
  id: number,
  addresses: Array<string>,
  networkType = MAIN_NET_LABEL,
  type = WalletType.Normal,
): StateWallet => ({
  id,
  name: `wallet ${id}`,
  networkType,
  seed: '',
  xPub: '',
  type,
  requiredSign: 1,
  version: 1,
  balance: '0',
  tokens: [],
  addresses: addresses.map((address, idx) => ({
    id: id * 100 + idx,
    name: '',
    address,
    path: '',
    idx,
    balance: '0',
    walletId: id,
    proceedHeight: 0,
    tokens: [],
    isDefault: idx === 0,
  })),
  flags: [],
  archived: false,
  favorite: false,
  showTxDetails: false,
});

const request = (sender?: string) => ({
  reducedTx: '',
  inputs: [],
  ...(sender === undefined ? {} : { sender }),
});

describe('cold signing request wallet selection', () => {
  it('starts with an Ergo and a YOLO address for the same key', () => {
    expect(ergoAddress.startsWith('9')).toBe(true);
    expect(yoloAddress.startsWith('9')).toBe(false);
  });

  /**
   * @target A request without a sender is refused
   * @scenario the wallet holds the address the inputs belong to (as in the
   * upstream no-sender matching), but the request has no sender field
   * @expect no wallet, an error
   */
  it('refuses a request without sender', () => {
    const result = findColdSignWallet(request(), [wallet(1, [yoloAddress])]);
    expect(result.wallet).toBeUndefined();
    expect(result.error).toMatch(/no sender/);
    expect(
      findColdSignWallet(request(''), [wallet(1, [yoloAddress])]).wallet,
    ).toBeUndefined();
  });

  /**
   * @target An Ergo ("9...") sender is refused even if a wallet lists it
   * @scenario a wallet row carries the Ergo-encoded address (for example a
   * read-only wallet stored before the prefix check)
   * @expect no wallet, a prefix error
   */
  it('refuses an Ergo sender address', () => {
    const result = findColdSignWallet(request(ergoAddress), [
      wallet(1, [ergoAddress]),
    ]);
    expect(result.wallet).toBeUndefined();
    expect(result.error).toMatch(/not a YOLO address/);
  });

  /**
   * @target A testnet wallet does not accept a mainnet sender
   */
  it('refuses a sender with the wrong YOLO prefix for the wallet', () => {
    const result = findColdSignWallet(request(yoloAddress), [
      wallet(1, [yoloAddress], TEST_NET_LABEL),
    ]);
    expect(result.wallet).toBeUndefined();
    expect(result.error).toMatch(/not a YOLO address/);
  });

  /**
   * @target A sender that no wallet holds is refused
   */
  it('refuses a sender that is not in any wallet', () => {
    const result = findColdSignWallet(request(otherYoloAddress), [
      wallet(1, [yoloAddress]),
    ]);
    expect(result.wallet).toBeUndefined();
    expect(result.error).toMatch(/does not belong/);
  });

  /**
   * @target A wallet with an unknown network label is refused
   */
  it('refuses a wallet on an unknown network', () => {
    const result = findColdSignWallet(request(yoloAddress), [
      wallet(1, [yoloAddress], 'Main Net'),
    ]);
    expect(result.wallet).toBeUndefined();
  });

  /**
   * @target A YOLO sender of one of the wallets selects that wallet
   */
  it('selects the wallet that holds a valid YOLO sender', () => {
    const wallets = [wallet(1, [otherYoloAddress]), wallet(2, [yoloAddress])];
    const result = findColdSignWallet(request(yoloAddress), wallets);
    expect(result.error).toBe('');
    expect(result.wallet?.id).toBe(2);
  });

  /**
   * @target A request naming a multi-sig wallet is refused
   * @scenario sender is a YOLO address of the victim's multi-sig wallet; the
   * reduced tx would be stored and signed by the MultiSig branch without the
   * node check
   * @expect no wallet, an error
   */
  it('refuses a request whose sender is a multi-sig wallet address', () => {
    const result = findColdSignWallet(request(yoloAddress), [
      wallet(7, [yoloAddress], MAIN_NET_LABEL, WalletType.MultiSig),
    ]);
    expect(result.wallet).toBeUndefined();
    expect(result.error).toMatch(/multi-sig/);
  });

  it('has the chain warning text', () => {
    expect(COLD_SIGN_CHAIN_WARNING).toBe(
      'This device cannot check which chain a transaction is for. YOLO and Ergo use the same keys. Only sign requests from your own YOLO wallet.',
    );
  });
});

// ---- inputs bound to the reduced transaction, and the node check ----

const makeBox = (value: bigint, owner: string, txByte: string) =>
  new wasm.ErgoBox(
    wasm.BoxValue.from_i64(wasm.I64.from_str(value.toString())),
    100,
    wasm.Contract.pay_to_address(wasm.Address.from_base58(owner)),
    wasm.TxId.from_str(txByte.repeat(64)),
    0,
    new wasm.Tokens(),
  );

const reducedSpending = (boxList: Array<wasm.ErgoBox>, owner: string) => {
  const boxes = wasm.ErgoBoxes.empty();
  boxList.forEach((item) => boxes.add(item));
  const total = boxList
    .map((item) => BigInt(item.value().as_i64().to_str()))
    .reduce((a, b) => a + b, 0n);
  const outputs = wasm.ErgoBoxCandidates.empty();
  outputs.add(
    new wasm.ErgoBoxCandidateBuilder(
      wasm.BoxValue.from_i64(
        wasm.I64.from_str((total - 1_100_000n).toString()),
      ),
      wasm.Contract.pay_to_address(wasm.Address.from_base58(owner)),
      200,
    ).build(),
  );
  const unsigned = wasm.TxBuilder.new(
    new wasm.BoxSelection(boxes, new wasm.ErgoBoxAssetsDataList()),
    outputs,
    200,
    wasm.BoxValue.from_i64(wasm.I64.from_str('1100000')),
    wasm.Address.from_base58(owner),
  ).build();
  return wasm.ReducedTransaction.from_unsigned_tx(
    unsigned,
    boxes,
    wasm.ErgoBoxes.empty(),
    fakeContext(),
  );
};

const encode = (box: wasm.ErgoBox) =>
  Buffer.from(box.sigma_serialize_bytes()).toString('base64');
const encodeTx = (tx: wasm.ReducedTransaction) =>
  Buffer.from(tx.sigma_serialize_bytes()).toString('base64');

// The victim's own key: the box is an Ergo box (or a YOLO one) at that key.
const ownBox = makeBox(1_000_000_000n, yoloAddress, 'a');
const ownTx = reducedSpending([ownBox], yoloAddress);
const signer = wallet(1, [yoloAddress]);

describe('cold signing request inputs', () => {
  /**
   * @target Every reduced input needs a supplied box
   * @scenario inputs empty, so the displayed amounts would be empty
   * @expect refused
   */
  it('refuses a request without the input boxes', () => {
    const result = checkColdSignInputs(ownTx, [], signer);
    expect(result.error).toMatch(/does not include the box of input/);
  });

  /**
   * @target The supplied box must be the input box (id from its bytes)
   * @scenario the request carries another box of the same wallet
   * @expect refused
   */
  it('refuses a supplied box that is not the input box', () => {
    const other = makeBox(5_000_000_000n, yoloAddress, 'b');
    const result = checkColdSignInputs(ownTx, [encode(other)], signer);
    expect(result.error).toMatch(/does not include the box of input/);
  });

  /**
   * @target Every supplied box must belong to the selected wallet
   * @scenario the transaction also spends a box of another key
   * @expect refused
   */
  it('refuses a supplied box at an address outside the wallet', () => {
    const foreign = makeBox(2_000_000_000n, otherYoloAddress, 'c');
    const tx = reducedSpending([ownBox, foreign], yoloAddress);
    const result = checkColdSignInputs(
      tx,
      [encode(ownBox), encode(foreign)],
      signer,
    );
    expect(result.error).toMatch(/does not belong to this wallet/);
  });

  it('accepts the input boxes of the wallet', () => {
    const result = checkColdSignInputs(ownTx, [encode(ownBox)], signer);
    expect(result.error).toBe('');
    expect(result.boxes.map((item) => item.box_id().to_str())).toEqual([
      ownBox.box_id().to_str(),
    ]);
  });
});

describe('cold signing request node check', () => {
  const NODE = 'http://127.0.0.1:3';
  let asked: Array<string>;
  let nodeLookup: (boxId: string) => Promise<wasm.ErgoBox | undefined>;
  const scanned = {
    sender: yoloAddress,
    reducedTx: encodeTx(ownTx),
    inputs: [encode(ownBox)],
  };
  const nodeUrl = (url: string) => () => url;

  beforeEach(() => {
    asked = [];
    setUrl(MAIN_NET_LABEL, {
      backend: NETWORK_BACKEND.NODE,
      node: NODE,
      explorer: '',
    });
    const network = getChain(MAIN_NET_LABEL).getNetwork();
    network.getBoxById = (boxId: string) => {
      asked.push(boxId);
      return nodeLookup(boxId);
    };
    network.getAddressInfo = async () => ({ nanoErgs: 0n, tokens: [] });
  });
  afterEach(() => vi.useRealTimers());

  /**
   * @target Online with a node set: an input the node does not hold is
   * refused
   * @scenario a crafted request over the victim's Ergo box
   * @expect refused; the node was asked
   */
  it('refuses inputs the node does not hold when online', async () => {
    nodeLookup = async () => undefined;
    const result = await checkColdSignRequest(
      scanned,
      [signer],
      true,
      nodeUrl(NODE),
    );
    expect(result.wallet).toBeUndefined();
    expect(result.error).toMatch(/not an unspent box on the YOLO node/);
    expect(asked).toEqual([ownBox.box_id().to_str()]);
  });

  /**
   * @target Online with a node set: a node that can not be asked refuses
   * @expect refused with the plain "could not ask" message
   */
  it('refuses when online and the node can not be asked', async () => {
    nodeLookup = async () => {
      throw new Error('connect ECONNREFUSED');
    };
    const result = await checkColdSignRequest(
      scanned,
      [signer],
      true,
      nodeUrl(NODE),
    );
    expect(result.wallet).toBeUndefined();
    expect(result.error).toBe(COLD_SIGN_NODE_UNREACHABLE);
  });

  it('refuses after 10 s when online and the node does not answer', async () => {
    vi.useFakeTimers();
    nodeLookup = () => new Promise(() => undefined);
    const pending = checkColdSignRequest(
      scanned,
      [signer],
      true,
      nodeUrl(NODE),
    );
    await vi.advanceTimersByTimeAsync(10_000);
    const result = await pending;
    expect(result.error).toBe(COLD_SIGN_NODE_UNREACHABLE);
  });

  it('accepts inputs that match the node and marks them checked', async () => {
    nodeLookup = async () =>
      wasm.ErgoBox.sigma_parse_bytes(ownBox.sigma_serialize_bytes());
    const result = await checkColdSignRequest(
      scanned,
      [signer],
      true,
      nodeUrl(NODE),
    );
    expect(result.error).toBe('');
    expect(result.wallet?.id).toBe(1);
    expect(result.nodeChecked).toBe(true);
  });

  /**
   * @target Offline, or no node set: warning-only mode, no node request
   */
  it('does not ask the node when offline or with the placeholder node', async () => {
    nodeLookup = async () => undefined;
    for (const [online, url] of [
      [false, NODE],
      [true, MAINNET_NODE_URL_PLACEHOLDER],
    ] as Array<[boolean, string]>) {
      const result = await checkColdSignRequest(
        scanned,
        [signer],
        online,
        nodeUrl(url),
      );
      expect(result.error).toBe('');
      expect(result.wallet?.id).toBe(1);
      expect(result.nodeChecked).toBe(false);
    }
    expect(asked).toEqual([]);
  });

  /**
   * @target The local checks also apply offline
   */
  it('refuses a request without input boxes when offline', async () => {
    const result = await checkColdSignRequest(
      { ...scanned, inputs: [] },
      [signer],
      false,
      nodeUrl(NODE),
    );
    expect(result.wallet).toBeUndefined();
    expect(result.error).toMatch(/does not include the box of input/);
  });
});
