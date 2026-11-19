import { ErgoStateContext, NetworkPrefix } from '@minotaur-ergo/ergo-lib';

import { BaseChain } from './base';
import { YOLO_MAINNET } from './config';
import { fakeContext } from './context';

class MainnetChain extends BaseChain {
  readonly label = YOLO_MAINNET.label;
  readonly prefix: NetworkPrefix = YOLO_MAINNET.prefix;

  getExplorerFront(): string {
    return YOLO_MAINNET.explorerFrontUrl;
  }

  fakeContext = (): ErgoStateContext => {
    return fakeContext();
  };
}

export { MainnetChain };
