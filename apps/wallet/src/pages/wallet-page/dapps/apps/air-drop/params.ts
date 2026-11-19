// Miner fee for the airdrop transaction.
// Upstream also paid an implementor fee of 0.05 ERG per airdrop to the
// Minotaur team's Ergo address. The YOLO fork removes it, so the transaction
// pays only the recipients, the change address and the miner fee.
export const TX_FEE = 2000000n;
