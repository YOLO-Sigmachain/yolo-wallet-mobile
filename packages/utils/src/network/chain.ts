import {
  ChainTypeInterface,
  NETWORK_BACKEND,
  NetworkSettingType,
} from '@minotaur-ergo/types';

import { EXPLORER_BACKEND_ENABLED } from './config';
import { MainnetChain } from './mainnet';
import { TestnetChain } from './testnet';

// YOLO testnet (prefix 16) and YOLO mainnet (prefix 32). Ergo networks are
// not offered. Testnet stays first: getChain falls back to it for an
// unknown label. Signing, address derivation and send paths use
// getChainStrict, which throws instead.
const availableNetworks: Array<ChainTypeInterface> = [
  new TestnetChain(),
  new MainnetChain(),
];
const getChain = (networkType: string) => {
  const filtered = availableNetworks.filter(
    (item) => item.label === networkType,
  );
  if (filtered.length > 0) {
    return filtered[0];
  }
  return availableNetworks[0];
};

const getChainStrict = (networkType: string) => {
  const found = availableNetworks.find((item) => item.label === networkType);
  if (!found) throw new Error(`Unknown network: ${networkType}`);
  return found;
};

const setUrl = (networkLabel: string, config: NetworkSettingType) => {
  const useExplorer =
    EXPLORER_BACKEND_ENABLED && config.backend === NETWORK_BACKEND.EXPLORER;
  const url = useExplorer ? config.explorer : config.node;
  getChain(networkLabel).setUrl(
    url,
    useExplorer ? NETWORK_BACKEND.EXPLORER : NETWORK_BACKEND.NODE,
  );
};

export { availableNetworks, getChain, getChainStrict, setUrl };
