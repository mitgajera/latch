import type { Authority } from "@ellipsis-labs/rise";
import { AccountRole, address, type Instruction } from "@solana/kit";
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

// Phoenix's builder onboarding route: the user's wallet does not sign; our fee
// payer signs and Phoenix's onboarder co-signs when the transaction is submitted.
export async function planOnboarding(
  ctx: LatchPhoenixContext,
  authority: Authority,
  feePayer: Authority,
): Promise<OnboardingPlan> {
  const response = await ctx.phoenix.api.exchange().buildRegisterIxs({
    traderAuthority: authority,
    txFeePayer: feePayer,
  });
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
