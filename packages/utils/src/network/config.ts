import { NetworkPrefix } from '@minotaur-ergo/ergo-lib';
import { MAIN_NET_LABEL, TEST_NET_LABEL } from '@minotaur-ergo/types';

/*
 * YOLO chain and brand settings. This is the one place to change them.
 *
 * YOLO is a fork of the Ergo node. Transactions, boxes, scripts, the miner
 * fee script, the minimum fee and the minimum box value are the same as Ergo.
 * What differs: address network prefix, block time (30 s) and chain identity.
 */

// Brand. APP_ID is a placeholder. Native files cannot import it, so it is
// also written in: apps/wallet/capacitor.config.ts,
// apps/wallet/electron/capacitor.config.ts,
// apps/wallet/electron/electron-builder.config.json,
// apps/wallet/android/app/build.gradle (namespace, applicationId),
// apps/wallet/android/app/src/main/res/values/strings.xml,
// apps/wallet/android/app/src/main/java/org/yolo/wallet/MainActivity.java,
// apps/wallet/ios/App/App.xcodeproj/project.pbxproj.
// apps/wallet/src/yolo-fork.spec.ts checks that they all agree.
export const APP_ID = 'org.yolo.wallet';
export const APP_NAME = 'Yolo Mobile Wallet';
export const TICKER = 'YOLO';
// Same nano unit as Ergo: 1 YOLO = 10^9 nano.
export const COIN_DECIMALS = 9;

// Block time
export const BLOCK_TIME_SECONDS = 30;
export const BLOCK_TIME_MS = BLOCK_TIME_SECONDS * 1000;
export const BLOCKS_PER_DAY = (24 * 60 * 60) / BLOCK_TIME_SECONDS; // 2,880
export const BLOCKS_PER_YEAR = BLOCKS_PER_DAY * 365; // 1,051,200

// The node keeps Ergo's StoragePeriod of 1,051,200 blocks. At 30 s blocks
// that is 365 days, not 4 years as on Ergo.
export const STORAGE_RENT_PERIOD_BLOCKS = 1_051_200;

// Node-backend sync is incremental: each cycle re-reads only the address
// transactions from the last REORG_DEPTH blocks below the saved height
// (120 blocks = 1 hour at 30 s). Re-reading adds or updates boxes from
// transactions the node now reports in that window. It does not remove boxes
// or undo spends recorded from transactions that a chain reorganisation
// dropped; those stay until the address is reset and fully synced again.
export const REORG_DEPTH = 120;

// Placeholders use the reserved .invalid TLD (RFC 2606), so they never resolve.
// The wallet build refuses to ship a bundle that still contains the mainnet
// node placeholder unless YOLO_ALLOW_PLACEHOLDER_MAINNET_NODE=1 is set
// (see apps/wallet/vite.config.ts).
export const MAINNET_NODE_URL_PLACEHOLDER =
  'http://yolo-mainnet-node-not-set.invalid:9153';
export const EXPLORER_URL_PLACEHOLDER = 'https://yolo-explorer-not-set.invalid';

export const isPlaceholderUrl = (url: string | undefined) => {
  if (!url) return true;
  try {
    return new URL(url).hostname.endsWith('.invalid');
  } catch {
    return true;
  }
};

// Ergo-only services. There is no YOLO price feed, fiat on-ramp or public
// explorer API, so these stay off.
export const PRICE_FEEDS_ENABLED = false;
export const EXPLORER_BACKEND_ENABLED = false;
// Bundled token names and logos in @minotaur-ergo/icons are Ergo token ids.
export const BUNDLED_TOKEN_METADATA_ENABLED = false;

export interface YoloNetworkConfig {
  label: string;
  displayName: string;
  prefix: NetworkPrefix;
  defaultNodeUrl: string;
  explorerFrontUrl: string;
  // Header id of the block at height 1 (/blocks/at/1). When set, the wallet
  // refuses a node whose block at height 1 has another id (see
  // network/identity.ts). Unset until the chain has a genesis block. The
  // wallet release build refuses a mainnet build while it is unset (see
  // apps/wallet/vite.config.ts).
  genesisHeaderId?: string;
}

export const YOLO_MAINNET: YoloNetworkConfig = {
  label: MAIN_NET_LABEL,
  displayName: 'YOLO Mainnet',
  prefix: NetworkPrefix.YoloMainnet, // 32, P2PK addresses start with "5"
  defaultNodeUrl: MAINNET_NODE_URL_PLACEHOLDER,
  explorerFrontUrl: EXPLORER_URL_PLACEHOLDER,
};

export const YOLO_TESTNET: YoloNetworkConfig = {
  label: TEST_NET_LABEL,
  displayName: 'YOLO Testnet',
  prefix: NetworkPrefix.Testnet, // 16, P2PK addresses start with "3"
  // Public testnet node (indexed). It serves only the calls this wallet makes.
  defaultNodeUrl: 'https://testnet-node.yolochain.org',
  explorerFrontUrl: 'https://testnet-explorer.yolochain.org',
  // Block 1 of the public YOLO testnet (/blocks/at/1).
  genesisHeaderId:
    '766a3b2b89e7def1ec3718a304685f42f1924c07fdd39cce012b7cf3901df76b',
};

export const YOLO_NETWORKS: Array<YoloNetworkConfig> = [
  YOLO_MAINNET,
  YOLO_TESTNET,
];

// YOLO has no mainnet yet; this returns to mainnet when it has one.
export const DEFAULT_NETWORK_LABEL = YOLO_TESTNET.label;

export const isKnownNetwork = (label: string | undefined) =>
  YOLO_NETWORKS.some((item) => item.label === label);

export const getNetworkConfig = (label: string): YoloNetworkConfig => {
  const found = YOLO_NETWORKS.find((item) => item.label === label);
  if (!found) throw new Error(`Unknown network: ${label}`);
  return found;
};
