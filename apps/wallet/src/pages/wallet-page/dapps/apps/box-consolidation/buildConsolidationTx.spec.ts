import * as wasm from '@minotaur-ergo/ergo-lib';
import { YOLO_MAINNET } from '@minotaur-ergo/utils';
import { describe, expect, it, vi } from 'vitest';

import { generateMultiSigAddressFromPublicKeys } from '@/action/address';

import {
  buildConsolidationTx,
  MAX_TOKENS_PER_BOX,
} from './buildConsolidationTx';
import { CONSOLIDATE_AGE_YEARS, TRANSACTION_FEE } from './parameters';

// address.ts pulls in the database layer; only the address builder is used.
vi.mock('@/action/db', () => ({}));

const UPSTREAM_DEV_PUBKEY =
  '037692a5cb31a95b30c6f0fc81f78110f76aa5dbf1dcee235b8c021b343978d7ec';
const MINER_FEE_TREE =
  '1005040004000e36100204a00b08cd0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798ea02d192a39a8cc7a701730073011001020402d19683030193a38cc7b2a57300000193c2b2a57301007473027303830108cdeeac93b1a57304';

const address = wasm.SecretKey.dlog_from_bytes(
  Uint8Array.from(Buffer.alloc(32, 7)),
)
  .get_address()
  .to_base58(YOLO_MAINNET.prefix);

const box = (
  value: bigint,
  index: number,
  tokenId?: string,
  amount = 0n,
  owner = address,
) => {
  const tokens = new wasm.Tokens();
  if (tokenId) {
    tokens.add(
      new wasm.Token(
        wasm.TokenId.from_str(tokenId),
        wasm.TokenAmount.from_i64(wasm.I64.from_str(amount.toString())),
      ),
    );
  }
  return new wasm.ErgoBox(
    wasm.BoxValue.from_i64(wasm.I64.from_str(value.toString())),
    10,
    wasm.Contract.pay_to_address(wasm.Address.from_base58(owner)),
    wasm.TxId.from_str('c'.repeat(64)),
    index,
    tokens,
  );
};

