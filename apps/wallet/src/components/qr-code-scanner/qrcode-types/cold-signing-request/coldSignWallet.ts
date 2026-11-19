import * as wasm from '@minotaur-ergo/ergo-lib';
import {
  ColdSigningRequestData,
  StateWallet,
  WalletType,
} from '@minotaur-ergo/types';
import {
  boxIdFromBytes,
  dottedText,
  getChainStrict,
  isPlaceholderUrl,
  isValidAddress,
} from '@minotaur-ergo/utils';

import { verifyInputsOnNode } from '@/action/multi-sig/verify';

// YOLO and Ergo use the same keys and the same transaction format. A request
// is only accepted when it names a sender that is a valid address on the
// wallet's YOLO network and belongs to that wallet, every input of the
// reduced transaction comes with its box, and every box belongs to that
// wallet. When the device is online and a node is set, the inputs are also
// checked on the node; this warning is shown only when they were not.
export const COLD_SIGN_CHAIN_WARNING =
  'This device cannot check which chain a transaction is for. YOLO and Ergo use the same keys. Only sign requests from your own YOLO wallet.';

export const COLD_SIGN_NODE_UNREACHABLE =
  'Could not ask the YOLO node to check the transaction inputs, so this transaction can not be signed.\nThis device is online and a node is set. The node check is skipped only when the device is offline.';

export const findColdSignWallet = (
  data: ColdSigningRequestData,
  wallets: Array<StateWallet>,
): { wallet?: StateWallet; error: string } => {
  const sender = data.sender;
  if (!sender) {
    return {
      error:
        'This request has no sender address. Only requests made by your own YOLO wallet can be signed.',
    };
  }
  const wallet = wallets.find((item) =>
    item.addresses.some((address) => address.address === sender),
  );
  if (!wallet) {
    return { error: 'Transaction does not belong to any of your wallets' };
  }
  // A multi-sig transaction is signed from the multi-sig page, where its
  // inputs are checked on the node. Cold signing would store it unchecked.
  if (wallet.type === WalletType.MultiSig) {
    return {
      error:
        'This request names a multi-sig wallet. Multi-sig transactions can not be cold signed. Open the transaction from the multi-sig wallet instead.',
    };
  }
  let valid = false;
  try {
    valid = isValidAddress(sender, getChainStrict(wallet.networkType).prefix);
  } catch {
    valid = false;
  }
  if (!valid) {
    return {
      error: 'The sender address is not a YOLO address on this wallet network',
    };
  }
  return { wallet, error: '' };
};

/**
 * Binds the supplied boxes to the reduced transaction. Every reduced input
 * must have a supplied box whose id, computed from the supplied box bytes,
 * is that input id. Every supplied box must be at an address of the wallet.
 *
 * @param reduced - The reduced transaction of the request
 * @param inputs - The supplied boxes, base64 serialized
 * @param wallet - The wallet selected by the sender address
 * @returns The parsed boxes in request order, or an error
 */
export const checkColdSignInputs = (
  reduced: wasm.ReducedTransaction,
  inputs: Array<string>,
  wallet: StateWallet,
): { boxes: Array<wasm.ErgoBox>; error: string } => {
  const prefix = getChainStrict(wallet.networkType).prefix;
  const boxes: Array<wasm.ErgoBox> = [];
  const suppliedIds = new Set<string>();
  for (const encoded of inputs) {
    const bytes = Uint8Array.from(Buffer.from(encoded, 'base64'));
    boxes.push(wasm.ErgoBox.sigma_parse_bytes(bytes));
    suppliedIds.add(boxIdFromBytes(bytes));
  }
  const txInputs = reduced.unsigned_tx().inputs();
  for (let index = 0; index < txInputs.len(); index++) {
    const boxId = txInputs.get(index).box_id().to_str();
    if (!suppliedIds.has(boxId)) {
      return {
        boxes: [],
        error: `The request does not include the box of input ${dottedText(boxId, 10)}.\nThis transaction can not be signed.`,
      };
    }
  }
  const walletAddresses = new Set(wallet.addresses.map((item) => item.address));
  for (const box of boxes) {
    const address = wasm.Address.recreate_from_ergo_tree(
      box.ergo_tree(),
    ).to_base58(prefix);
    if (!walletAddresses.has(address)) {
      return {
        boxes: [],
        error: `Box ${dottedText(box.box_id().to_str(), 10)} of the request does not belong to this wallet.\nThis transaction can not be signed.`,
      };
    }
  }
  return { boxes, error: '' };
};

export interface ColdSignRequestCheck {
  wallet?: StateWallet;
  reduced?: wasm.ReducedTransaction;
  boxes: Array<wasm.ErgoBox>;
  error: string;
  // true when the inputs were checked on the node
  nodeChecked: boolean;
}

/**
 * Checks a cold signing request before it is shown for signing.
 *
 * When the device is online and the wallet network's node URL is not the
 * placeholder, every input is checked on the node; a missing or different
 * box refuses the request, and so does a node that can not be asked. Only
 * when the device is offline or no node is set is the request accepted
 * without the node check (the caller then shows COLD_SIGN_CHAIN_WARNING).
 *
 * @param data - The scanned request
 * @param wallets - The wallets on this device
 * @param online - Whether the device is online (navigator.onLine)
 * @param getNodeUrl - The node URL set for a network label
 */
export const checkColdSignRequest = async (
  data: ColdSigningRequestData,
  wallets: Array<StateWallet>,
  online: boolean,
  getNodeUrl: (networkType: string) => string | undefined,
): Promise<ColdSignRequestCheck> => {
  const found = findColdSignWallet(data, wallets);
  if (!found.wallet) {
    return { boxes: [], error: found.error, nodeChecked: false };
  }
  const wallet = found.wallet;
  const reduced = wasm.ReducedTransaction.sigma_parse_bytes(
    Buffer.from(data.reducedTx, 'base64'),
  );
  const inputs = checkColdSignInputs(reduced, data.inputs ?? [], wallet);
  if (inputs.error) {
    return { boxes: [], error: inputs.error, nodeChecked: false };
  }
  if (!online || isPlaceholderUrl(getNodeUrl(wallet.networkType))) {
    return {
      wallet,
      reduced,
      boxes: inputs.boxes,
      error: '',
      nodeChecked: false,
    };
  }
  const onNode = await verifyInputsOnNode(
    reduced.unsigned_tx().inputs(),
    inputs.boxes,
    wallet.networkType,
  );
  if (!onNode.valid) {
    return {
      boxes: [],
      error: onNode.nodeUnreachable
        ? COLD_SIGN_NODE_UNREACHABLE
        : onNode.message,
      nodeChecked: false,
    };
  }
  return { wallet, reduced, boxes: inputs.boxes, error: '', nodeChecked: true };
};
