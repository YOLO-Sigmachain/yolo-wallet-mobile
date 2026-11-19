import { ErgoStateContext, NetworkPrefix } from '@minotaur-ergo/ergo-lib';
import {
  AbstractNetwork,
  ChainTypeInterface,
  NETWORK_BACKEND,
} from '@minotaur-ergo/types';

import { EXPLORER_BACKEND_ENABLED } from './config';
import { fakeContext } from './context';
import ErgoExplorerNetwork from './explorer';
import ErgoNodeNetwork from './node';

abstract class BaseChain implements ChainTypeInterface {
  protected network: AbstractNetwork | undefined;
  protected networkUrl: string | undefined;
  abstract readonly label: string;
  abstract readonly prefix: NetworkPrefix;

  setUrl = (url: string, networkType: NETWORK_BACKEND) => {
    // YOLO has no public explorer API, so the node backend is always used.
    const backend = EXPLORER_BACKEND_ENABLED
      ? networkType
      : NETWORK_BACKEND.NODE;
    if (this.network && this.networkUrl === url) {
      if (
        this.network instanceof ErgoExplorerNetwork &&
        backend === NETWORK_BACKEND.EXPLORER
      ) {
        return;
      }
      if (
        this.network instanceof ErgoNodeNetwork &&
        backend === NETWORK_BACKEND.NODE
      ) {
        return;
      }
    }
    // Upstream kept the old client when only the URL changed, so a node URL
    // edited in settings had no effect until restart. Rebuild it instead.
    this.networkUrl = url;
    this.network =
      backend === NETWORK_BACKEND.NODE
        ? new ErgoNodeNetwork(url)
        : new ErgoExplorerNetwork(url);
  };

  fakeContext = (): ErgoStateContext => {
    return fakeContext();
  };

  abstract getExplorerFront(): string;

  getNetwork = () => {
    if (!this.network) throw new Error("Network doesn't exist");
    return this.network;
  };
}

export { BaseChain };
