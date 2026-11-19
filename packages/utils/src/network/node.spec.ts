import { describe, expect, it } from 'vitest';

import { REORG_DEPTH } from './config';
import ErgoNodeNetwork from './node';

const ADDRESS = 'address-under-test';
const PAGE = 100;

// Transactions as /blockchain/transaction/byAddress returns them: newest
// first. Each spends one box of ADDRESS and has no outputs, so the test can
// see which transactions were processed without building boxes.
const makeTxs = (heights: Array<number>) =>
  heights.map((height, index) => ({
    id: `tx-${index}`,
    inclusionHeight: height,
    timestamp: 0,
    inputs: [{ boxId: `box-${index}`, address: ADDRESS, index: 0 }],
    outputs: [],
  }));

// The node's index state. `indexed` is what /blockchain/indexedHeight
// reports as indexedHeight; `failing` makes that call throw.
type NodeState = { full: number; indexed: number; failing?: boolean };

const createNetwork = (
  nodeHeight: number,
  heights: Array<number>,
  state: NodeState = { full: nodeHeight, indexed: nodeHeight },
) => {
  const network = new ErgoNodeNetwork('http://127.0.0.1:1');
  const offsets: Array<number> = [];
  const internal = network as unknown as {
    client: {
      getIndexedHeight: () => Promise<{
        indexedHeight: number;
        fullHeight: number;
      }>;
    };
    getAddressTransactions: (
      address: string,
      limit: number,
      offset: number,
    ) => Promise<unknown>;
  };
  internal.client = {
    getIndexedHeight: async () => {
      if (state.failing) throw new Error('indexedHeight unavailable');
      return { indexedHeight: state.indexed, fullHeight: state.full };
    },
  };
  internal.getAddressTransactions = async (_address, limit, offset) => {
    offsets.push(offset);
    const txs = makeTxs(heights);
    return { items: txs.slice(offset, offset + limit), total: txs.length };
  };
  return { network, offsets };
};

const runSync = async (
  network: ErgoNodeNetwork,
  savedHeight: number,
): Promise<{ result: boolean; spent: Array<string>; saved: Array<number> }> => {
  const spent: Array<string> = [];
  const saved: Array<number> = [];
  const result = await network.syncBoxes(
    ADDRESS,
    savedHeight,
    async (height) => {
      saved.push(height);
    },
    async () => undefined,
    async (boxId) => {
      spent.push(boxId);
    },
  );
  return { result, spent, saved };
};

// `count` heights, newest first, counting down from `top`.
const descending = (top: number, count: number) =>
  Array.from({ length: count }, (_, index) => top - index);

