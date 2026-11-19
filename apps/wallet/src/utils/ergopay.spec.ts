import * as wasm from '@minotaur-ergo/ergo-lib';
import {
  MAIN_NET_LABEL,
  NETWORK_BACKEND,
  StateWallet,
  WalletType,
} from '@minotaur-ergo/types';
import {
  getChain,
  NodeIdentityError,
  setUrl,
  YOLO_MAINNET,
} from '@minotaur-ergo/utils';
import { describe, expect, it, vi } from 'vitest';

import { fetchBoxesFromNetwork } from './ergopay';

// ---- modules that pull in typeorm / capacitor ----
vi.mock('@/action/db', () => ({}));
vi.mock('@minotaur-ergo/http', () => ({ CapacitorHttp: {} }));

const wallet: StateWallet = {
  id: 1,
  name: 'wallet',
  networkType: MAIN_NET_LABEL,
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
};

const box = new wasm.ErgoBox(
  wasm.BoxValue.from_i64(wasm.I64.from_str('1000000000')),
  100,
  wasm.Contract.pay_to_address(
    wasm.Address.from_base58(
      wasm.SecretKey.dlog_from_bytes(Uint8Array.from(Buffer.alloc(32, 41)))
        .get_address()
        .to_base58(YOLO_MAINNET.prefix),
    ),
  ),
  wasm.TxId.from_str('f'.repeat(64)),
  0,
  new wasm.Tokens(),
);

describe('ErgoPay input boxes from the node', () => {
  /**
   * @target Input boxes are not read from a node that is not a YOLO node
   * @scenario the mainnet node is an Ergo node (answers 400 to a YOLO
   * mainnet address); one input box is not in the local database
   * @expect NodeIdentityError, no box lookup
   */
  it('refuses to read boxes from a node that is not a YOLO node', async () => {
    setUrl(MAIN_NET_LABEL, {
      backend: NETWORK_BACKEND.NODE,
      node: 'http://127.0.0.1:9053',
      explorer: '',
    });
    const network = getChain(MAIN_NET_LABEL).getNetwork();
    const asked: Array<string> = [];
    network.getBoxById = async (boxId: string) => {
      asked.push(boxId);
      return box;
    };
    network.getAddressInfo = async () => {
      throw { response: { status: 400 } };
    };
    await expect(
      fetchBoxesFromNetwork([box.box_id().to_str()], [undefined], wallet),
    ).rejects.toBeInstanceOf(NodeIdentityError);
    expect(asked).toEqual([]);
  });

  it('reads missing boxes from a YOLO node', async () => {
    setUrl(MAIN_NET_LABEL, {
      backend: NETWORK_BACKEND.NODE,
      node: 'http://127.0.0.1:9153',
      explorer: '',
    });
    const network = getChain(MAIN_NET_LABEL).getNetwork();
    network.getBoxById = async () => box;
    network.getAddressInfo = async () => ({ nanoErgs: 0n, tokens: [] });
    const result = await fetchBoxesFromNetwork(
      [box.box_id().to_str()],
      [undefined],
      wallet,
    );
    expect(result.map((item) => item.box_id().to_str())).toEqual([
      box.box_id().to_str(),
    ]);
  });
});
