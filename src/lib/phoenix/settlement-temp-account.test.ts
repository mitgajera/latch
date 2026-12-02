import { describe, expect, it } from "vitest";
import fixture from "./fixtures/swap-temp-account.json";
import titanFixture from "./fixtures/swap-temp-account-titan.json";
import type { ApiInstruction } from "./onboarding";
import { address } from "@solana/kit";
import {
  assertSettlementSwap,
  assertWalletCoversSettlement,
  SettlementNeedsSol,
  SIGNATURE_FEE_LAMPORTS,
  TOKEN_ACCOUNT_RENT_LAMPORTS,
  type SettlementExpectation,
} from "./settlement";

// Phoenix's real swap answer for Latch's settlement (see the fixture's note). Since late 2026 Phoenix's
// swap first creates a temporary account for its dollar token, swaps into it, then closes it back to the
// user. These tests pin that exact shape and every way it could be bent.

const WALLET = "3WzsSyZ4YaxbbYAZY4serBpuUSjoMp4Hi49cjd5TS3wo";
const TEMP = "396C1GeYjkNTAgQGWJEqJVzAEkhvpuagfXzhvWjsSbDZ";
const STRANGER = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";

const expected: SettlementExpectation = {
  authority: WALLET,
  phoenixProgram: "EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih",
  traderAccount: "914u5MUEYaDr3bVE7HnhcG5nRZL2G5bS2169oSyP4kbb",
  globalConfig: "2zskx2iyCvb6Stg7RBZkt1f6MrF4dpYtMG3yMvKwqtUZ",
  perpAssetMap: "2nHGAaEw3D5dd4hVueaUNoygkQFmoeKqRQWnSPqSMFUC",
  globalVault: "csZXgw2G58hbiWc9ndxaxrQVYVvqdXgQzYLuznEzHJu",
  withdrawQueue: "3c3NTwpg7yW91FxijkHBXwVH1xUifun3Z8TC5eW5Si3K",
  quoteAccount: fixture.expected.quoteAccount,
  wrappedSolAccount: fixture.expected.wrappedSolAccount,
  quoteMint: fixture.expected.canonicalMint,
  arenas: ["HCrPXLByGqRh2szQi3gj7oRdRVBNi1gccAyn4CQCT3HK", "2U32rSzzrQS3eVmGHsnbw5kcqKF3wQXpHGd3hMq5YJok"],
  maxLamportsIn: 250_000n,
  debtMicroUsd: 14_283n,
};

function answer(): ApiInstruction[] {
  return structuredClone(fixture.instructions) as ApiInstruction[];
}

// Positions in Phoenix's answer: 0 is the compute budget, then these.
const [create, swap, close] = [1, 2, 3];

