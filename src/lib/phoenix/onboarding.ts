import { getPhoenixTraderSubaccountAddress, type Authority } from "@ellipsis-labs/rise";
import { AccountRole, address, type Address, type Instruction } from "@solana/kit";
import type { LatchPhoenixContext } from "./client";

export interface ApiInstruction {
  programId: string;
  data: number[];
  keys: { pubkey: string; isSigner: boolean; isWritable: boolean }[];
}

export interface OnboardingPlan {
  needed: boolean;
  traderAccount: string;
  instructions: Instruction[];
}

function roleOf(isSigner: boolean, isWritable: boolean): AccountRole {
  if (isSigner) return isWritable ? AccountRole.WRITABLE_SIGNER : AccountRole.READONLY_SIGNER;
  return isWritable ? AccountRole.WRITABLE : AccountRole.READONLY;
}

export function toKitInstruction(ix: ApiInstruction): Instruction {
  if (ix.data.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 255)) {
    throw new RangeError("instruction data must be bytes");
  }
  return {
    programAddress: address(ix.programId),
    accounts: ix.keys.map((key) => ({
      address: address(key.pubkey),
      role: roleOf(key.isSigner, key.isWritable),
    })),
    data: Uint8Array.from(ix.data),
  };
}

// Our fee payer signs these, so only Phoenix-program instructions for the
// expected trader account are accepted from the API.
export function assertOnboardingInstructions(
  instructions: ApiInstruction[],
  phoenixProgram: Address,
  expectedTrader: Address,
  apiTrader: string,
): void {
  if (apiTrader !== expectedTrader) {
    throw new Error("Phoenix returned an unexpected trader account");
  }
  for (const ix of instructions) {
    if (ix.programId !== phoenixProgram) {
      throw new Error(`onboarding instruction targets an unexpected program: ${ix.programId}`);
    }
  }
}

// Phoenix's builder onboarding route: the user's wallet does not sign; our fee
// payer signs and Phoenix's onboarder co-signs when the transaction is submitted.
export async function planOnboarding(
  ctx: LatchPhoenixContext,
  authority: Authority,
  feePayer: Authority,
): Promise<OnboardingPlan> {
  const phoenixProgram = ctx.instructions.addresses.phoenixProgramAddress;
  const [response, expectedTrader] = await Promise.all([
    ctx.phoenix.api.exchange().buildRegisterIxs({ traderAuthority: authority, txFeePayer: feePayer }),
    getPhoenixTraderSubaccountAddress({
      authority,
      traderPdaIndex: 0,
      subaccountIndex: 0,
      phoenixProgramAddress: phoenixProgram,
    }),
  ]);
  assertOnboardingInstructions(response.instructions, phoenixProgram, expectedTrader, response.traderPda);
  return {
    needed: response.includeRegisterTrader,
    traderAccount: response.traderPda,
    instructions: response.instructions.map(toKitInstruction),
  };
}

export async function submitOnboarding(
  ctx: LatchPhoenixContext,
  authority: Authority,
  feePayer: Authority,
  signedTransactionBase64: string,
): Promise<string> {
  const response = await ctx.phoenix.api.exchange().sendRegisterIxs({
    transaction: signedTransactionBase64,
    traderAuthority: authority,
    txFeePayer: feePayer,
  });
  return response.signature;
}
