import { DISCRIMINANTS, OrderFlags, SelfTradeBehavior, Side, getPlaceMarketOrderEncoder, type BaseLots, type Ticks } from "@ellipsis-labs/rise";
import { getBase58Decoder } from "@solana/kit";
import { describe, expect, it } from "vitest";
import { ACTIVITY_INSTRUCTIONS, type RawInstruction, type RawTransaction } from "@/lib/phoenix/activity";
import { RECENT_LIMIT, aggregateProof, toProofEntry, type ProofEntry, type WalletSnapshot } from "./proof";

const PROGRAM = "EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih";
const WALLET = "3WzsSyZ4YaxbbYAZY4serBpuUSjoMp4Hi49cjd5TS3wo";
const TRADER = "Vote111111111111111111111111111111111111111";
const SYSTEM = "11111111111111111111111111111111";

const base58 = getBase58Decoder();
const id = (name: keyof typeof ACTIVITY_INSTRUCTIONS) => Uint8Array.from(ACTIVITY_INSTRUCTIONS[name]);

function order(side: Side, reduceOnly: boolean): Uint8Array {
  return new Uint8Array(
    getPlaceMarketOrderEncoder().encode({
      side,
      priceInTicks: 1_500n as Ticks,
      numBaseLots: 20n as BaseLots,
      numQuoteLots: null,
      minBaseLotsToFill: 20n as BaseLots,
      minQuoteLotsToFill: 0n as never,
      selfTradeBehavior: SelfTradeBehavior.CancelProvide,
      matchLimit: null,
      clientOrderId: 0n,
      lastValidSlot: null,
      orderFlags: reduceOnly ? OrderFlags.ReduceOnly : OrderFlags.None,
      cancelExisting: false,
    }),
  );
}

// Account keys: 0 wallet, 1 trader, 2 Phoenix, 3 system program.
const phoenix = (data: Uint8Array): RawInstruction => ({ programIdIndex: 2, accounts: [0, 1], data: base58.decode(data) });
const system: RawInstruction = { programIdIndex: 3, accounts: [0, 1], data: base58.decode(new Uint8Array([2, 0, 0, 0])) };
const swapNative = phoenix(Uint8Array.from([...DISCRIMINANTS.SWAP_NATIVE, 1, 0, 0, 0]));

function tx(
  instructions: RawInstruction[],
  options: { traderDelta?: bigint; err?: unknown; inner?: RawInstruction[]; signature?: string } = {},
): RawTransaction {
  return {
    blockTime: 1_796_362_000,
    transaction: {
      signatures: [options.signature ?? "5igSig"],
      message: { accountKeys: [WALLET, TRADER, PROGRAM, SYSTEM], instructions },
    },
    meta: {
      err: options.err ?? null,
      preBalances: [5_000_000_000, 10_000_000, 1, 1],
      postBalances: [5_000_000_000, Number(10_000_000n + (options.traderDelta ?? 0n)), 1, 1],
      innerInstructions: options.inner ? [{ index: 0, instructions: options.inner }] : [],
      loadedAddresses: { writable: [], readonly: [] },
    },
  };
}

const read = (raw: RawTransaction) => toProofEntry(raw, WALLET, PROGRAM, TRADER);