describe("assertSettlementSwap with Phoenix's temporary dollar account", () => {
  it("accepts Phoenix's real answer: create, swap into the temp account, close back to the user", () => {
    const result = assertSettlementSwap(answer(), expected);
    expect(result.amountIn).toBe(199_400n);
    expect(result.createdAccounts).toContain(TEMP);
    // Kept: the temp account, the swap and the close; the compute budget is rebuilt by Latch.
    expect(result.instructions.map((ix) => ix.programAddress)).toEqual([
      "PrtuqNtGg3ssmMP3mwj4cqzCm1yM69qdjexfgUQTqkL",
      expected.phoenixProgram,
      "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
    ]);
  });

  it("refuses a temp account with a stranger as signer, or paid by someone else", () => {
    const strangerSigns = answer();
    strangerSigns[create].keys[0].pubkey = STRANGER;
    expect(() => assertSettlementSwap(strangerSigns, expected)).toThrow(/unexpected signer/);
    const paidByStranger = answer();
    paidByStranger[create].keys[0] = { pubkey: STRANGER, isSigner: false, isWritable: true };
    expect(() => assertSettlementSwap(paidByStranger, expected)).toThrow(/temporary account/);
  });

  it("refuses a temp account for another mint, other data or extra accounts", () => {
    const otherMint = answer();
    otherMint[create].keys[2].pubkey = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
    expect(() => assertSettlementSwap(otherMint, expected)).toThrow(/temporary account/);
    const otherData = answer();
    otherData[create].data = [...otherData[create].data, 0];
    expect(() => assertSettlementSwap(otherData, expected)).toThrow(/temporary account/);
    const extra = answer();
    extra[create].keys.push({ pubkey: STRANGER, isSigner: false, isWritable: true });
    expect(() => assertSettlementSwap(extra, expected)).toThrow(/temporary account/);
  });

  it("refuses a temp account that is an account Latch already knows", () => {
    for (const reserved of [WALLET, expected.quoteAccount, expected.wrappedSolAccount, expected.traderAccount, expected.globalVault, ...expected.arenas]) {
      const reused = answer();
      reused[create].keys[1].pubkey = reserved;
      expect(() => assertSettlementSwap(reused, expected), reserved).toThrow(/temporary account/);
    }
  });

  it("refuses a temp account paid without the user's signature or write access", () => {
    for (const flag of ["isSigner", "isWritable"] as const) {
      const unsigned = answer();
      unsigned[create].keys[0][flag] = false;
      expect(() => assertSettlementSwap(unsigned, expected), flag).toThrow(/temporary account/);
    }
  });

  it("refuses a temp account whose mint, system or token account is writable or swapped", () => {
    for (const index of [2, 3, 4]) {
      const writable = answer();
      writable[create].keys[index].isWritable = true;
      expect(() => assertSettlementSwap(writable, expected), String(index)).toThrow(/temporary account/);
    }
    const swapped = answer();
    [swapped[create].keys[3], swapped[create].keys[4]] = [swapped[create].keys[4], swapped[create].keys[3]];
    expect(() => assertSettlementSwap(swapped, expected)).toThrow(/temporary account/);
  });

  it("refuses a swap that ignores the temp account it created", () => {
    const ignored = answer();
    ignored[swap].keys[9].pubkey = expected.quoteAccount;
    expect(() => assertSettlementSwap(ignored, expected)).toThrow(/quote token account/);
  });

  it("refuses a temp account that is never closed, or closed with its rent going elsewhere", () => {
    const leftOpen = answer().slice(0, close);
    expect(() => assertSettlementSwap(leftOpen, expected)).toThrow(/temporary account/);
    const rentElsewhere = answer();
    rentElsewhere[close].keys[1].pubkey = STRANGER;
    expect(() => assertSettlementSwap(rentElsewhere, expected)).toThrow(/someone other than the user/);
  });

  it("refuses a close with another owner, an unsigned owner, extra accounts or the other token program", () => {
    const otherOwner = answer();
    otherOwner[close].keys[2] = { pubkey: STRANGER, isSigner: false, isWritable: false };
    expect(() => assertSettlementSwap(otherOwner, expected)).toThrow(/someone other than the user/);
    const unsigned = answer();
    unsigned[close].keys[2].isSigner = false;
    expect(() => assertSettlementSwap(unsigned, expected)).toThrow(/someone other than the user/);
    const extra = answer();
    extra[close].keys.push({ pubkey: STRANGER, isSigner: false, isWritable: true });
    expect(() => assertSettlementSwap(extra, expected)).toThrow(/someone other than the user/);
    const token2022 = answer();
    token2022[close].programId = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
    expect(() => assertSettlementSwap(token2022, expected)).toThrow(/someone other than the user/);
  });

  it("refuses closing any token account other than the temp one", () => {
    const wrongAccount = answer();
    wrongAccount[close].keys[0].pubkey = expected.quoteAccount;
    expect(() => assertSettlementSwap(wrongAccount, expected)).toThrow(/unexpected program/);
  });

  it("refuses a close with no temp account, before the swap, or twice", () => {
    const noCreate = answer();
    noCreate.splice(create, 1);
    noCreate[swap - 1].keys[9].pubkey = expected.quoteAccount;
    expect(() => assertSettlementSwap(noCreate, expected)).toThrow(/unexpected program/);
    const early = answer();
    const [closed] = early.splice(close, 1);
    early.splice(swap, 0, closed);
    expect(() => assertSettlementSwap(early, expected)).toThrow(/out of order/);
    const twice = answer();
    twice.push(structuredClone(twice[close]));
    expect(() => assertSettlementSwap(twice, expected)).toThrow(/out of order/);
  });

  it("refuses a second temp account, or one created after the swap", () => {
    const twice = answer();
    twice.splice(create + 1, 0, structuredClone(twice[create]));
    expect(() => assertSettlementSwap(twice, expected)).toThrow(/temporary account/);
    // Created as expected, then created again after the swap.
    const late = answer();
    late.splice(swap + 1, 0, structuredClone(late[create]));
    expect(() => assertSettlementSwap(late, expected)).toThrow(/more than one temporary account|after the swap/);
  });

  it("refuses a swap into the temp account when no temp account was created", () => {
    const noCreate = answer();
    noCreate.splice(create, 1);
    expect(() => assertSettlementSwap(noCreate, expected)).toThrow(/quote token account/);
  });

  it("makes the wallet cover the temp account's rent up front", async () => {
    const { createdAccounts } = assertSettlementSwap(answer(), expected);
    const rpcWith = (walletLamports: bigint) =>
      ({
        getMultipleAccounts: () => ({
          send: async () => ({ value: [{ lamports: walletLamports }, ...createdAccounts.map(() => null)] }),
        }),
      }) as unknown as Parameters<typeof assertWalletCoversSettlement>[0];
    const plan = { createdAccounts: createdAccounts.map((a) => address(a)), priorityFeeLamports: 0n };
    const needed = SIGNATURE_FEE_LAMPORTS + BigInt(createdAccounts.length) * TOKEN_ACCOUNT_RENT_LAMPORTS;
    await expect(assertWalletCoversSettlement(rpcWith(needed), address(WALLET), plan)).resolves.toBeUndefined();
    await expect(assertWalletCoversSettlement(rpcWith(needed - 1n), address(WALLET), plan)).rejects.toBeInstanceOf(SettlementNeedsSol);
  });

  it("accepts Phoenix's real answer routed through another aggregator (Titan)", () => {
    const result = assertSettlementSwap(structuredClone(titanFixture.instructions) as ApiInstruction[], expected);
    expect(result.amountIn).toBe(197_435n);
    expect(result.createdAccounts).toContain(TEMP);
  });

  it("refuses any aggregator that writes to the temp account, whichever it is", () => {
    const titanUsdc = "EhtKqVrWwUsm1853A6rzmsiZ1ZbahCfNZAffZwirxDsf";
    const redirected = structuredClone(titanFixture.instructions) as ApiInstruction[];
    for (const key of redirected[swap].keys) if (key.pubkey === titanUsdc) key.pubkey = TEMP;
    expect(() => assertSettlementSwap(redirected, expected)).toThrow(/outside Phoenix's helper/);
  });

  it("lets only Phoenix's helper write to the temp account", () => {
    // Point the venue's USDC account, which Jupiter writes to, at the temp account instead.
    const venueUsdc = "EhtKqVrWwUsm1853A6rzmsiZ1ZbahCfNZAffZwirxDsf";
    const redirected = answer();
    for (const key of redirected[swap].keys) if (key.pubkey === venueUsdc) key.pubkey = TEMP;
    expect(() => assertSettlementSwap(redirected, expected)).toThrow(/outside Phoenix's helper/);
  });

  it("still refuses an unknown program", () => {
    const unknown = answer();
    unknown[create].programId = STRANGER;
    expect(() => assertSettlementSwap(unknown, expected)).toThrow(/unexpected program/);
  });
});
