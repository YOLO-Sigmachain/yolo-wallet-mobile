import * as wasm from '@minotaur-ergo/ergo-lib';
import { DAppPropsType, UnsignedGeneratedTx } from '@minotaur-ergo/types';
import { YOLO_MAINNET } from '@minotaur-ergo/utils';
import { describe, expect, it, vi } from 'vitest';

import { generateChangeBox } from '@/action/tx';

import { airdrop } from './action';
import { TX_FEE } from './params';

// ---- modules that pull in typeorm / capacitor ----
vi.mock('@/action/db', () => ({}));
vi.mock('@/action/wallet', () => ({ getProver: async () => undefined }));
vi.mock('@/utils/browser', () => ({ default: () => undefined }));

// Upstream implementor (dev fee) public key, from its Ergo P2PK address.
const UPSTREAM_DEV_PUBKEY =
  '037692a5cb31a95b30c6f0fc81f78110f76aa5dbf1dcee235b8c021b343978d7ec';
const UPSTREAM_DEV_TREE = '0008cd' + UPSTREAM_DEV_PUBKEY;
// Ergo's miner fee script (720-block lock), unchanged on YOLO.
const MINER_FEE_TREE =
  '1005040004000e36100204a00b08cd0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798ea02d192a39a8cc7a701730073011001020402d19683030193a38cc7b2a57300000193c2b2a57301007473027303830108cdeeac93b1a57304';

const pubKeyAddress = (seed: number) => {
  const secret = wasm.SecretKey.dlog_from_bytes(
    Uint8Array.from(Buffer.alloc(32, seed)),
  );
  return secret.get_address().to_base58(YOLO_MAINNET.prefix);
};

const TOKEN_ID = 'a'.repeat(64);

const inputBox = (value: bigint, address: string, withToken: boolean) => {
  const tokens = new wasm.Tokens();
  if (withToken) {
    tokens.add(
      new wasm.Token(
        wasm.TokenId.from_str(TOKEN_ID),
        wasm.TokenAmount.from_i64(wasm.I64.from_str('1000')),
      ),
    );
  }
  return new wasm.ErgoBox(
    wasm.BoxValue.from_i64(wasm.I64.from_str(value.toString())),
    100,
    wasm.Contract.pay_to_address(wasm.Address.from_base58(address)),
    wasm.TxId.from_str('b'.repeat(64)),
    withToken ? 1 : 0,
    tokens,
  );
};

// The dApp's createChangeBox, as useDAppConnectorProps wires it: the real
// generateChangeBox paying change to the wallet address.
const realChangeBox =
  (wallet: string) =>
  async (
    inputs: wasm.ErgoBoxes,
    outputs: wasm.ErgoBoxCandidates,
    fee: bigint,
    height: number,
  ) => {
    const ins: Array<wasm.ErgoBox> = [];
    for (let i = 0; i < inputs.len(); i++) ins.push(inputs.get(i));
    const outs: Array<wasm.ErgoBoxCandidate> = [];
    for (let i = 0; i < outputs.len(); i++) outs.push(outputs.get(i));
    const change = generateChangeBox(ins, outs, fee, wallet, height);
    return change ? [change] : [];
  };

const sums = (boxes: Array<wasm.ErgoBox | wasm.ErgoBoxCandidate>) => {
  let value = 0n;
  const tokens = new Map<string, bigint>();
  boxes.forEach((box) => {
    value += BigInt(box.value().as_i64().to_str());
    const t = box.tokens();
    for (let i = 0; i < t.len(); i++) {
      const id = t.get(i).id().to_str();
      tokens.set(
        id,
        (tokens.get(id) ?? 0n) + BigInt(t.get(i).amount().as_i64().to_str()),
      );
    }
  });
  return { value, tokens };
};

