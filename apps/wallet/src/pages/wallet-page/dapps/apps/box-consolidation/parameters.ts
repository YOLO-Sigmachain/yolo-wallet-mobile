import {
  BLOCKS_PER_YEAR,
  STORAGE_RENT_PERIOD_BLOCKS,
} from '@minotaur-ergo/utils';

// Miner fee for the consolidation transaction.
// Upstream also had an optional consolidation fee to the Minotaur team's Ergo
// address (set to 0). The YOLO fork removes the fee and the address.
export const TRANSACTION_FEE = 1100000n;

// Storage rent age in years at YOLO's 30 second blocks (1,051,200 blocks is
// about 1 year, not 4 years as on Ergo).
export const STORAGE_RENT_AGE_YEARS =
  STORAGE_RENT_PERIOD_BLOCKS / BLOCKS_PER_YEAR;

// Suggest consolidation at 3/4 of the rent period, as upstream did (3 of 4 years).
export const CONSOLIDATE_AGE_YEARS = (STORAGE_RENT_AGE_YEARS * 3) / 4;
