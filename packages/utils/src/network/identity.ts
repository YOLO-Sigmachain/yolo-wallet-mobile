import * as wasm from '@minotaur-ergo/ergo-lib';
import { MAIN_NET_LABEL } from '@minotaur-ergo/types';

import { getChainStrict } from './chain';
import { getNetworkConfig, YoloNetworkConfig } from './config';
import ErgoNodeNetwork from './node';

/*
 * Node identity check. YOLO and Ergo use the same keys, boxes and transaction
 * format, so an Ergo node entered as the wallet's node answers box lookups
 * for Ergo boxes and accepts Ergo transactions. This check is run before the
 * input checks, before sync and before a transaction is sent.
 *
 * - If the network's genesisHeaderId is set, the header id at height 1
 *   (/blocks/at/1) must equal it.
 * - On mainnet, the node must also accept a YOLO mainnet (prefix 32) address
 *   on /blockchain/balance. An Ergo mainnet node answers 400.
 * - On testnet with no genesisHeaderId there is no check: YOLO testnet and
 *   Ergo testnet both use prefix 16, so an address probe cannot tell them
 *   apart.
 *
 * A node that passes is remembered per network and node URL. A failure is not
 * remembered, so a node that was down is asked again next time.
 */

// Every node request made for a check gets this timeout, so a check cannot
// hang on a node that does not answer.
export const NODE_REQUEST_TIMEOUT_MS = 10_000;

export class NodeTimeoutError extends Error {}

export const withTimeout = <T>(
  promise: Promise<T>,
  ms: number = NODE_REQUEST_TIMEOUT_MS,
): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new NodeTimeoutError(`The node did not answer in ${ms / 1000} s`),
        ),
      ms,
    );
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

export interface NodeIdentityResult {
  valid: boolean;
  // true when the node could not be asked (no answer, timeout, error)
  unreachable: boolean;
  message: string;
}

export class NodeIdentityError extends Error {
  readonly unreachable: boolean;

  constructor(result: NodeIdentityResult) {
    super(result.message);
    this.unreachable = result.unreachable;
  }
}

// secp256k1 generator point. Only used as a valid prefix-32 P2PK address for
// the balance probe; nothing is ever sent to it.
const PROBE_PUBLIC_KEY =
  '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798';

const verifiedNodes = new Set<string>();

export const clearNodeIdentityCache = () => verifiedNodes.clear();

const statusOf = (error: unknown) =>
  (error as { response?: { status?: number } } | undefined)?.response?.status;

const VALID: NodeIdentityResult = {
  valid: true,
  unreachable: false,
  message: '',
};

const unreachable = (
  config: YoloNetworkConfig,
  url: string,
): NodeIdentityResult => ({
  valid: false,
  unreachable: true,
  message: `Could not ask the node at ${url} whether it is a ${config.displayName} node.\nCheck the node connection in Network Settings and try again.`,
});

export const checkNodeIdentity = async (
  config: YoloNetworkConfig,
  network: ErgoNodeNetwork,
): Promise<NodeIdentityResult> => {
  const url = network.nodeUrl;
  const key = `${config.label}|${url}`;
  if (verifiedNodes.has(key)) return VALID;
  const isMainnet = config.label === MAIN_NET_LABEL;
  // Testnet with no genesisHeaderId: no check (prefix 16 is shared with Ergo
  // testnet, see above).
  if (!config.genesisHeaderId && !isMainnet) return VALID;
  if (config.genesisHeaderId) {
    let ids: Array<string>;
    try {
      ids = await withTimeout(network.getHeaderIdsAt(1));
    } catch {
      return unreachable(config, url);
    }
    if (!Array.isArray(ids) || ids[0] !== config.genesisHeaderId) {
      return {
        valid: false,
        unreachable: false,
        message: `The node at ${url} is not a ${config.displayName} node: its block at height 1 is not the ${config.displayName} genesis block.\nSet a ${config.displayName} node in Network Settings.`,
      };
    }
  }
  if (isMainnet) {
    const probe = wasm.Address.from_public_key(
      Uint8Array.from(Buffer.from(PROBE_PUBLIC_KEY, 'hex')),
    ).to_base58(config.prefix);
    try {
      await withTimeout(network.getAddressInfo(probe));
    } catch (error) {
      if (statusOf(error) === 400) {
        return {
          valid: false,
          unreachable: false,
          message: `The node at ${url} is not a ${config.displayName} node: it does not accept ${config.displayName} addresses (an Ergo node does not).\nSet a ${config.displayName} node in Network Settings.`,
        };
      }
      return unreachable(config, url);
    }
  }
  verifiedNodes.add(key);
  return VALID;
};

/**
 * Checks the node set for a network. Never throws: an unknown network or a
 * missing node gives an invalid result.
 */
export const verifyNodeIdentity = async (
  networkType: string,
): Promise<NodeIdentityResult> => {
  let config: YoloNetworkConfig;
  let network;
  try {
    config = getNetworkConfig(networkType);
    network = getChainStrict(networkType).getNetwork();
  } catch {
    return {
      valid: false,
      unreachable: true,
      message: `No node is set for ${networkType}.`,
    };
  }
  if (!(network instanceof ErgoNodeNetwork)) {
    return {
      valid: false,
      unreachable: false,
      message: `The ${config.displayName} backend is not a node.`,
    };
  }
  return checkNodeIdentity(config, network);
};

/**
 * Same as verifyNodeIdentity, but throws a NodeIdentityError when the node
 * is not accepted.
 */
export const assertNodeIdentity = async (networkType: string) => {
  const result = await verifyNodeIdentity(networkType);
  if (!result.valid) throw new NodeIdentityError(result);
};
