const ENCODING = 'base64';

// Network labels are stored with every wallet and inside wallet exports.
// They differ from upstream Minotaur ('Main Net' / 'Test Net') on purpose,
// so an Ergo wallet export is not taken for a YOLO wallet.
const MAIN_NET_LABEL = 'YOLO Mainnet';
const TEST_NET_LABEL = 'YOLO Testnet';

const WALLET_FAVORITE_FLAG = 'favorite';
const WALLET_ARCHIVE_FLAG = 'archive';
const WALLET_HIDE_TX_DETAILS_FLAG = 'hide_tx_details';

const DEFAULT_ADDRESS_PREFIX = 'default_';

enum WALLET_FLAG_ENUM {
  FAVORITE = WALLET_FAVORITE_FLAG,
  ARCHIVE = WALLET_ARCHIVE_FLAG,
  HIDE_TX_DETAILS = WALLET_HIDE_TX_DETAILS_FLAG,
}

export {
  ENCODING,
  MAIN_NET_LABEL,
  TEST_NET_LABEL,
  WALLET_FAVORITE_FLAG,
  WALLET_ARCHIVE_FLAG,
  WALLET_HIDE_TX_DETAILS_FLAG,
  DEFAULT_ADDRESS_PREFIX,
  WALLET_FLAG_ENUM,
};
