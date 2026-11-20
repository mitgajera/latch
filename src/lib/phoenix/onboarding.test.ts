import {
  getPhoenixTraderSubaccountAddress,
  type Authority,
  type BuildRegisterIxsResponse,
  type PhoenixProgramAddress,
} from "@ellipsis-labs/rise";
import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createTransactionMessage,
  generateKeyPairSigner,
  getBase64EncodedWireTransaction,
  partiallySignTransaction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Blockhash,
  type KeyPairSigner,
} from "@solana/kit";
import { describe, expect, it } from "vitest";
import type { LatchPhoenixContext } from "./client";
import { createHash } from "node:crypto";
import {
  MAX_SETUP_INSTRUCTIONS,
  SETUP_INSTRUCTIONS,
  assertOnboardingInstructions,
  assertSignedOnboarding,
  planOnboarding,
  toKitInstruction,
  type ApiInstruction,
} from "./onboarding";

const phoenixId = (name: string) => Array.from(createHash("sha256").update(`global:${name}`).digest().subarray(0, 8));

const PROGRAM = "EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih";
const WALLET = "92SNriFKWWvsrTutgrkXpz6SXxYJpQdJqGGH5KZ3RCYL";
const SYSTEM = "11111111111111111111111111111111";
const ONBOARDER = "Vote111111111111111111111111111111111111111";
const STRANGER = "Stake11111111111111111111111111111111111111";
const COMPUTE_BUDGET = "ComputeBudget111111111111111111111111111111";

// register_trader: id, max positions 128 (u32), preference bits 0 (u32), pda index 0, subaccount 0.
const REGISTER_DATA = [75, 243, 224, 167, 1, 5, 51, 32, 128, 0, 0, 0, 0, 0, 0, 0, 0, 0];

const sample: ApiInstruction = {
  programId: PROGRAM,
  data: REGISTER_DATA,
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
  const signers = [WALLET, ONBOARDER];

  it("accepts Phoenix-only instructions for the expected trader", () => {
    expect(() => assertOnboardingInstructions([sample], program, trader, WALLET, signers)).not.toThrow();
  });

  it("rejects an instruction for any other program, such as a System transfer", () => {
    const transfer: ApiInstruction = { ...sample, programId: SYSTEM };
    expect(() => assertOnboardingInstructions([sample, transfer], program, trader, WALLET, signers)).toThrow(
      /unexpected program/,
    );
  });

  it("rejects a trader account that differs from the locally derived one", () => {
    expect(() => assertOnboardingInstructions([sample], program, trader, SYSTEM, signers)).toThrow(/unexpected trader/);
  });

  it("rejects an instruction that needs a signer other than the user and Phoenix's onboarder", () => {
    const extra: ApiInstruction = { ...sample, keys: [...sample.keys, { pubkey: STRANGER, isSigner: true, isWritable: false }] };
    expect(() => assertOnboardingInstructions([extra], program, trader, WALLET, signers)).toThrow(/unexpected signer/);
  });

  it("rejects Phoenix instructions that are not account setup, such as a deposit", () => {
    const deposit: ApiInstruction = { ...sample, data: [...phoenixId("deposit_funds"), 1, 2, 3] };
    expect(() => assertOnboardingInstructions([deposit], program, trader, WALLET, signers)).toThrow(/not account setup/);
  });

  it("rejects a setup instruction that does not involve the user's trader account", () => {
    const elsewhere: ApiInstruction = { ...sample, keys: sample.keys.filter((key) => key.pubkey !== WALLET) };
    expect(() => assertOnboardingInstructions([elsewhere], program, trader, WALLET, signers)).toThrow(/trader account/);
  });

  it("rejects an account larger than 128 positions, which would raise the user's rent", () => {
    const big: ApiInstruction = { ...sample, data: [...REGISTER_DATA.slice(0, 8), 129, 0, 0, 0, ...REGISTER_DATA.slice(12)] };
    expect(() => assertOnboardingInstructions([big], program, trader, WALLET, signers)).toThrow(/larger account/);
  });

  it("rejects an empty or oversized set of instructions", () => {
    expect(() => assertOnboardingInstructions([], program, trader, WALLET, signers)).toThrow(/0 onboarding/);
    const many = Array.from({ length: MAX_SETUP_INSTRUCTIONS + 1 }, () => sample);
    expect(() => assertOnboardingInstructions(many, program, trader, WALLET, signers)).toThrow(/onboarding instructions/);
  });

  it("knows each setup instruction by its real Phoenix id", () => {
    for (const [name, id] of Object.entries(SETUP_INSTRUCTIONS)) expect(id).toEqual(phoenixId(name));
  });
});

