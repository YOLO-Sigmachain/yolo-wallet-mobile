import { ErgoStateContext, NetworkPrefix } from '@minotaur-ergo/ergo-lib';

import { BaseChain } from './base';
import { YOLO_TESTNET } from './config';
import { fakeContext } from './context';

class TestnetChain extends BaseChain {
  readonly label = YOLO_TESTNET.label;
  readonly prefix: NetworkPrefix = YOLO_TESTNET.prefix;

  getExplorerFront(): string {
    return YOLO_TESTNET.explorerFrontUrl;
  }

  fakeContext = (): ErgoStateContext => {
    return fakeContext();
  };
}

export { TestnetChain };