const tokenBox = (
  value: bigint,
  address: string,
  tokens: Array<[string, bigint]>,
  index: number,
) => {
  const t = new wasm.Tokens();
  tokens.forEach(([id, amount]) =>
    t.add(
      new wasm.Token(
        wasm.TokenId.from_str(id),
        wasm.TokenAmount.from_i64(wasm.I64.from_str(amount.toString())),
      ),
    ),
  );
  return new wasm.ErgoBox(
    wasm.BoxValue.from_i64(wasm.I64.from_str(value.toString())),
    100,
    wasm.Contract.pay_to_address(wasm.Address.from_base58(address)),
    wasm.TxId.from_str('e'.repeat(64)),
    index,
    t,
  );
};

const makeProps = (
  wallet: string,
  inputs: wasm.ErgoBoxes,
  sink: { tx?: UnsignedGeneratedTx; errors: Array<string> },
) =>
  ({
    getDefaultAddress: async () => wallet,
    chain: {
      prefix: YOLO_MAINNET.prefix,
      getNetwork: () => ({ getHeight: async () => 1000 }),
    },
    getCoveringForErgAndToken: async () => ({ covered: true, boxes: inputs }),
    createChangeBox: realChangeBox(wallet),
    signAndSendTx: (tx: UnsignedGeneratedTx) => {
      sink.tx = tx;
    },
    showNotification: (message: string) => {
      sink.errors.push(message);
    },
  }) as unknown as DAppPropsType;

const treeOf = (address: string) =>
  wasm.Address.from_base58(address).to_ergo_tree().to_base16_bytes();

