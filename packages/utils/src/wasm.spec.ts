import * as wasm from '@minotaur-ergo/ergo-lib';
import { describe, expect, it } from 'vitest';

import { boxIdFromBytes } from './wasm';

describe('boxIdFromBytes', () => {
  /**
   * @target The box id is computed from the box bytes
   * @expect blake2b-256 of the serialized box equals the box id; changing
   * one byte of the box changes it
   */
  it('computes the box id from the serialized box', () => {
    const box = new wasm.ErgoBox(
      wasm.BoxValue.from_i64(wasm.I64.from_str('1000000000')),
      100,
      wasm.Contract.pay_to_address(
        wasm.SecretKey.dlog_from_bytes(
          Uint8Array.from(Buffer.alloc(32, 3)),
        ).get_address(),
      ),
      wasm.TxId.from_str('d'.repeat(64)),
      0,
      new wasm.Tokens(),
    );
    const bytes = box.sigma_serialize_bytes();
    expect(boxIdFromBytes(bytes)).toBe(box.box_id().to_str());
    const changed = Uint8Array.from(bytes);
    changed[changed.length - 1] ^= 1;
    expect(boxIdFromBytes(changed)).not.toBe(box.box_id().to_str());
  });
});
