import * as wasm from '@minotaur-ergo/ergo-lib';
import { boxesToArrayBox, TICKER } from '@minotaur-ergo/utils';

import { TRANSACTION_FEE } from './parameters';

// Distinct tokens per output box. One box cannot hold more than 122 tokens
// and must stay under the 4096-byte box size limit. 100 tokens do not always
// fit: with large amounts (each amount up to 9 bytes) or a multi-sig address
// (about 35 bytes per key) 100 tokens can exceed 4096 bytes. So each owner
// box takes tokens while it has at most this many and its measured size stays
// within MAX_OWNER_BOX_BYTES.
export const MAX_TOKENS_PER_BOX = 100;

// Size budget for an owner box: measured box bytes plus BOX_SIZE_MARGIN must
// stay at or below this, which leaves room under the 4096-byte limit.
export const MAX_OWNER_BOX_BYTES = 4000;
const BOX_SIZE_MARGIN = 34;

const toBoxValue = (value: bigint) =>
  wasm.BoxValue.from_i64(wasm.I64.from_str(value.toString()));

const ownerBox = (
  value: bigint,
  address: string,
  height: number,
  tokens: Array<[string, bigint]>,
) => {
  const builder = new wasm.ErgoBoxCandidateBuilder(
    toBoxValue(value),
    wasm.Contract.pay_to_address(wasm.Address.from_base58(address)),
    height,
  );
  tokens.forEach(([tokenId, amount]) =>
    builder.add_token(
      wasm.TokenId.from_str(tokenId),
      wasm.TokenAmount.from_i64(wasm.I64.from_str(amount.toString())),
    ),
  );
  return builder;
};

// Size the box with a large placeholder value, so the per-byte minimum is an
// upper bound for any real value.
const SIZING_VALUE = 1n << 62n;

// Serialized size of an owner box carrying `tokens`, sized with
// SIZING_VALUE so it is an upper bound for any real value.
const measuredBytes = (
  address: string,
  height: number,
  tokens: Array<[string, bigint]>,
) =>
  wasm.ErgoBox.from_box_candidate(
    ownerBox(SIZING_VALUE, address, height, tokens).build(),
    wasm.TxId.zero(),
    0,
  ).sigma_serialize_bytes().length;

// Splits tokens into owner-box groups: a group takes the next token while it
// has fewer than MAX_TOKENS_PER_BOX tokens and its measured size with that
// token plus BOX_SIZE_MARGIN stays at or below MAX_OWNER_BOX_BYTES.
const packTokens = (
  address: string,
  height: number,
  allTokens: Array<[string, bigint]>,
) => {
  const groups: Array<Array<[string, bigint]>> = [];
  let group: Array<[string, bigint]> = [];
  for (const token of allTokens) {
    const candidate = [...group, token];
    if (
      group.length > 0 &&
      (candidate.length > MAX_TOKENS_PER_BOX ||
        measuredBytes(address, height, candidate) + BOX_SIZE_MARGIN >
          MAX_OWNER_BOX_BYTES)
    ) {
      groups.push(group);
      group = [token];
    } else {
      group = candidate;
    }
  }
  if (group.length > 0) groups.push(group);
  return groups;
};

// Minimum value for an owner box carrying `tokens`: the larger of the
// network's per-byte minimum for that box and the safe user minimum.
const minimumValue = (
  address: string,
  height: number,
  tokens: Array<[string, bigint]>,
) => {
  const perByte = BigInt(
    ownerBox(SIZING_VALUE, address, height, tokens)
      .calc_min_box_value()
      .as_i64()
      .to_str(),
  );
  const safe = BigInt(wasm.BoxValue.SAFE_USER_MIN().as_i64().to_str());
  return perByte > safe ? perByte : safe;
};

// Builds the consolidation transaction: all given boxes go to `address`,
// with every token kept. Tokens are split into owner boxes of at most
// MAX_TOKENS_PER_BOX distinct tokens and at most MAX_OWNER_BOX_BYTES
// (measured, plus margin). Every extra box gets its minimum
// value; the first box gets the rest. Outputs are the owner boxes and the
// miner fee. All value and every token are conserved.
export const buildConsolidationTx = (
  boxes: wasm.ErgoBoxes,
  address: string,
  height: number,
): wasm.UnsignedTransaction => {
  const boxArray = boxesToArrayBox(boxes);
  const totalErg = boxArray
    .map((item) => BigInt(item.value().as_i64().to_str()))
    .reduce((a, b) => a + b, 0n);
  const tokensAmount = new Map<string, bigint>();
  boxArray.forEach((box) => {
    const tokens = box.tokens();
    for (let index = 0; index < tokens.len(); index++) {
      const token = tokens.get(index);
      const tokenId = token.id().to_str();
      const amount = BigInt(token.amount().as_i64().to_str());
      tokensAmount.set(tokenId, amount + (tokensAmount.get(tokenId) ?? 0n));
    }
  });
  const allTokens = Array.from(tokensAmount.entries());
  const groups = packTokens(address, height, allTokens);
  if (groups.length === 0) groups.push([]);
  const minimums = groups.map((group) => minimumValue(address, height, group));
  const extraValue = minimums.slice(1).reduce((a, b) => a + b, 0n);
  const firstValue = totalErg - TRANSACTION_FEE - extraValue;
  if (firstValue < minimums[0]) {
    const required = TRANSACTION_FEE + minimums.reduce((a, b) => a + b, 0n);
    throw Error(
      `Not enough ${TICKER} to consolidate: ${allTokens.length} tokens need ` +
        `${groups.length} box${groups.length > 1 ? 'es' : ''} and ` +
        `${required} nano${TICKER} including the fee, but the boxes hold ` +
        `${totalErg} nano${TICKER}.`,
    );
  }
  const outputCandidates = wasm.ErgoBoxCandidates.empty();
  groups.forEach((group, index) => {
    const value = index === 0 ? firstValue : minimums[index];
    outputCandidates.add(ownerBox(value, address, height, group).build());
  });
  return wasm.TxBuilder.new(
    new wasm.BoxSelection(boxes, new wasm.ErgoBoxAssetsDataList()),
    outputCandidates,
    height,
    toBoxValue(TRANSACTION_FEE),
    wasm.Address.from_base58(address),
  ).build();
};
