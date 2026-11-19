import {
  BLOCK_TIME_MS,
  BLOCKS_PER_DAY,
  YOLO_MAINNET,
  YOLO_TESTNET,
} from '@minotaur-ergo/utils';

export const MAX_CHUNK_SIZE = 2800;

export const QRCODE_SIZE_DEFAULT = 1000;
export const QRCODE_MINIMUM_CHUNK_SIZE = 200;
export const QRCODE_CHUNK_STEP = 100;

// Asset details newer than one day of blocks are fetched again.
// Ergo used 720 (one day at 2 minute blocks). YOLO: 2,880.
export const CONFIRMATION_HEIGHT = BLOCKS_PER_DAY;

export const MAX_BLOCK_LENGTH = 100;

// Miner fee and minimum box value are the same as Ergo.
export const FEE = 1100000n;

export const MIN_BOX_VALUE = 1000000n;

// Resync about once per block (Ergo: 2 minutes, YOLO: 30 seconds).
export const REFRESH_INTERVAL = BLOCK_TIME_MS;
export const PRICE_REFRESH_INTERVAL = 30 * 60 * 1000;

export const TX_CHUNK_SIZE = 1024;
// rows per INSERT statement. hint table has 7 columns, keeps under SQLite 999 parameter limit
export const DB_INSERT_BATCH_SIZE = 100;

export const COMMIT_ACTION = 'commit';
export const SIGN_ACTION = 'sign';
export const PUBLISH_ACTION = 'publish';

export const ADDRESS_PLACE_HOLDER = '#P2PK_ADDRESS#';

// Defaults come from the chain config in @minotaur-ergo/utils.
// The mainnet value is a placeholder until a public YOLO node exists.
export const DEFAULT_NODE = {
  mainnet: YOLO_MAINNET.defaultNodeUrl,
  testnet: YOLO_TESTNET.defaultNodeUrl,
};

// There is no YOLO explorer API. The explorer backend is disabled.
export const DEFAULT_EXPLORER = {
  mainnet: '',
  testnet: '',
};
