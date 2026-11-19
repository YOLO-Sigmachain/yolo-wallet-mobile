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
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { commit } from './commit';
import { sign } from './sign';
import { multiSigStoreNewTx } from './store';

// ---- modules that pull in typeorm / capacitor / the redux store ----
const db = vi.hoisted(() => ({
  insertMultiSigRow: vi.fn(async () => ({ id: 1 })),
  insertMultiSigTx: vi.fn(async () => undefined),
  insertMultiSigInputs: vi.fn(async () => undefined),
}));
vi.mock('@/action/db', () => ({
  MultiStoreDbAction: { getInstance: () => db },
  MultiSigDbAction: { getInstance: () => ({}) },
  BoxDbAction: { getInstance: () => ({}) },
}));
const getProver = vi.hoisted(() =>
  vi.fn(async () => {
    throw new Error('prover reached');
  }),
);
vi.mock('@/action/wallet', () => ({ getProver }));
vi.mock('@/utils/browser', () => ({ default: () => undefined }));
vi.mock('@/store', () => ({
  default: { getState: () => ({}), dispatch: () => undefined },
}));
vi.mock('@/store/reducer/config', () => ({
  setMultiSigLoadedTime: () => ({ type: 'noop' }),
}));
vi.mock('@/action/multi-sig/wallet-keys', () => ({
  getInputMap: () => ({}),
  getInputPks: async () => [],
  getMyInputPks: async () => [],
}));

const address = wasm.SecretKey.dlog_from_bytes(
  Uint8Array.from(Buffer.alloc(32, 31)),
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

// An Ergo box: same keys, valid on Ergo, unknown to the YOLO node.
const ergoBox = makeBox(1_000_000_000n, 'e');
const tx = reducedSpending(ergoBox);

let nodeLookup: (boxId: string) => Promise<wasm.ErgoBox | undefined>;

beforeEach(() => {
  db.insertMultiSigRow.mockClear();
  db.insertMultiSigTx.mockClear();
  db.insertMultiSigInputs.mockClear();
  getProver.mockClear();
  setUrl(MAIN_NET_LABEL, {
    backend: NETWORK_BACKEND.NODE,
    node: 'http://127.0.0.1:2',
    explorer: '',
  });
  const network = getChain(MAIN_NET_LABEL).getNetwork();
  network.getBoxById = (boxId: string) => nodeLookup(boxId);
  network.getAddressInfo = async () => ({ nanoErgs: 0n, tokens: [] });
});

describe('multi-sig node check on every store, commit and sign path', () => {
  /**
   * @target multiSigStoreNewTx refuses inputs the node does not hold
   * @scenario a reduced tx over an Ergo box reaches the store path directly
   * (the cold-sign MultiSig branch called it without any check)
   * @expect it throws and no row is written
   */
  it('does not store a row whose inputs are not on the node', async () => {
    nodeLookup = async () => undefined;
    await expect(multiSigStoreNewTx(tx, [ergoBox], wallet)).rejects.toThrow(
      /not an unspent box on the YOLO node/,
    );
    expect(db.insertMultiSigRow).not.toHaveBeenCalled();
    expect(db.insertMultiSigTx).not.toHaveBeenCalled();
    expect(db.insertMultiSigInputs).not.toHaveBeenCalled();
  });

  /**
   * @target Control: matching inputs are stored
   */
  it('stores a row whose inputs match the node', async () => {
    nodeLookup = async () =>
      wasm.ErgoBox.sigma_parse_bytes(ergoBox.sigma_serialize_bytes());
    await multiSigStoreNewTx(tx, [ergoBox], wallet);
    expect(db.insertMultiSigRow).toHaveBeenCalledTimes(1);
    expect(db.insertMultiSigInputs).toHaveBeenCalledTimes(1);
  });

  /**
   * @target A stored row (also one stored before the check) is checked again
   * before a commitment is made
   * @expect commit throws before the prover is created
   */
  it('checks the inputs on the node before generating a commitment', async () => {
    nodeLookup = async () => undefined;
    await expect(
      commit(1, tx, wallet, wallet, 'password', [], [ergoBox]),
    ).rejects.toThrow(/not an unspent box on the YOLO node/);
    expect(getProver).not.toHaveBeenCalled();
  });

  /**
   * @target A stored row is checked again before it is signed
   * @expect sign throws before the prover is created
   */
  it('checks the inputs on the node before signing', async () => {
    nodeLookup = async () => undefined;
    await expect(
      sign(1, wallet, wallet, [], tx, [ergoBox], 'password'),
    ).rejects.toThrow(/not an unspent box on the YOLO node/);
    expect(getProver).not.toHaveBeenCalled();

    nodeLookup = async () => {
      throw new Error('connect ECONNREFUSED');
    };
    await expect(
      sign(1, wallet, wallet, [], tx, [ergoBox], 'password'),
    ).rejects.toThrow(/Could not check the transaction inputs/);
    expect(getProver).not.toHaveBeenCalled();
  });

  /**
   * @target Control: with matching inputs the signing path goes on to the
   * prover
   */
  it('reaches the prover when the inputs match the node', async () => {
    nodeLookup = async () =>
      wasm.ErgoBox.sigma_parse_bytes(ergoBox.sigma_serialize_bytes());
    await expect(
      sign(1, wallet, wallet, [], tx, [ergoBox], 'password'),
    ).rejects.toThrow(/prover reached/);
    expect(getProver).toHaveBeenCalledTimes(1);
  });
});
