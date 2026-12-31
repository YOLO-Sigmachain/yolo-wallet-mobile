import { useDispatch, useSelector } from 'react-redux';

import {
  ConfigType,
  EXPLORER_NETWORK,
  GlobalStateType,
  MAIN_NET_LABEL,
  NETWORK_BACKEND,
  TEST_NET_LABEL,
} from '@minotaur-ergo/types';
import {
  EXPLORER_BACKEND_ENABLED,
  isKnownNetwork,
  PRICE_FEEDS_ENABLED,
  setUrl,
} from '@minotaur-ergo/utils';

import {
  AddressDbAction,
  ConfigDbAction,
  PinDbAction,
  WalletDbAction,
} from '@/action/db';
import { getInitializeData } from '@/action/initialize';
import {
  ConfigPayload,
  setConfig,
  setDisplayArchived,
  setPinConfig,
} from '@/store/reducer/config';
import {
  initialize,
  setAddresses,
  setUnknownNetworkWallets,
  setWallets,
} from '@/store/reducer/wallet';
import { DEFAULT_EXPLORER, DEFAULT_NODE } from '@/utils/const';
import {
  addressEntityToAddressState,
  walletEntityToWalletState,
} from '@/utils/convert';

// A stored "Explorer" value (from an older build) maps to the node backend
// while the explorer backend is disabled for YOLO.
const loadBackend = (value: string) =>
  EXPLORER_BACKEND_ENABLED && value === EXPLORER_NETWORK
    ? NETWORK_BACKEND.EXPLORER
    : NETWORK_BACKEND.NODE;

// An empty saved node URL means the network's default node.
const loadNodeUrl = (value: string, defaultUrl: string) =>
  value.trim() === '' ? defaultUrl : value;

// Wallets stored with a label that is not a YOLO network (for example an
// upstream 'Main Net' wallet) are left out of the active set. Their data stays
// in the database; the wallet list shows one warning with their count.
const splitKnownNetworkWallets = <T extends { networkType: string }>(
  wallets: Array<T>,
) => ({
  known: wallets.filter((item) => isKnownNetwork(item.networkType)),
  unknown: wallets.filter((item) => !isKnownNetwork(item.networkType)).length,
});

const useInitConfig = () => {
  const configLoadedPinType = useSelector(
    (state: GlobalStateType) => state.config.loadedPinType,
  );
  const pinLoaded = useSelector(
    (state: GlobalStateType) => state.config.pin.loaded,
  );
  const { walletsValid, loadedWalletPinType } = useSelector(
    (state: GlobalStateType) => state.wallet,
  );
  const addressesValid = useSelector(
    (state: GlobalStateType) => state.wallet.addressesValid,
  );
  const initialized = useSelector(
    (state: GlobalStateType) => state.wallet.initialized,
  );
  const activePinType = useSelector(
    (state: GlobalStateType) => state.config.pin.activePinType,
  );
  const configLoaded = configLoadedPinType === activePinType;
  const dispatch = useDispatch();
  if (!pinLoaded) {
    PinDbAction.getInstance()
      .getAllPins()
      .then((pins) => {
        const hasPin = pins.length > 0;
        dispatch(setPinConfig({ locked: hasPin, hasPin, activeType: '' }));
      });
  } else if (!configLoaded) {
    ConfigDbAction.getInstance()
      .getAllConfig(activePinType)
      .then((configs) => {
        const config: ConfigPayload = {
          display: 'advanced',
          currency: PRICE_FEEDS_ENABLED ? 'USD' : '',
          activeWallet: -1,
          pinType: activePinType,
          useActiveWallet: true,
          hideValues: false,
          network: {
            mainnet: {
              backend: NETWORK_BACKEND.NODE,
              explorer: DEFAULT_EXPLORER.mainnet,
              node: DEFAULT_NODE.mainnet,
            },
            testnet: {
              backend: NETWORK_BACKEND.NODE,
              explorer: DEFAULT_EXPLORER.testnet,
              node: DEFAULT_NODE.testnet,
            },
          },
        };
        configs.forEach((item) => {
          switch (item.key) {
            case ConfigType.DisplayMode:
              config.display = item.value === 'simple' ? 'simple' : 'advanced';
              break;
            case ConfigType.Currency:
              config.currency = item.value;
              break;
            case ConfigType.ActiveWallet:
              config.activeWallet = parseInt(item.value);
              break;
            case ConfigType.UseActiveWallet:
              config.useActiveWallet = item.value !== 'false';
              break;
            case ConfigType.MainnetBackend:
              config.network.mainnet.backend = loadBackend(item.value);
              break;
            case ConfigType.MainnetNodeUrl:
              config.network.mainnet.node = loadNodeUrl(
                item.value,
                DEFAULT_NODE.mainnet,
              );
              break;
            case ConfigType.MainnetExplorerUrl:
              config.network.mainnet.explorer = item.value;
              break;
            case ConfigType.TestnetBackend:
              config.network.testnet.backend = loadBackend(item.value);
              break;
            case ConfigType.TestnetNodeUrl:
              config.network.testnet.node = loadNodeUrl(
                item.value,
                DEFAULT_NODE.testnet,
              );
              break;
            case ConfigType.TestnetExplorerUrl:
              config.network.testnet.explorer = item.value;
              break;
            case ConfigType.HideValues:
              config.hideValues = item.value === 'true';
              break;
            case ConfigType.DisplayArchived:
              dispatch(setDisplayArchived(item.value === 'true'));
              break;
            case ConfigType.QrCamera:
              config.qrCamera = item.value;
              break;
          }
        });
        setUrl(MAIN_NET_LABEL, config.network.mainnet);
        setUrl(TEST_NET_LABEL, config.network.testnet);
        dispatch(setConfig(config));
      });
  } else if (!initialized) {
    getInitializeData().then((res) => {
      const { known, unknown } = splitKnownNetworkWallets(res.wallets);
      dispatch(setUnknownNetworkWallets(unknown));
      dispatch(initialize({ ...res, wallets: known }));
    });
  } else if (!walletsValid || activePinType !== loadedWalletPinType) {
    WalletDbAction.getInstance()
      .getWallets()
      .then((wallets) => {
        const loadingPinType = activePinType;
        const { known, unknown } = splitKnownNetworkWallets(
          wallets
            .map(walletEntityToWalletState)
            .filter(
              (item) =>
                activePinType === '' ||
                item.flags.filter((item) => item.startsWith(loadingPinType))
                  .length > 0,
            ),
        );
        dispatch(setUnknownNetworkWallets(unknown));
        dispatch(setWallets({ wallets: known, pinType: loadingPinType }));
      });
  } else if (!addressesValid) {
    AddressDbAction.getInstance()
      .getAllAddresses()
      .then((addresses) => {
        dispatch(setAddresses(addresses.map(addressEntityToAddressState)));
      });
  }
  return { initialized: configLoaded && initialized };
};

export { loadBackend, loadNodeUrl, splitKnownNetworkWallets };

export default useInitConfig;