describe('node backend incremental sync', () => {
  it('uses a 120 block reorg window', () => {
    expect(REORG_DEPTH).toBe(120);
  });

  /**
   * @target A first sync (no saved height) reads every page
   * @scenario 250 transactions, saved height 0
   * @expect pages at offsets 0, 100, 200 are read and all 250 processed;
   * the node height is saved
   */
  it('reads every page on a first sync', async () => {
    const { network, offsets } = createNetwork(10_000, descending(9_000, 250));
    const { result, spent, saved } = await runSync(network, 0);
    expect(result).toBe(true);
    expect(offsets).toEqual([0, 100, 200]);
    expect(spent.length).toBe(250);
    expect(saved).toEqual([10_000]);
  });

  /**
   * @target A later sync stops at the first page that is entirely older than
   * savedHeight - REORG_DEPTH
   * @scenario saved height 9_000. Page 1 (offset 0) is new, page 2
   * (offset 100) straddles the reorg window, page 3 (offset 200) is entirely
   * below 9_000 - 120; page 4 exists but must not be read
   * @expect offsets 0, 100, 200 are requested, only pages 1 and 2 are
   * processed, the node height is saved
   */
  it('stops at the first page older than the reorg window', async () => {
    const heights = [
      ...descending(9_500, PAGE), // 9_500 .. 9_401: newer than saved height
      ...descending(8_930, PAGE), // 8_930 .. 8_831: crosses 8_880
      ...descending(8_879, PAGE), // 8_879 .. 8_780: all below 8_880
      ...descending(8_000, PAGE), // never read
    ];
    const { network, offsets } = createNetwork(10_000, heights);
    const { result, spent, saved } = await runSync(network, 9_000);
    expect(result).toBe(true);
    expect(offsets).toEqual([0, 100, 200]);
    expect(spent.length).toBe(2 * PAGE);
    expect(spent).toContain('box-0');
    expect(spent).toContain('box-199');
    expect(spent).not.toContain('box-200');
    expect(saved).toEqual([10_000]);
  });

  /**
   * @target A page with one transaction inside the window is not a stop page
   * @scenario saved height 9_000; page 1 is all below 8_880 except its first
   * (newest) transaction at exactly 8_880
   * @expect page 1 is processed and the next page is read
   */
  it('keeps reading while a page has a transaction inside the window', async () => {
    const heights = [
      9_000 - REORG_DEPTH,
      ...descending(8_879, PAGE - 1),
      ...descending(8_000, PAGE),
    ];
    const { network, offsets } = createNetwork(10_000, heights);
    const { spent } = await runSync(network, 9_000);
    expect(offsets).toEqual([0, 100]);
    expect(spent.length).toBe(PAGE);
  });

  /**
   * @target Nothing is read when the saved height is already the node height
   */
  it('does not page when already at the node height', async () => {
    const { network, offsets } = createNetwork(10_000, descending(9_000, 10));
    const { result, saved } = await runSync(network, 10_000);
    expect(result).toBe(true);
    expect(offsets).toEqual([]);
    expect(saved).toEqual([]);
  });

  /**
   * @target The saved height is the indexed height, not the chain height
   * @scenario node full height 10_000, index at 9_000, first sync
   * @expect 9_000 is saved
   */
  it('saves the indexed height when the index is behind the chain', async () => {
    const { network } = createNetwork(10_000, descending(8_900, 10), {
      full: 10_000,
      indexed: 9_000,
    });
    const { result, saved } = await runSync(network, 0);
    expect(result).toBe(true);
    expect(saved).toEqual([9_000]);
  });

  /**
   * @target The saved height never exceeds the full height
   * @scenario index reports a height above the chain height
   * @expect min(indexed, full) is saved
   */
  it('saves min(indexedHeight, fullHeight)', async () => {
    const { network } = createNetwork(10_000, descending(8_900, 10), {
      full: 9_500,
      indexed: 9_700,
    });
    const { saved } = await runSync(network, 0);
    expect(saved).toEqual([9_500]);
  });

  /**
   * @target A transaction between the indexed and the full height is not
   * lost when the index is more than REORG_DEPTH blocks behind
   * @scenario chain at 10_000, index at 9_000: the first sync saves 9_000. A
   * transaction at 9_500 is then indexed (index at 10_000); its page
   * sits above the old history
   * @expect the second sync reads it
   */
  it('picks up a transaction in the index gap once the index catches up', async () => {
    const state: NodeState = { full: 10_000, indexed: 9_000 };
    const old = descending(8_900, 5);
    const first = createNetwork(10_000, old, state);
    const r1 = await runSync(first.network, 0);
    expect(r1.saved).toEqual([9_000]);
    const savedHeight = r1.saved[0];

    state.indexed = 10_000;
    const second = createNetwork(10_000, [9_500, ...old], state);
    const r2 = await runSync(second.network, savedHeight);
    expect(r2.result).toBe(true);
    expect(r2.spent).toContain('box-0');
    expect(r2.saved).toEqual([10_000]);
  });

  /**
   * @target A failing indexed-height call falls back to a full sync
   * @scenario saved height 9_000, indexedHeight call throws, 250
   * transactions of which all but the first are below the reorg window
   * @expect every page is read and processed, the saved height is not
   * updated, and the sync still succeeds
   */
  it('does a full sync and keeps the saved height when indexedHeight fails', async () => {
    const heights = [9_500, ...descending(5_000, 249)];
    const { network, offsets } = createNetwork(10_000, heights, {
      full: 10_000,
      indexed: 10_000,
      failing: true,
    });
    const { result, spent, saved } = await runSync(network, 9_000);
    expect(result).toBe(true);
    expect(offsets).toEqual([0, 100, 200]);
    expect(spent.length).toBe(250);
    expect(saved).toEqual([]);
  });
});