describe('airdrop transaction', () => {
  /**
   * @target No transaction built by the airdrop dApp pays the upstream dev
   * @scenario
   * - airdrop 0.1 YOLO and 10 tokens to two YOLO mainnet addresses
   * @expect
   * - outputs are only the recipients, the change box and the miner fee
   * - no output pays the upstream implementor key
   * - the miner fee box uses Ergo's fee script, value TX_FEE
   * - value and tokens are conserved
   */
  it('pays only recipients, change and the miner fee', async () => {
    const wallet = pubKeyAddress(1);
    const recipients = [pubKeyAddress(2), pubKeyAddress(3)];
    const inputs = wasm.ErgoBoxes.empty();
    inputs.add(inputBox(5_000_000_000n, wallet, false));
    inputs.add(inputBox(1_000_000_000n, wallet, true));
    let captured: UnsignedGeneratedTx | undefined;
    const errors: Array<string> = [];
    const props = {
      getDefaultAddress: async () => wallet,
      chain: {
        prefix: YOLO_MAINNET.prefix,
        getNetwork: () => ({ getHeight: async () => 1000 }),
      },
      getCoveringForErgAndToken: async () => ({ covered: true, boxes: inputs }),
      createChangeBox: realChangeBox(wallet),
      signAndSendTx: (tx: UnsignedGeneratedTx) => {
        captured = tx;
      },
      showNotification: (message: string) => {
        errors.push(message);
      },
    } as unknown as DAppPropsType;

    await airdrop(
      props,
      recipients,
      { [TOKEN_ID]: { amount: 10n, total: 1000n, hasError: false } },
      100_000_000n,
    );

    expect(errors).toEqual([]);
    expect(captured).toBeDefined();
    const tx = captured!.tx as wasm.UnsignedTransaction;
    const outputs = tx.output_candidates();
    const trees: Array<string> = [];
    let outValue = 0n;
    let outTokens = 0n;
    for (let i = 0; i < outputs.len(); i++) {
      trees.push(outputs.get(i).ergo_tree().to_base16_bytes());
      outValue += BigInt(outputs.get(i).value().as_i64().to_str());
      const t = outputs.get(i).tokens();
      for (let j = 0; j < t.len(); j++)
        outTokens += BigInt(t.get(j).amount().as_i64().to_str());
    }
    expect(trees).not.toContain(UPSTREAM_DEV_TREE);
    expect(trees.some((t) => t.includes(UPSTREAM_DEV_PUBKEY))).toBe(false);
    const allowed = new Set([
      ...recipients.map(treeOf),
      treeOf(wallet),
      MINER_FEE_TREE,
    ]);
    trees.forEach((t) => expect(allowed.has(t)).toBe(true));
    // 2 recipients + change + miner fee
    expect(outputs.len()).toBe(4);
    const feeIndex = trees.indexOf(MINER_FEE_TREE);
    expect(feeIndex).toBeGreaterThanOrEqual(0);
    expect(BigInt(outputs.get(feeIndex).value().as_i64().to_str())).toBe(
      TX_FEE,
    );
    expect(outValue).toBe(6_000_000_000n);
    expect(outTokens).toBe(1000n);
  });

  /**
   * @target Change keeps every token the airdrop does not send
   * @scenario inputs hold four tokens across three boxes; the airdrop sends
   * one of them (and lists a second with amount 0)
   * @expect value and every token are conserved; the change box holds the
   * three untouched tokens and the rest of the sent one
   */
  it('keeps several tokens in the change box', async () => {
    const wallet = pubKeyAddress(1);
    const recipients = [pubKeyAddress(2), pubKeyAddress(3), pubKeyAddress(4)];
    const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((x) => x.repeat(64));
    const inputArray = [
      tokenBox(
        2_000_000_000n,
        wallet,
        [
          [a, 100n],
          [b, 50n],
        ],
        0,
      ),
      tokenBox(
        3_000_000n,
        wallet,
        [
          [a, 30n],
          [c, 7n],
        ],
        1,
      ),
      tokenBox(1_000_000n, wallet, [[d, 1n]], 2),
    ];
    const inputs = wasm.ErgoBoxes.empty();
    inputArray.forEach((box) => inputs.add(box));
    const sink: { tx?: UnsignedGeneratedTx; errors: Array<string> } = {
      errors: [],
    };
    await airdrop(
      makeProps(wallet, inputs, sink),
      recipients,
      {
        [a]: { amount: 40n, total: 130n, hasError: false },
        [c]: { amount: 0n, total: 7n, hasError: false },
      },
      10_000_000n,
    );
    expect(sink.errors).toEqual([]);
    const tx = sink.tx!.tx as wasm.UnsignedTransaction;
    const candidates = tx.output_candidates();
    const outputs: Array<wasm.ErgoBoxCandidate> = [];
    for (let i = 0; i < candidates.len(); i++) outputs.push(candidates.get(i));
    const before = sums(inputArray);
    const after = sums(outputs);
    expect(after.value).toBe(before.value);
    expect([...after.tokens].sort()).toEqual([...before.tokens].sort());
    // recipients + change + fee
    expect(outputs.length).toBe(5);
    const change = outputs.find(
      (box) => box.ergo_tree().to_base16_bytes() === treeOf(wallet),
    )!;
    const changeTokens = sums([change]).tokens;
    expect(changeTokens.get(a)).toBe(130n - 3n * 40n);
    expect(changeTokens.get(b)).toBe(50n);
    expect(changeTokens.get(c)).toBe(7n);
    expect(changeTokens.get(d)).toBe(1n);
  });

  /**
   * @target The airdrop never pays an Ergo ("9...") address
   * @scenario one YOLO recipient and one Ergo mainnet recipient
   * @expect no transaction; an error naming the Ergo address
   */
  it('refuses an Ergo recipient', async () => {
    const wallet = pubKeyAddress(1);
    const ergo = wasm.SecretKey.dlog_from_bytes(
      Uint8Array.from(Buffer.alloc(32, 9)),
    )
      .get_address()
      .to_base58(wasm.NetworkPrefix.Mainnet);
    expect(ergo.startsWith('9')).toBe(true);
    const inputs = wasm.ErgoBoxes.empty();
    inputs.add(inputBox(1_000_000_000n, wallet, false));
    const sink: { tx?: UnsignedGeneratedTx; errors: Array<string> } = {
      errors: [],
    };
    await airdrop(
      makeProps(wallet, inputs, sink),
      [pubKeyAddress(2), ergo],
      {},
      10_000_000n,
    );
    expect(sink.tx).toBeUndefined();
    expect(sink.errors.length).toBe(1);
    expect(sink.errors[0]).toContain('Invalid recipient address');
    expect(sink.errors[0]).toContain(ergo);
  });
});