describe("planOnboarding", () => {
  async function fakeContext(response: Partial<BuildRegisterIxsResponse>) {
    const traderPda = await getPhoenixTraderSubaccountAddress({
      authority: WALLET as Authority,
      traderPdaIndex: 0,
      subaccountIndex: 0,
      phoenixProgramAddress: address(PROGRAM) as PhoenixProgramAddress,
    });
    const requests: unknown[] = [];
    const ctx = {
      instructions: { addresses: { phoenixProgramAddress: address(PROGRAM) } },
      phoenix: {
        api: {
          exchange: () => ({
            buildRegisterIxs: async (request: unknown) => {
              requests.push(request);
              return {
                instructions: [{ ...sample, keys: [...sample.keys, { pubkey: traderPda, isSigner: false, isWritable: true }] }],
                traderPda,
                traderOnboarder: ONBOARDER,
                txFeePayer: WALLET,
                maxPositions: 128,
                includeRegisterTrader: true,
                ...response,
              };
            },
          }),
        },
      },
    } as unknown as LatchPhoenixContext;
    return { ctx, requests, traderPda };
  }

  it("asks Phoenix for a transaction paid by the user's own wallet", async () => {
    const { ctx, requests, traderPda } = await fakeContext({});
    const plan = await planOnboarding(ctx, WALLET as Authority);
    expect(requests).toEqual([{ traderAuthority: WALLET, txFeePayer: WALLET }]);
    expect(plan).toMatchObject({ needed: true, traderAccount: traderPda, onboarder: ONBOARDER });
    expect(plan.instructions).toHaveLength(1);
  });

  it("refuses a response that names a different fee payer", async () => {
    const { ctx } = await fakeContext({ txFeePayer: STRANGER });
    await expect(planOnboarding(ctx, WALLET as Authority)).rejects.toThrow(/different fee payer/);
  });

  it("refuses a response asking for a larger account than 128 positions", async () => {
    const { ctx } = await fakeContext({ maxPositions: 256 });
    await expect(planOnboarding(ctx, WALLET as Authority)).rejects.toThrow(/larger account/);
  });

  it("reports when the account is already set up", async () => {
    const { ctx } = await fakeContext({ includeRegisterTrader: false });
    await expect(planOnboarding(ctx, WALLET as Authority)).resolves.toMatchObject({ needed: false });
  });
});

