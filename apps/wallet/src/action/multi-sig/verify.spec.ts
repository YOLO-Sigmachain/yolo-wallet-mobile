import * as wasm from '@minotaur-ergo/ergo-lib';
import {
  MAIN_NET_LABEL,
  NETWORK_BACKEND,
  StateWallet,
  WalletType,
} from '@minotaur-ergo/types';
import {
  fakeContext,
  getChain,
  setUrl,
  YOLO_MAINNET,
} from '@minotaur-ergo/utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { verifyExistingTx, verifyInputsOnNode, verifyNewTx } from './verify';

// ---- modules that pull in typeorm / capacitor / the redux store ----
vi.mock('@/action/db', () => ({}));
vi.mock('@/action/wallet', () => ({ getProver: async () => undefined }));
vi.mock('@/utils/browser', () => ({ default: () => undefined }));
vi.mock('@/action/multi-sig/store', () => ({
  fetchMultiSigRows: async () => [],
  storeMultiSigRow: async () => undefined,
  updateMultiSigRow: async () => undefined,
}));
// Public keys per input: one signer slot, not ours.
vi.mock('@/action/multi-sig/wallet-keys', () => ({
  getInputMap: () => ({}),
  getInputPks: async (
    _wallet: unknown,
    _signer: unknown,
    inputs: wasm.UnsignedInputs,
  ) => Array.from({ length: inputs.len() }, () => ['02'.padEnd(66, '0')]),
  getMyInputPks: async () => [],
}));

const address = wasm.SecretKey.dlog_from_bytes(
  Uint8Array.from(Buffer.alloc(32, 21)),
)
  .get_address()
  .to_base58(YOLO_MAINNET.prefix);

const makeBox = (value: bigint, txByte: string) =>
  new wasm.ErgoBox(
    wasm.BoxValue.from_i64(wasm.I64.from_str(value.toString())),
    100,
    wasm.Contract.pay_to_address(wasm.Address.from_base58(address)),
    wasm.TxId.from_str(txByte.repeat(64)),
    0,
    new wasm.Tokens(),
  );

const reducedSpending = (box: wasm.ErgoBox) => {
  const boxes = wasm.ErgoBoxes.empty();
  boxes.add(box);
  const outputs = wasm.ErgoBoxCandidates.empty();
  outputs.add(
    new wasm.ErgoBoxCandidateBuilder(
      wasm.BoxValue.from_i64(
        wasm.I64.from_str(
          (BigInt(box.value().as_i64().to_str()) - 1_100_000n).toString(),
        ),
      ),
      wasm.Contract.pay_to_address(wasm.Address.from_base58(address)),
      200,
    ).build(),
  );
  const unsigned = wasm.TxBuilder.new(
    new wasm.BoxSelection(boxes, new wasm.ErgoBoxAssetsDataList()),
    outputs,
    200,
    wasm.BoxValue.from_i64(wasm.I64.from_str('1100000')),
    wasm.Address.from_base58(address),
  ).build();
  return wasm.ReducedTransaction.from_unsigned_tx(
    unsigned,
    boxes,
    wasm.ErgoBoxes.empty(),
    fakeContext(),
  );
};

const wallet: StateWallet = {
  id: 1,
  name: 'multi-sig',
  networkType: MAIN_NET_LABEL,
  seed: '',
  xPub: '',
  type: WalletType.MultiSig,
  requiredSign: 2,
  version: 1,
  balance: '0',
  tokens: [],
  addresses: [],
  flags: [],
  archived: false,
  favorite: false,
  showTxDetails: false,
};

const supplied = makeBox(1_000_000_000n, 'a');
const tx = reducedSpending(supplied);
const hints = [['']];

let nodeLookup: (boxId: string) => Promise<wasm.ErgoBox | undefined>;

beforeEach(() => {
  setUrl(MAIN_NET_LABEL, {
    backend: NETWORK_BACKEND.NODE,
    node: 'http://127.0.0.1:1',
    explorer: '',
  });
  const network = getChain(MAIN_NET_LABEL).getNetwork();
  network.getBoxById = (boxId: string) => nodeLookup(boxId);
  // node identity probe: a YOLO mainnet node accepts a prefix-32 address
  network.getAddressInfo = async () => ({ nanoErgs: 0n, tokens: [] });
});

afterEach(() => vi.useRealTimers());