describe("toProofEntry", () => {
  it("reads a latch and the SOL that went in", () => {
    const entry = read(tx([system, phoenix(id("sync_native")), phoenix(order(Side.Ask, false))], { traderDelta: 200_000_000n }));
    expect(entry).toEqual({ wallet: WALLET, signature: "5igSig", kind: "latch", time: 1_796_362_000, lamports: 200_000_000n });
  });

  it("reads an unlatch and gives the SOL that came out as a positive amount", () => {
    const entry = read(tx([phoenix(order(Side.Bid, true)), phoenix(id("withdraw_native_sol"))], { traderDelta: -198_000_000n }));
    expect(entry?.kind).toBe("unlatch");
    expect(entry?.lamports).toBe(198_000_000n);
  });

  it("reads a settlement from the swap, even though it also withdraws", () => {
    expect(read(tx([swapNative, phoenix(id("withdraw_native_sol"))]))?.kind).toBe("settle");
  });

  it("finds a settlement swap inside inner instructions", () => {
    expect(read(tx([system], { inner: [swapNative, phoenix(id("withdraw_native_sol"))] }))?.kind).toBe("settle");
  });

  it("does not take a swap id from another program as a settlement", () => {
    const foreign: RawInstruction = { ...swapNative, programIdIndex: 3 };
    expect(read(tx([foreign, phoenix(id("withdraw_native_sol"))]))?.kind).toBe("returned");
  });

  it("keeps account setup", () => {
    expect(read(tx([phoenix(id("register_trader"))]))?.kind).toBe("setup");
  });

  it("drops failed transactions and ones that are not a Latch step", () => {
    expect(read(tx([system, phoenix(id("sync_native")), phoenix(order(Side.Ask, false))], { err: { InstructionError: [1, "x"] } }))).toBeNull();
    expect(read(tx([system]))).toBeNull();
  });
});

function entry(signature: string, kind: ProofEntry["kind"], time: number | null, wallet = WALLET): ProofEntry {
  return { wallet, signature, kind, time, lamports: 1n };
}

function wallet(overrides: Partial<WalletSnapshot> = {}): WalletSnapshot {
  return { wallet: WALLET, latched: null, entries: [], complete: true, ...overrides };
}

describe("aggregateProof", () => {
  it("is all zeros with nothing latched and no history", () => {
    const proof = aggregateProof([wallet()], 1_000_000);
    expect(proof).toMatchObject({
      wallets: [WALLET],
      latchedWallets: 0,
      latchedLamports: 0n,
      lockedValueMicroUsd: 0n,
      earnedMicroUsd: 0n,
      latches: 0,
      unlatches: 0,
      settlements: 0,
      totalsComplete: true,
      recent: [],
      updatedAt: 1_000,
    });
  });

  it("adds up open latches at the price each was locked at", () => {
    const proof = aggregateProof([
      wallet({ latched: { lamports: 2_000_000_000n, entryPriceMicroUsd: 150_000_000n, earnedMicroUsd: 120_000n } }),
      wallet({ wallet: "other", latched: { lamports: 500_000_000n, entryPriceMicroUsd: 140_000_000n, earnedMicroUsd: 30_000n } }),
      wallet({ wallet: "empty" }),
    ]);
    expect(proof.latchedWallets).toBe(2);
    expect(proof.latchedLamports).toBe(2_500_000_000n);
    expect(proof.lockedValueMicroUsd).toBe(300_000_000n + 70_000_000n);
    expect(proof.earnedMicroUsd).toBe(150_000n);
    expect(proof.wallets).toEqual([WALLET, "other", "empty"]);
  });

  it("counts each kind once and lists newest first, undated first of all", () => {
    const proof = aggregateProof([
      wallet({ entries: [entry("a", "latch", 100), entry("b", "unlatch", 300), entry("c", "settle", 400)] }),
      wallet({ wallet: "other", entries: [entry("d", "latch", 200, "other"), entry("e", "setup", null, "other"), entry("a", "latch", 100, "other")] }),
    ]);
    expect([proof.latches, proof.unlatches, proof.settlements]).toEqual([2, 1, 1]);
    expect(proof.recent.map((e) => e.signature)).toEqual(["e", "c", "b", "d", "a"]);
  });

  it("keeps only the newest entries", () => {
    const entries = Array.from({ length: RECENT_LIMIT + 5 }, (_, i) => entry(`s${i}`, "latch", i));
    const proof = aggregateProof([wallet({ entries })]);
    expect(proof.recent).toHaveLength(RECENT_LIMIT);
    expect(proof.recent[0].signature).toBe(`s${RECENT_LIMIT + 4}`);
    expect(proof.latches).toBe(RECENT_LIMIT + 5);
  });

  it("says totals are a floor when any wallet has more history than was read", () => {
    expect(aggregateProof([wallet(), wallet({ complete: false })]).totalsComplete).toBe(false);
  });
});
