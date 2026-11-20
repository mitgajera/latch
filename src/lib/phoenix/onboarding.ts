import { getPhoenixTraderSubaccountAddress, type Authority } from "@ellipsis-labs/rise";
import {
  AccountRole,
  address,
  getBase64Encoder,
  getCompiledTransactionMessageDecoder,
  getPublicKeyFromAddress,
  getTransactionDecoder,
  verifySignature,
  type Address,
  type CompiledTransactionMessage,
  type Instruction,
  type Transaction,
} from "@solana/kit";
import type { LatchPhoenixContext } from "./client";

export interface ApiInstruction {
  programId: string;
  data: number[];
  keys: { pubkey: string; isSigner: boolean; isWritable: boolean }[];
}

export interface OnboardingPlan {
  needed: boolean;
  traderAccount: string;
  onboarder: string;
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

// The user's wallet signs these, so only Phoenix-program instructions for the expected trader
// account are accepted, and no instruction may need a signer other than the user and Phoenix's
// onboarder (which co-signs when Phoenix submits the transaction).
export function assertOnboardingInstructions(
  instructions: ApiInstruction[],
  phoenixProgram: Address,
  expectedTrader: Address,
  apiTrader: string,
  allowedSigners: readonly string[],
): void {
  if (apiTrader !== expectedTrader) {
    throw new Error("Phoenix returned an unexpected trader account");
  }
  for (const ix of instructions) {
    if (ix.programId !== phoenixProgram) {
      throw new Error(`onboarding instruction targets an unexpected program: ${ix.programId}`);
    }
    const stranger = ix.keys.find((key) => key.isSigner && !allowedSigners.includes(key.pubkey));
    if (stranger) throw new Error(`onboarding instruction needs an unexpected signer: ${stranger.pubkey}`);
  }
}

// Phoenix's onboarding route with the user's own wallet as fee payer: the user signs first, then
// Phoenix's onboarder co-signs and broadcasts when the transaction is submitted back to Phoenix.
export async function planOnboarding(ctx: LatchPhoenixContext, authority: Authority): Promise<OnboardingPlan> {
  const phoenixProgram = ctx.instructions.addresses.phoenixProgramAddress;
  const [response, expectedTrader] = await Promise.all([
    ctx.phoenix.api.exchange().buildRegisterIxs({ traderAuthority: authority, txFeePayer: authority }),
    getPhoenixTraderSubaccountAddress({
      authority,
      traderPdaIndex: 0,
      subaccountIndex: 0,
      phoenixProgramAddress: phoenixProgram,
    }),
  ]);
  if (response.txFeePayer !== authority) {
    throw new Error("Phoenix returned an onboarding transaction for a different fee payer");
  }
  assertOnboardingInstructions(response.instructions, phoenixProgram, expectedTrader, response.traderPda, [
    authority,
    response.traderOnboarder,
  ]);
  return {
    needed: response.includeRegisterTrader,
    traderAccount: response.traderPda,
    onboarder: response.traderOnboarder,
    instructions: response.instructions.map(toKitInstruction),
  };
}

// Before relaying a signed onboarding transaction to Phoenix, check it is what we built: it decodes,
// the user pays, every instruction targets Phoenix, and the user's signature is valid.
export async function assertSignedOnboarding(
  signedTransactionBase64: string,
  authority: Address,
  phoenixProgram: Address,
): Promise<void> {
  let transaction: Transaction;
  let message: CompiledTransactionMessage;
  try {
    transaction = getTransactionDecoder().decode(getBase64Encoder().encode(signedTransactionBase64));
    message = getCompiledTransactionMessageDecoder().decode(transaction.messageBytes);
  } catch {
    throw new RangeError("The signed setup transaction could not be read.");
  }
  if (message.version !== 0) {
    throw new RangeError("The setup transaction has an unexpected format.");
  }
  if (message.staticAccounts[0] !== authority) {
    throw new RangeError("The setup transaction must be paid by your wallet.");
  }
  if (message.addressTableLookups?.length) {
    throw new RangeError("The setup transaction contains unexpected account lookups.");
  }
  for (const ix of message.instructions) {
    if (message.staticAccounts[ix.programAddressIndex] !== phoenixProgram) {
      throw new RangeError("The setup transaction contains an unexpected instruction.");
    }
  }
  const signature = transaction.signatures[authority];
  const key = await getPublicKeyFromAddress(authority);
  if (!signature || !(await verifySignature(key, signature, transaction.messageBytes))) {
    throw new RangeError("Your wallet's signature on the setup transaction is missing or invalid.");
  }
}

export async function submitOnboarding(
  ctx: LatchPhoenixContext,
  authority: Authority,
  signedTransactionBase64: string,
): Promise<string> {
  const response = await ctx.phoenix.api.exchange().sendRegisterIxs({
    transaction: signedTransactionBase64,
    traderAuthority: authority,
    txFeePayer: authority,
  });
  return response.signature;
}