describe('multi-sig input check against the YOLO node', () => {
  /**
   * @target Control: an input the node holds byte-for-byte is accepted
   */
  it('accepts inputs that match the node', async () => {
    const asked: Array<string> = [];
    nodeLookup = async (boxId) => {
      asked.push(boxId);
      return wasm.ErgoBox.sigma_parse_bytes(supplied.sigma_serialize_bytes());
    };
    const result = await verifyNewTx(tx, [supplied], hints, wallet, wallet);
    expect(result).toEqual({ valid: true, message: '' });
    expect(asked).toEqual([supplied.box_id().to_str()]);
  });

  /**
   * @target An input the node does not know (an Ergo box) is refused
   * @scenario the node returns nothing, or answers 404
   */
  it('refuses an input unknown to the node', async () => {
    nodeLookup = async () => undefined;
    const result = await verifyNewTx(tx, [supplied], hints, wallet, wallet);
    expect(result.valid).toBe(false);
    expect(result.message).toMatch(/not an unspent box on the YOLO node/);

    nodeLookup = async () => {
      throw { response: { status: 404 } };
    };
    const notFound = await verifyNewTx(tx, [supplied], hints, wallet, wallet);
    expect(notFound.valid).toBe(false);
    expect(notFound.message).toMatch(/not an unspent box on the YOLO node/);

    const existing = await verifyExistingTx(
      tx,
      [supplied],
      hints,
      wallet,
      wallet,
      [],
    );
    expect(existing.valid).toBe(false);
    expect(existing.message).toMatch(/not an unspent box on the YOLO node/);
  });

  /**
   * @target A node box that differs from the supplied box is refused
   */
  it('refuses when the node box differs from the supplied box', async () => {
    const different = makeBox(2_000_000_000n, 'b');
    nodeLookup = async () => different;
    const result = await verifyNewTx(tx, [supplied], hints, wallet, wallet);
    expect(result.valid).toBe(false);
    expect(result.message).toMatch(/does not match the box on the YOLO node/);
    const existing = await verifyExistingTx(
      tx,
      [supplied],
      hints,
      wallet,
      wallet,
      [],
    );
    expect(existing.valid).toBe(false);
    expect(existing.message).toMatch(/does not match/);
  });

  /**
   * @target Fail closed: when the node cannot be reached, refuse
   */
  it('refuses when the node cannot be reached', async () => {
    nodeLookup = async () => {
      throw new Error('connect ECONNREFUSED 127.0.0.1:1');
    };
    const result = await verifyNewTx(tx, [supplied], hints, wallet, wallet);
    expect(result.valid).toBe(false);
    expect(result.message).toMatch(/Could not check the transaction inputs/);
    const existing = await verifyExistingTx(
      tx,
      [supplied],
      hints,
      wallet,
      wallet,
      [],
    );
    expect(existing.valid).toBe(false);
    expect(existing.message).toMatch(/Could not check/);
  });

  /**
   * @target A node request that never answers does not hang the check
   * @expect after 10 s the check refuses as "could not check"
   */
  it('refuses after a 10 s timeout when the node does not answer', async () => {
    vi.useFakeTimers();
    nodeLookup = () => new Promise(() => undefined);
    const pending = verifyInputsOnNode(
      tx.unsigned_tx().inputs(),
      [supplied],
      MAIN_NET_LABEL,
    );
    await vi.advanceTimersByTimeAsync(10_000);
    const result = await pending;
    expect(result.valid).toBe(false);
    expect(result.nodeUnreachable).toBe(true);
    expect(result.message).toMatch(/Could not check the transaction inputs/);
  });

  /**
   * @target An Ergo mainnet node is refused before any box is looked up
   * @scenario the node is set to an Ergo node (http://127.0.0.1:9053). It
   * holds the same boxes, but answers 400 to a YOLO mainnet address
   * @expect refused with the node identity message; no box lookup
   */
  it('refuses a node that is not a YOLO mainnet node', async () => {
    setUrl(MAIN_NET_LABEL, {
      backend: NETWORK_BACKEND.NODE,
      node: 'http://127.0.0.1:9053',
      explorer: '',
    });
    const network = getChain(MAIN_NET_LABEL).getNetwork();
    const asked: Array<string> = [];
    network.getBoxById = async (boxId: string) => {
      asked.push(boxId);
      return wasm.ErgoBox.sigma_parse_bytes(supplied.sigma_serialize_bytes());
    };
    network.getAddressInfo = async () => {
      throw { response: { status: 400 } };
    };
    const result = await verifyNewTx(tx, [supplied], hints, wallet, wallet);
    expect(result.valid).toBe(false);
    expect(result.message).toMatch(/is not a YOLO Mainnet node/);
    expect(asked).toEqual([]);
  });

  /**
   * @target A wallet with an unknown network label is refused
   * @expect getChainStrict throws, so verification rejects
   */
  it('refuses a wallet on an unknown network', async () => {
    nodeLookup = async () => supplied;
    await expect(
      verifyNewTx(
        tx,
        [supplied],
        hints,
        { ...wallet, networkType: 'Main Net' },
        wallet,
      ),
    ).rejects.toThrow(/Unknown network/);
  });
});