describe("assertSignedOnboarding", () => {
  async function signedSetup(
    options: {
      payer?: KeyPairSigner;
      programId?: string;
      sign?: boolean;
      walletAdds?: number[][];
      data?: number[];
      otherTrader?: boolean;
    } = {},
  ) {
    const user = await generateKeyPairSigner();
    const payer = options.payer ?? user;
    const trader = await getPhoenixTraderSubaccountAddress({
      authority: (options.otherTrader ? STRANGER : user.address) as Authority,
      traderPdaIndex: 0,
      subaccountIndex: 0,
      phoenixProgramAddress: address(PROGRAM) as PhoenixProgramAddress,
    });
    const instruction = toKitInstruction({
      programId: options.programId ?? PROGRAM,
      data: options.data ?? REGISTER_DATA,
      keys: [
        { pubkey: user.address, isSigner: true, isWritable: true },
        { pubkey: ONBOARDER, isSigner: true, isWritable: false },
        { pubkey: trader, isSigner: false, isWritable: true },
      ],
    });
    const compiled = compileTransaction(
      pipe(
        createTransactionMessage({ version: 0 }),
        (message) => setTransactionMessageFeePayer(payer.address, message),
        (message) =>
          setTransactionMessageLifetimeUsingBlockhash(
            { blockhash: SYSTEM as Blockhash, lastValidBlockHeight: 1n },
            message,
          ),
        (message) =>
          appendTransactionMessageInstructions(
            [
              ...(options.walletAdds ?? []).map((data) => ({ programAddress: address(COMPUTE_BUDGET), data: Uint8Array.from(data) })),
              instruction,
            ],
            message,
          ),
      ),
    );
    const keyPairs = options.sign === false ? [] : [user.keyPair, ...(payer === user ? [] : [payer.keyPair])];
    const signed = keyPairs.length ? await partiallySignTransaction(keyPairs, compiled) : compiled;
    return { user, base64: getBase64EncodedWireTransaction(signed) };
  }

  it("accepts a setup paid and signed by the user, still waiting for Phoenix's signature", async () => {
    const { user, base64 } = await signedSetup();
    await expect(assertSignedOnboarding(base64, user.address, address(PROGRAM))).resolves.toBeUndefined();
  });

  it("refuses a transaction paid by someone else", async () => {
    const { user, base64 } = await signedSetup({ payer: await generateKeyPairSigner() });
    await expect(assertSignedOnboarding(base64, user.address, address(PROGRAM))).rejects.toThrow(/paid by your wallet/);
  });

  it("refuses an instruction for another program", async () => {
    const { user, base64 } = await signedSetup({ programId: SYSTEM });
    await expect(assertSignedOnboarding(base64, user.address, address(PROGRAM))).rejects.toThrow(/was changed/);
  });

  it("refuses a signed Phoenix instruction that is not account setup, such as a deposit", async () => {
    const { user, base64 } = await signedSetup({ data: [...phoenixId("deposit_funds"), 0, 0, 0, 0] });
    await expect(assertSignedOnboarding(base64, user.address, address(PROGRAM))).rejects.toThrow(/was changed/);
  });

  it("refuses a signed setup for someone else's trader account", async () => {
    const { user, base64 } = await signedSetup({ otherTrader: true });
    await expect(assertSignedOnboarding(base64, user.address, address(PROGRAM))).rejects.toThrow(/was changed/);
  });

  it("accepts a priority fee a wallet adds, within the caps", async () => {
    // SetComputeUnitLimit 200_000 and SetComputeUnitPrice 50_000 micro-lamports per unit.
    const limit = [2, 0x40, 0x0d, 0x03, 0x00];
    const price = [3, 0x50, 0xc3, 0, 0, 0, 0, 0, 0];
    const { user, base64 } = await signedSetup({ walletAdds: [limit, price] });
    await expect(assertSignedOnboarding(base64, user.address, address(PROGRAM))).resolves.toBeUndefined();
  });

  it("refuses an excessive priority fee or any other compute budget change", async () => {
    const pricey = [3, 0x01, 0x00, 0x10, 0, 0, 0, 0, 0]; // 1_048_577 micro-lamports per unit
    const heap = [1, 0, 0, 1, 0]; // RequestHeapFrame
    for (const add of [pricey, heap]) {
      const { user, base64 } = await signedSetup({ walletAdds: [add] });
      await expect(assertSignedOnboarding(base64, user.address, address(PROGRAM))).rejects.toThrow(/was changed/);
    }
  });

  it("refuses a transaction the user has not signed", async () => {
    const { user, base64 } = await signedSetup({ sign: false });
    await expect(assertSignedOnboarding(base64, user.address, address(PROGRAM))).rejects.toThrow(/missing or invalid/);
  });

  it("refuses a signature that does not match the message", async () => {
    const { user, base64 } = await signedSetup();
    // The message ends with the instruction data [1, 2, 3] and then an empty lookup table count, so
    // the second-to-last byte is instruction data: the transaction still decodes but the signature breaks.
    const bytes = Buffer.from(base64, "base64");
    bytes[bytes.length - 2] ^= 0xff;
    await expect(assertSignedOnboarding(bytes.toString("base64"), user.address, address(PROGRAM))).rejects.toThrow(
      /missing or invalid/,
    );
  });

  it("refuses input that is not a transaction", async () => {
    await expect(assertSignedOnboarding("bm90IGEgdHg=", address(WALLET), address(PROGRAM))).rejects.toThrow(/could not be read/);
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
