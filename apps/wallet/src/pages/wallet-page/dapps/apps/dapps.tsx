import { DAppType } from '@minotaur-ergo/types';
import { YOLO_MAINNET, YOLO_TESTNET } from '@minotaur-ergo/utils';
import {
  BuildCircleTwoTone,
  CardGiftcardTwoTone,
  LocalFireDepartmentTwoTone,
  TokenTwoTone,
} from '@mui/icons-material';

import AirDrop from '@/pages/wallet-page/dapps/apps/air-drop/AirDrop';

import BoxConsolidation from './box-consolidation/BoxConsolidation';
import BurnToken from './burn-token/BurnToken';
import IssueToken from './issue-token/IssueToken';

// Upstream also bundled SigmaUSD, an Ergo-only dApp (Ergo bank and oracle
// contracts, plus an implementor fee to an Ergo address). It is removed.
const YOLO_PREFIXES = [YOLO_MAINNET.prefix, YOLO_TESTNET.prefix];

export const apps: Array<DAppType> = [
  {
    name: 'Issue Token',
    description: 'Issue new token using EIP-004',
    id: 'issueToken',
    networks: YOLO_PREFIXES,
    component: IssueToken,
    color: 'primary.main',
    icon: <TokenTwoTone fontSize="large" />,
  },
  {
    name: 'Burn Token',
    description: 'Burn some tokens available in your wallet',
    id: 'burnToken',
    networks: YOLO_PREFIXES,
    component: BurnToken,
    color: 'error.main',
    icon: <LocalFireDepartmentTwoTone fontSize="large" />,
  },
  {
    name: 'Box Consolidation',
    description: 'Renew unspent boxes',
    id: 'boxconsolidation',
    networks: YOLO_PREFIXES,
    component: BoxConsolidation,
    color: 'success.main',
    icon: <BuildCircleTwoTone fontSize="large" />,
  },
  {
    name: 'Air Drop',
    description: 'Send coins or tokens to a list of addresses',
    id: 'airdrop',
    networks: YOLO_PREFIXES,
    component: AirDrop,
    color: 'secondary.dark',
    icon: <CardGiftcardTwoTone fontSize="large" />,
  },
];
