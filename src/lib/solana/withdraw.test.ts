import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  type Blockhash,
  compileTransaction,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  getProgramDerivedAddress,
  type Instruction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
} from "@solana/kit";
import { describe, expect, it } from "vitest";
import {
  checkWithdraw,
  EMPTY_ACCOUNT_RENT_LAMPORTS,
  maxWithdrawLamports,
  verifyWithdrawTransaction,
  WITHDRAW_FEE_LAMPORTS,
  withdrawInstructions,
} from "./withdraw";

const SENDER = "4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T";
const DEST = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";
const SYSTEM = "11111111111111111111111111111111";
const TOKEN = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const SOL = 1_000_000_000n;

const base = { sender: SENDER, destination: DEST, walletLamports: 2n * SOL, destinationAccount: { owner: SYSTEM, executable: false } };

describe("maxWithdrawLamports", () => {
  it("is everything but the network fee, and never negative", () => {
    expect(maxWithdrawLamports(2n * SOL)).toBe(2n * SOL - WITHDRAW_FEE_LAMPORTS);
    expect(maxWithdrawLamports(1_000n)).toBe(0n);
  });
});

describe("checkWithdraw", () => {
  it("accepts a send to an existing wallet, including sending it all", () => {
    expect(() => checkWithdraw({ ...base, lamports: SOL })).not.toThrow();
    expect(() => checkWithdraw({ ...base, lamports: maxWithdrawLamports(base.walletLamports) })).not.toThrow();
  });

  it("refuses nothing, its own address and more than the wallet holds", () => {
    expect(() => checkWithdraw({ ...base, lamports: 0n })).toThrow(RangeError);
    expect(() => checkWithdraw({ ...base, destination: SENDER, lamports: SOL })).toThrow(/own address/);
    expect(() => checkWithdraw({ ...base, lamports: 2n * SOL })).toThrow(/at most 1.999995 SOL/);
    expect(() => checkWithdraw({ ...base, walletLamports: 0n, lamports: SOL })).toThrow(/no SOL to send/);
  });

  it("refuses programs, token accounts and accounts that belong to an app", () => {
    expect(() => checkWithdraw({ ...base, lamports: SOL, destinationAccount: { owner: "BPFLoaderUpgradeab1e11111111111111111111111", executable: true } })).toThrow(/program/);
    expect(() => checkWithdraw({ ...base, lamports: SOL, destinationAccount: { owner: TOKEN, executable: false } })).toThrow(/token account/);
    expect(() => checkWithdraw({ ...base, lamports: SOL, destinationAccount: { owner: "PhoeNiXZ8ByJGLkxNfZRnkUfjvmuYqLR89jjFHGqdXY", executable: false } })).toThrow(/belongs to an app/);
  });

  it("refuses a new program-derived address, which no one can sign for", async () => {
    const [pda] = await getProgramDerivedAddress({ programAddress: address(SYSTEM), seeds: ["latch-test"] });
    expect(() => checkWithdraw({ ...base, destination: pda, destinationAccount: null, lamports: SOL })).toThrow(/no owner who can sign/);
    // An existing system-owned one, such as a multisig vault, is still fine.
    expect(() => checkWithdraw({ ...base, destination: pda, lamports: SOL })).not.toThrow();
  });

  it("refuses a wallet so small the fee would leave it below the rent minimum", () => {
    const tiny = EMPTY_ACCOUNT_RENT_LAMPORTS + WITHDRAW_FEE_LAMPORTS - 1n;
    expect(() => checkWithdraw({ ...base, walletLamports: tiny, lamports: maxWithdrawLamports(tiny) })).toThrow(/too little SOL/);
    const enough = EMPTY_ACCOUNT_RENT_LAMPORTS + WITHDRAW_FEE_LAMPORTS;
    expect(() => checkWithdraw({ ...base, walletLamports: enough, lamports: maxWithdrawLamports(enough) })).not.toThrow();
  });

  it("needs enough to open a new address", () => {
    expect(() => checkWithdraw({ ...base, destinationAccount: null, lamports: EMPTY_ACCOUNT_RENT_LAMPORTS - 1n })).toThrow(/new to Solana/);
    expect(() => checkWithdraw({ ...base, destinationAccount: null, lamports: EMPTY_ACCOUNT_RENT_LAMPORTS })).not.toThrow();
  });

  it("refuses to leave a balance Solana would reject", () => {
    const tooLittleLeft = base.walletLamports - WITHDRAW_FEE_LAMPORTS - 100n;
    expect(() => checkWithdraw({ ...base, lamports: tooLittleLeft })).toThrow(/Send it all with Max/);
    const enoughLeft = base.walletLamports - WITHDRAW_FEE_LAMPORTS - EMPTY_ACCOUNT_RENT_LAMPORTS;
    expect(() => checkWithdraw({ ...base, lamports: enoughLeft })).not.toThrow();
  });
});

