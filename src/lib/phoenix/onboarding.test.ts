import { AccountRole, address } from "@solana/kit";
import { describe, expect, it } from "vitest";
import { assertOnboardingInstructions, toKitInstruction, type ApiInstruction } from "./onboarding";

const PROGRAM = "EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih";
const WALLET = "92SNriFKWWvsrTutgrkXpz6SXxYJpQdJqGGH5KZ3RCYL";
const SYSTEM = "11111111111111111111111111111111";

const sample: ApiInstruction = {
  programId: PROGRAM,
  data: [75, 243, 224, 167, 1, 5, 51, 32, 128, 0],
  keys: [
    { pubkey: PROGRAM, isSigner: false, isWritable: false },
    { pubkey: WALLET, isSigner: true, isWritable: true },
    { pubkey: WALLET, isSigner: true, isWritable: false },
    { pubkey: SYSTEM, isSigner: false, isWritable: true },
  ],
};

describe("assertOnboardingInstructions", () => {
  const program = address(PROGRAM);
  const trader = address(WALLET);

  it("accepts Phoenix-only instructions for the expected trader", () => {
    expect(() => assertOnboardingInstructions([sample], program, trader, WALLET)).not.toThrow();
  });

  it("rejects an instruction for any other program, such as a System transfer", () => {
    const transfer: ApiInstruction = { ...sample, programId: SYSTEM };
    expect(() => assertOnboardingInstructions([sample, transfer], program, trader, WALLET)).toThrow(/unexpected program/);
  });

  it("rejects a trader account that differs from the locally derived one", () => {
    expect(() => assertOnboardingInstructions([sample], program, trader, SYSTEM)).toThrow(/unexpected trader/);
  });
});

describe("toKitInstruction", () => {
  it("keeps program, data bytes and account order", () => {
    const ix = toKitInstruction(sample);
    expect(ix.programAddress).toBe(PROGRAM);
    expect(Array.from(ix.data ?? [])).toEqual(sample.data);
    expect(ix.accounts?.map((account) => account.address)).toEqual(sample.keys.map((key) => key.pubkey));
  });

  it("maps every signer and writable combination to the matching role", () => {
    const roles = toKitInstruction(sample).accounts?.map((account) => account.role);
    expect(roles).toEqual([
      AccountRole.READONLY,
      AccountRole.WRITABLE_SIGNER,
      AccountRole.READONLY_SIGNER,
      AccountRole.WRITABLE,
    ]);
  });

  it("rejects data that is not bytes and malformed addresses", () => {
    expect(() => toKitInstruction({ ...sample, data: [256] })).toThrow(RangeError);
    expect(() => toKitInstruction({ ...sample, data: [1.5] })).toThrow(RangeError);
    expect(() => toKitInstruction({ ...sample, programId: "not-an-address" })).toThrow();
  });
});
