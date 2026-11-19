import * as wasm from '@minotaur-ergo/ergo-lib';
import { mnemonicToSeedSync } from 'bip39';
import { describe, expect, it } from 'vitest';

import {
  deriveAddressFromMnemonic,
  deriveAddressFromXPub,
  RootPathWithoutIndex,
} from './address';
import { YOLO_MAINNET, YOLO_TESTNET } from './network/config';
import { isValidAddress } from './wasm';
import { bip32 } from './xpub';

// ergo-appkit's standard test mnemonic (public test vector, holds nothing).
const TEST_MNEMONIC =
  'slow silly start wash bundle suffer bulb ancient height spin express remind today effort helmet';
const VECTOR = {
  ergoMainnet: '9eatpGQdYNjTi5ZZLK7Bo7C3ms6oECPnxbQTRn6sDcBNLMYSCa8',
  yoloTestnet: '3Wvg3Q2oS12w3zHrQYdPvacz2j5Y9vY2Q2ZVQhKcisfZsdWR8YxD',
  yoloMainnet: '5tCmByoCETh8eGW9FkwgfN8n1gHyWcsf16XaMxs8aXixNvfzrEng',
};
// secp256k1 generator point as P2PK under prefix 32.
const GENERATOR_YOLO_MAINNET =
  '5tDcyTdyNQGaarUemFUygy9FNFcdEn1qNu9xdJmVc46Y6qrKyXV1';
const GENERATOR_PUBKEY =
  '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798';

describe('YOLO address generation', () => {
  /**
   * @target Derivation path stays Ergo's m/44'/429'
   */
  it("keeps Ergo's derivation path", () => {
    expect(RootPathWithoutIndex).toBe("m/44'/429'/0'/0");
  });

  /**
   * @target Mnemonic vector under prefixes 16 and 32
   * @scenario derive index 0 from the appkit test mnemonic, empty passphrase
   * @expect the published vectors for YOLO testnet and YOLO mainnet
   */
  it('derives the test mnemonic vectors for prefixes 16 and 32', async () => {
    const testnet = await deriveAddressFromMnemonic(
      TEST_MNEMONIC,
      '',
      YOLO_TESTNET.prefix,
      0,
    );
    const mainnet = await deriveAddressFromMnemonic(
      TEST_MNEMONIC,
      '',
      YOLO_MAINNET.prefix,
      0,
    );
    expect(testnet.path).toBe("m/44'/429'/0'/0/0");
    expect(testnet.address).toBe(VECTOR.yoloTestnet);
    expect(mainnet.address).toBe(VECTOR.yoloMainnet);
    expect(mainnet.address.startsWith('5')).toBe(true);
    // same key as Ergo mainnet: only the prefix differs
    const ergo = await deriveAddressFromMnemonic(
      TEST_MNEMONIC,
      '',
      wasm.NetworkPrefix.Mainnet,
      0,
    );
    expect(ergo.address).toBe(VECTOR.ergoMainnet);
  });

  /**
   * @target Read-only (xpub) derivation gives the same addresses
   */
  it('derives the same vectors from the extended public key', () => {
    const seed = mnemonicToSeedSync(TEST_MNEMONIC, '');
    const account = bip32.fromSeed(seed).derivePath(RootPathWithoutIndex);
    const xPub = account.neutered().toBase58();
    expect(deriveAddressFromXPub(xPub, YOLO_MAINNET.prefix, 0).address).toBe(
      VECTOR.yoloMainnet,
    );
    expect(deriveAddressFromXPub(xPub, YOLO_TESTNET.prefix, 0).address).toBe(
      VECTOR.yoloTestnet,
    );
  });

  /**
   * @target Generator point reference vector under prefix 32
   */
  it('encodes the generator point under prefix 32', () => {
    const address = wasm.Address.from_public_key(
      Uint8Array.from(Buffer.from(GENERATOR_PUBKEY, 'hex')),
    );
    expect(address.to_base58(YOLO_MAINNET.prefix)).toBe(GENERATOR_YOLO_MAINNET);
  });
});

describe('YOLO address validation', () => {
  /**
   * @target isValidAddress with a network prefix
   * @expect YOLO addresses accepted on their network, Ergo "9..." rejected
   */
  it('accepts YOLO mainnet addresses and rejects Ergo mainnet ones', () => {
    expect(isValidAddress(VECTOR.yoloMainnet, YOLO_MAINNET.prefix)).toBe(true);
    expect(isValidAddress(GENERATOR_YOLO_MAINNET, YOLO_MAINNET.prefix)).toBe(
      true,
    );
    expect(isValidAddress(VECTOR.ergoMainnet, YOLO_MAINNET.prefix)).toBe(false);
    expect(isValidAddress(VECTOR.yoloTestnet, YOLO_MAINNET.prefix)).toBe(false);
  });

  it('accepts YOLO testnet addresses only on testnet', () => {
    expect(isValidAddress(VECTOR.yoloTestnet, YOLO_TESTNET.prefix)).toBe(true);
    expect(isValidAddress(VECTOR.yoloMainnet, YOLO_TESTNET.prefix)).toBe(false);
    expect(isValidAddress(VECTOR.ergoMainnet, YOLO_TESTNET.prefix)).toBe(false);
  });

  it('rejects a corrupted address', () => {
    const corrupted = VECTOR.yoloMainnet.slice(0, -1) + 'h';
    expect(isValidAddress(corrupted, YOLO_MAINNET.prefix)).toBe(false);
  });

  /**
   * @target The patched ergo-lib-wasm build is the one resolved
   * @expect from_yolo_mainnet_str exists and the strict parsers keep apart
   */
  it('resolves the patched ergo-lib-wasm', () => {
    expect(
      wasm.Address.from_yolo_mainnet_str(VECTOR.yoloMainnet).to_base58(
        YOLO_MAINNET.prefix,
      ),
    ).toBe(VECTOR.yoloMainnet);
    expect(() =>
      wasm.Address.from_yolo_mainnet_str(VECTOR.ergoMainnet),
    ).toThrow();
    expect(() => wasm.Address.from_mainnet_str(VECTOR.yoloMainnet)).toThrow();
    expect(() => wasm.Address.from_testnet_str(VECTOR.yoloMainnet)).toThrow();
  });
});