describe("withdrawInstructions", () => {
  it("is one system transfer from the sender, who signs, to the destination", () => {
    const [ix, ...rest] = withdrawInstructions(SENDER, DEST, SOL);
    expect(rest).toHaveLength(0);
    expect(ix.programAddress).toBe(SYSTEM);
    expect(ix.accounts?.map((a) => [a.address, a.role])).toEqual([
      [SENDER, AccountRole.WRITABLE_SIGNER],
      [DEST, AccountRole.WRITABLE],
    ]);
    // Discriminator 2 (transfer), then the amount as a little-endian u64.
    expect(Array.from(ix.data!.slice(0, 4))).toEqual([2, 0, 0, 0]);
    expect(new DataView(ix.data!.buffer, ix.data!.byteOffset + 4, 8).getBigUint64(0, true)).toBe(SOL);
  });
});

describe("verifyWithdrawTransaction", () => {
  const BLOCKHASH = { blockhash: "EETubP5AKHgjPAhzPAFcb8BAY1hMH639CWCFTqi3hq1k" as Blockhash, lastValidBlockHeight: 1n };

  function wire(feePayer: string, instructions: Instruction[]): string {
    return getBase64EncodedWireTransaction(
      compileTransaction(
        pipe(
          createTransactionMessage({ version: 0 }),
          (m) => setTransactionMessageFeePayer(address(feePayer), m),
          (m) => setTransactionMessageLifetimeUsingBlockhash(BLOCKHASH, m),
          (m) => appendTransactionMessageInstructions(instructions, m),
        ),
      ),
    );
  }

  it("accepts exactly the reviewed transfer", () => {
    expect(() => verifyWithdrawTransaction(wire(SENDER, withdrawInstructions(SENDER, DEST, SOL)), SENDER, DEST, SOL)).not.toThrow();
  });

  it("refuses a different amount, destination, fee payer or any extra instruction", () => {
    const good = withdrawInstructions(SENDER, DEST, SOL);
    const other = "7sWm7mQmF1kYvqHEbH5aPQdT1N3Pm4p8xT8m2Xh7Zx1q";
    expect(() => verifyWithdrawTransaction(wire(SENDER, withdrawInstructions(SENDER, DEST, 2n * SOL)), SENDER, DEST, SOL)).toThrow(/does not match/);
    expect(() => verifyWithdrawTransaction(wire(SENDER, withdrawInstructions(SENDER, other, SOL)), SENDER, DEST, SOL)).toThrow(/does not match/);
    expect(() => verifyWithdrawTransaction(wire(SENDER, [...good, ...withdrawInstructions(SENDER, other, 1n)]), SENDER, DEST, SOL)).toThrow(/does not match/);
    expect(() => verifyWithdrawTransaction(wire(other, good), SENDER, DEST, SOL)).toThrow(/does not match/);
    expect(() => verifyWithdrawTransaction("not base64 at all!", SENDER, DEST, SOL)).toThrow(/does not match/);
  });
});