describe('box consolidation transaction', () => {
  /**
   * @target Consolidation pays only the owner and the miner
   * @scenario consolidate three boxes, two carrying the same token
   * @expect
   * - two outputs: the consolidated box at the owner address and the miner fee
   * - no output pays the upstream implementor key
   * - value and tokens are conserved
   */
  it('builds one owner box plus the miner fee', () => {
    const tokenId = 'd'.repeat(64);
    const boxes = wasm.ErgoBoxes.empty();
    boxes.add(box(1_000_000_000n, 0));
    boxes.add(box(2_000_000n, 1, tokenId, 5n));
    boxes.add(box(3_000_000n, 2, tokenId, 7n));
    const tx = buildConsolidationTx(boxes, address, 2000);
    const outputs = tx.output_candidates();
    expect(outputs.len()).toBe(2);
    const ownerTree = wasm.Address.from_base58(address)
      .to_ergo_tree()
      .to_base16_bytes();
    const trees = [0, 1].map((i) =>
      outputs.get(i).ergo_tree().to_base16_bytes(),
    );
    expect(trees).toEqual([ownerTree, MINER_FEE_TREE]);
    expect(trees.some((t) => t.includes(UPSTREAM_DEV_PUBKEY))).toBe(false);
    expect(BigInt(outputs.get(1).value().as_i64().to_str())).toBe(
      TRANSACTION_FEE,
    );
    expect(BigInt(outputs.get(0).value().as_i64().to_str())).toBe(
      1_005_000_000n - TRANSACTION_FEE,
    );
    const tokens = outputs.get(0).tokens();
    expect(tokens.len()).toBe(1);
    expect(tokens.get(0).id().to_str()).toBe(tokenId);
    expect(tokens.get(0).amount().as_i64().to_str()).toBe('12');
  });

  /**
   * @target Consolidation age threshold follows YOLO's rent period
   * @expect 1,051,200 blocks is about 1 year at 30 s blocks; warn at 3/4
   */
  it('warns at three quarters of the YOLO rent period', () => {
    expect(CONSOLIDATE_AGE_YEARS).toBeCloseTo(0.75, 10);
  });

  describe('many distinct tokens', () => {
    const ownerTree = wasm.Address.from_base58(address)
      .to_ergo_tree()
      .to_base16_bytes();
    const safeMin = BigInt(wasm.BoxValue.SAFE_USER_MIN().as_i64().to_str());
    const tokenIdOf = (i: number) => i.toString(16).padStart(64, '0');

    const manyTokenBoxes = (count: number, value: bigint) => {
      const boxes = wasm.ErgoBoxes.empty();
      for (let i = 0; i < count; i++) {
        boxes.add(box(value, i, tokenIdOf(i), BigInt(i + 1)));
      }
      return boxes;
    };

    /**
     * @target Tokens are split into owner boxes of at most 100 tokens, and
     * nothing is burned
     * @scenario consolidate 123 and 256 boxes, each with its own token
     * @expect ceil(n / 100) owner boxes plus the miner fee; each owner box
     * has at most 100 tokens and at least the minimum box value; value and
     * every token amount are conserved
     */
    for (const count of [123, 256]) {
      it(`builds and conserves everything for ${count} distinct tokens`, () => {
        const boxes = manyTokenBoxes(count, 1_000_000n);
        const tx = buildConsolidationTx(boxes, address, 2000);
        const outputs = tx.output_candidates();
        const ownerBoxes = Math.ceil(count / MAX_TOKENS_PER_BOX);
        expect(outputs.len()).toBe(ownerBoxes + 1);
        let value = 0n;
        const tokens = new Map<string, bigint>();
        for (let i = 0; i < outputs.len(); i++) {
          const output = outputs.get(i);
          const tree = output.ergo_tree().to_base16_bytes();
          const boxValue = BigInt(output.value().as_i64().to_str());
          value += boxValue;
          if (i < ownerBoxes) {
            expect(tree).toBe(ownerTree);
            expect(output.tokens().len()).toBeLessThanOrEqual(
              MAX_TOKENS_PER_BOX,
            );
            expect(boxValue).toBeGreaterThanOrEqual(safeMin);
          } else {
            expect(tree).toBe(MINER_FEE_TREE);
            expect(boxValue).toBe(TRANSACTION_FEE);
          }
          const t = output.tokens();
          for (let j = 0; j < t.len(); j++) {
            const id = t.get(j).id().to_str();
            tokens.set(
              id,
              (tokens.get(id) ?? 0n) +
                BigInt(t.get(j).amount().as_i64().to_str()),
            );
          }
        }
        expect(value).toBe(BigInt(count) * 1_000_000n);
        expect(tokens.size).toBe(count);
        for (let i = 0; i < count; i++) {
          expect(tokens.get(tokenIdOf(i))).toBe(BigInt(i + 1));
        }
      });
    }

    /**
     * @target Too little value for the extra boxes is a clear error, not a
     * burn
     * @scenario 123 tokens (two owner boxes) in boxes worth 20,000 nano each
     * (2,460,000 total, below fee + two box minimums)
     * @expect buildConsolidationTx throws a "Not enough YOLO" error
     */
    it('refuses when the value cannot cover the extra boxes', () => {
      const boxes = manyTokenBoxes(123, 20_000n);
      expect(() => buildConsolidationTx(boxes, address, 2000)).toThrow(
        /Not enough YOLO to consolidate: 123 tokens need 2 boxes/,
      );
    });

    /**
     * @target No owner box goes over the 4096-byte box limit
     * @scenario
     * - 100 distinct tokens with amounts of 2^62 at a P2PK address (100 of
     *   them in one box is 4178 bytes)
     * - 100 distinct tokens with small amounts at a 30-key multi-sig address
     *   (the tree adds about 35 bytes per key)
     * @expect every owner box is at most 4096 bytes serialized (measured
     * plus 34 at most 4000); value and every token amount are conserved
     */
    const LARGE_AMOUNT = 1n << 62n;
    const multiSigAddress = generateMultiSigAddressFromPublicKeys(
      Array.from({ length: 30 }, (_, i) =>
        wasm.SecretKey.dlog_from_bytes(Uint8Array.from(Buffer.alloc(32, i + 1)))
          .get_address()
          .to_ergo_tree()
          .to_base16_bytes()
          .slice(6),
      ),
      2,
      YOLO_MAINNET.prefix,
      1,
    );
    const sizeCases: Array<[string, string, (i: number) => bigint]> = [
      ['amounts of 2^62', address, () => LARGE_AMOUNT],
      ['a multi-sig address', multiSigAddress, (i) => BigInt(i + 1)],
    ];
    for (const [name, owner, amountOf] of sizeCases) {
      it(`keeps every owner box under the size limit with ${name}`, () => {
        const count = 100;
        const boxes = wasm.ErgoBoxes.empty();
        for (let i = 0; i < count; i++) {
          boxes.add(box(1_000_000_000n, i, tokenIdOf(i), amountOf(i), owner));
        }
        const tx = buildConsolidationTx(boxes, owner, 2000);
        const outputs = tx.output_candidates();
        const ownerTreeHex = wasm.Address.from_base58(owner)
          .to_ergo_tree()
          .to_base16_bytes();
        expect(outputs.len()).toBeGreaterThan(2);
        let value = 0n;
        const tokens = new Map<string, bigint>();
        for (let i = 0; i < outputs.len(); i++) {
          const output = outputs.get(i);
          value += BigInt(output.value().as_i64().to_str());
          const tree = output.ergo_tree().to_base16_bytes();
          if (i < outputs.len() - 1) {
            expect(tree).toBe(ownerTreeHex);
            const size = wasm.ErgoBox.from_box_candidate(
              output,
              wasm.TxId.zero(),
              i,
            ).sigma_serialize_bytes().length;
            expect(size).toBeLessThanOrEqual(4096);
            expect(size + 34).toBeLessThanOrEqual(4000);
          } else {
            expect(tree).toBe(MINER_FEE_TREE);
            expect(BigInt(output.value().as_i64().to_str())).toBe(
              TRANSACTION_FEE,
            );
          }
          const t = output.tokens();
          for (let j = 0; j < t.len(); j++) {
            const id = t.get(j).id().to_str();
            tokens.set(
              id,
              (tokens.get(id) ?? 0n) +
                BigInt(t.get(j).amount().as_i64().to_str()),
            );
          }
        }
        expect(value).toBe(BigInt(count) * 1_000_000_000n);
        expect(tokens.size).toBe(count);
        for (let i = 0; i < count; i++) {
          expect(tokens.get(tokenIdOf(i))).toBe(amountOf(i));
        }
      });
    }

    it('refuses when the value cannot cover fee and one box', () => {
      const boxes = wasm.ErgoBoxes.empty();
      boxes.add(box(1_000_000n, 0));
      boxes.add(box(500_000n, 1));
      expect(() => buildConsolidationTx(boxes, address, 2000)).toThrow(
        /Not enough YOLO to consolidate/,
      );
    });
  });
});
