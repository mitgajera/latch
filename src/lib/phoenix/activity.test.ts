import { OrderFlags, SelfTradeBehavior, Side, getPlaceMarketOrderEncoder, type BaseLots, type Ticks } from "@ellipsis-labs/rise";
import { getBase58Decoder } from "@solana/kit";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  ACTIVITY_INSTRUCTIONS,
  classifyTransaction,
  decodeMarketOrder,
  type RawInstruction,
  type RawTransaction,
} from "./activity";

const PROGRAM = "EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih";
const WALLET = "92SNriFKWWvsrTutgrkXpz6SXxYJpQdJqGGH5KZ3RCYL";
const TRADER = "Vote111111111111111111111111111111111111111";
const SYSTEM = "11111111111111111111111111111111";
const LOOKUP_ONLY = "Stake11111111111111111111111111111111111111";

const base58 = getBase58Decoder();
const id = (name: keyof typeof ACTIVITY_INSTRUCTIONS) => Uint8Array.from(ACTIVITY_INSTRUCTIONS[name]);

function order(side: Side, reduceOnly: boolean, priceInTicks: bigint | null = 1_500n): Uint8Array {
  return new Uint8Array(
    getPlaceMarketOrderEncoder().encode({
      side,
      priceInTicks: priceInTicks as Ticks | null,
      numBaseLots: 1_000n as BaseLots,
      numQuoteLots: null,
      minBaseLotsToFill: 1_000n as BaseLots,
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
const transfer: RawInstruction = { programIdIndex: 3, accounts: [0, 1], data: base58.decode(new Uint8Array([2, 0, 0, 0])) };

function tx(
  instructions: RawInstruction[],
  options: { traderBefore?: bigint; traderAfter?: bigint; err?: unknown; inner?: RawInstruction[] } = {},
): RawTransaction {
  return {
    blockTime: 1_763_600_000n,
    transaction: {
      signatures: ["5igSig"],
      message: { accountKeys: [WALLET, TRADER, PROGRAM, SYSTEM], instructions },
    },
    meta: {
      err: options.err ?? null,
      preBalances: [5_000_000_000n, options.traderBefore ?? 10_000_000n, 1n, 1n],
      postBalances: [4_000_000_000n, options.traderAfter ?? 10_000_000n, 1n, 1n],
      innerInstructions: options.inner ? [{ index: 0, instructions: options.inner }] : [],
      loadedAddresses: { writable: [], readonly: [] },
    },
  };
}

describe("activity instruction ids", () => {
  it("are the first 8 bytes of sha256 of the global name", () => {
    for (const [name, bytes] of Object.entries(ACTIVITY_INSTRUCTIONS)) {
      const expected = Array.from(createHash("sha256").update(`global:${name}`).digest().subarray(0, 8));
      expect(bytes, name).toEqual(expected);
    }
  });
});

describe("decodeMarketOrder", () => {
  it("reads the side and reduce-only flag from the SDK's own encoding", () => {
    expect(decodeMarketOrder(order(Side.Ask, false))).toEqual({ side: 1, reduceOnly: false });
    expect(decodeMarketOrder(order(Side.Bid, true))).toEqual({ side: 0, reduceOnly: true });
    expect(decodeMarketOrder(order(Side.Bid, true, null))).toEqual({ side: 0, reduceOnly: true });
  });

  it("rejects truncated or malformed data", () => {
    expect(decodeMarketOrder(order(Side.Ask, false).subarray(0, 20))).toBeNull();
    const bad = order(Side.Ask, false);
    bad[10] = 7;
    expect(decodeMarketOrder(bad)).toBeNull();
  });
});

describe("classifyTransaction", () => {
  it("calls a native SOL deposit plus a sell a latch, with the SOL that went in", () => {
    const entry = classifyTransaction(
      tx([transfer, phoenix(id("sync_native")), phoenix(order(Side.Ask, false))], {
        traderBefore: 10_000_000n,
        traderAfter: 1_010_000_000n,
      }),
      PROGRAM,
      TRADER,
    );
    expect(entry).toEqual({ signature: "5igSig", kind: "latch", time: 1_763_600_000, lamports: 1_000_000_000n, ok: true, byAutopilot: false });
  });

  it("calls a reduce-only buy plus a withdrawal an unlatch, with the SOL that came back", () => {
    const entry = classifyTransaction(
      tx([phoenix(order(Side.Bid, true)), phoenix(id("withdraw_native_sol"))], {
        traderBefore: 1_010_000_000n,
        traderAfter: 210_000_000n,
      }),
      PROGRAM,
      TRADER,
    );
    expect(entry.kind).toBe("unlatch");
    expect(entry.lamports).toBe(-800_000_000n);
  });

  it("calls an unlatch whose withdrawal waits for later an unlatch too", () => {
    expect(classifyTransaction(tx([phoenix(order(Side.Bid, true))]), PROGRAM, TRADER).kind).toBe("unlatch");
  });

  it("calls a lone withdrawal SOL returned", () => {
    const entry = classifyTransaction(
      tx([phoenix(id("withdraw_native_sol"))], { traderBefore: 210_000_000n, traderAfter: 10_000_000n }),
      PROGRAM,
      TRADER,
    );
    expect(entry.kind).toBe("returned");
    expect(entry.lamports).toBe(-200_000_000n);
  });

  it("calls account registration a setup", () => {
    expect(classifyTransaction(tx([phoenix(id("register_trader"))]), PROGRAM, TRADER).kind).toBe("setup");
  });

  it("finds Phoenix instructions run from inside another program", () => {
    const wrapped = tx([transfer], { inner: [phoenix(id("sync_native")), phoenix(order(Side.Ask, false))] });
    expect(classifyTransaction(wrapped, PROGRAM, TRADER).kind).toBe("latch");
  });

  it("calls a buy that is not reduce-only, or another program's lookalike data, other", () => {
    expect(classifyTransaction(tx([phoenix(order(Side.Bid, false))]), PROGRAM, TRADER).kind).toBe("other");
    const lookalike: RawInstruction = { programIdIndex: 3, accounts: [], data: base58.decode(id("delegate_trader")) };
    expect(classifyTransaction(tx([lookalike]), PROGRAM, TRADER).kind).toBe("other");
  });

  it("calls a sell of SOL already in the account a latch, as autopilot makes it", () => {
    expect(classifyTransaction(tx([phoenix(order(Side.Ask, false))]), PROGRAM, TRADER).kind).toBe("latch");
  });

  it("reads a delegation to another key as autopilot on and one back to the wallet as autopilot off", () => {
    const keeper = "SysvarRent111111111111111111111111111111111";
    // Accounts: program, two Phoenix accounts, the authority, the trader, the new delegate.
    const delegate = (to: number): RawInstruction => ({ programIdIndex: 2, accounts: [2, 3, 3, 0, 1, to], data: base58.decode(id("delegate_trader")) });
    const on = tx([transfer, phoenix(id("sync_native")), delegate(4)], { traderBefore: 0n, traderAfter: 100_000_000n });
    on.transaction.message.accountKeys = [WALLET, TRADER, PROGRAM, SYSTEM, keeper];
    const onEntry = classifyTransaction(on, PROGRAM, TRADER, WALLET);
    expect(onEntry.kind).toBe("autopilot-on");
    expect(onEntry.lamports).toBe(100_000_000n);
    expect(classifyTransaction(tx([delegate(0)]), PROGRAM, TRADER, WALLET).kind).toBe("autopilot-off");
  });

  it("marks a step signed by another key than the wallet as autopilot's, and none without a wallet", () => {
    const keeper = "SysvarRent111111111111111111111111111111111";
    const raw = tx([phoenix(order(Side.Ask, false))]);
    raw.transaction.message.accountKeys = [keeper, TRADER, PROGRAM, SYSTEM];
    expect(classifyTransaction(raw, PROGRAM, TRADER, WALLET).byAutopilot).toBe(true);
    expect(classifyTransaction(raw, PROGRAM, TRADER).byAutopilot).toBe(false);
    expect(classifyTransaction(tx([phoenix(order(Side.Ask, false))]), PROGRAM, TRADER, WALLET).byAutopilot).toBe(false);
  });

  it("does not call a withdrawal next to an order SOL returned", () => {
    const entry = classifyTransaction(tx([phoenix(order(Side.Bid, false)), phoenix(id("withdraw_native_sol"))]), PROGRAM, TRADER);
    expect(entry.kind).toBe("other");
  });

  it("marks failed transactions and keeps their kind", () => {
    const entry = classifyTransaction(
      tx([transfer, phoenix(id("sync_native")), phoenix(order(Side.Ask, false))], { err: { InstructionError: [2, "x"] } }),
      PROGRAM,
      TRADER,
    );
    expect(entry).toMatchObject({ kind: "latch", ok: false, lamports: 0n });
  });

  it("resolves the program and trader through address lookup tables", () => {
    const raw = tx([]);
    raw.transaction.message = {
      accountKeys: [WALLET, SYSTEM],
      instructions: [
        { programIdIndex: 3, accounts: [0, 2], data: base58.decode(id("sync_native")) },
        { programIdIndex: 3, accounts: [0, 2], data: base58.decode(order(Side.Ask, false)) },
      ],
    };
    raw.meta!.loadedAddresses = { writable: [TRADER], readonly: [PROGRAM, LOOKUP_ONLY] };
    raw.meta!.preBalances = [5n, 1n, 10n, 1n, 1n];
    raw.meta!.postBalances = [5n, 1n, 25n, 1n, 1n];
    const entry = classifyTransaction(raw, PROGRAM, TRADER);
    expect(entry).toMatchObject({ kind: "latch", lamports: 15n });
  });

  it("handles a missing block time and missing meta", () => {
    const raw = tx([phoenix(id("register_trader"))]);
    raw.blockTime = null;
    raw.meta = null;
    expect(classifyTransaction(raw, PROGRAM, TRADER)).toMatchObject({ kind: "setup", time: null, lamports: 0n, ok: false });
  });
});
