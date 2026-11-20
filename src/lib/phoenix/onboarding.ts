import { getPhoenixTraderSubaccountAddress, type Authority, type PhoenixProgramAddress } from "@ellipsis-labs/rise";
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
  type ReadonlyUint8Array,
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

// Phoenix instruction ids are the first 8 bytes of sha256("global:<name>"). Only account setup
// instructions are allowed in onboarding; none of them can move funds.
export const SETUP_INSTRUCTIONS: Record<string, readonly number[]> = {
  register_trader: [75, 243, 224, 167, 1, 5, 51, 32],
  set_trader_capabilities: [62, 229, 116, 154, 147, 69, 49, 46],
  set_trader_capabilities_delegated: [207, 170, 17, 21, 53, 35, 88, 151],
  update_trader_preference_bits: [3, 249, 117, 158, 237, 31, 90, 153],
  onboard_trader: [179, 241, 173, 225, 143, 230, 2, 142],
  onboard_trader_delegated: [255, 230, 93, 95, 134, 32, 49, 103],
};
export const MAX_SETUP_INSTRUCTIONS = 6;
// Account size, and with it the rent the user pays, grows with max positions.
export const MAX_SETUP_POSITIONS = 128;

function setupInstructionName(data: readonly number[]): string | null {
  for (const [name, id] of Object.entries(SETUP_INSTRUCTIONS)) {
    if (id.every((byte, i) => data[i] === byte)) return name;
  }
  return null;
}

// register_trader data: id (8 bytes), then max positions as a little-endian u32.
function registeredMaxPositions(data: ArrayLike<number>): number | null {
  if (data.length < 12) return null;
  return (data[8] | (data[9] << 8) | (data[10] << 16) | (data[11] << 24)) >>> 0;
}

// Why a Phoenix instruction is not acceptable as onboarding, or null when it is: it must be a known
// account-setup instruction, involve the user's own trader account, and not register an oversized account.
function setupProblem(data: ArrayLike<number>, accounts: readonly string[], expectedTrader: string): string | null {
  const name = setupInstructionName(Array.from(data));
  if (!name) return "an instruction that is not account setup";
  if (!accounts.includes(expectedTrader)) return `${name} for another trader account`;
  if (name === "register_trader") {
    const positions = registeredMaxPositions(data);
    if (positions === null || positions > MAX_SETUP_POSITIONS) return "a larger account than expected";
  }
  return null;
}

// The user's wallet signs these, so only known Phoenix account-setup instructions that involve the
// user's own trader account are accepted, and no instruction may need a signer other than the user
// and Phoenix's onboarder (which co-signs when Phoenix submits the transaction).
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
  if (instructions.length === 0 || instructions.length > MAX_SETUP_INSTRUCTIONS) {
    throw new Error(`Phoenix returned ${instructions.length} onboarding instructions`);
  }
  for (const ix of instructions) {
    if (ix.programId !== phoenixProgram) {
      throw new Error(`onboarding instruction targets an unexpected program: ${ix.programId}`);
    }
    const problem = setupProblem(
      ix.data,
      ix.keys.map((key) => key.pubkey),
      expectedTrader,
    );
    if (problem) throw new Error(`onboarding contains ${problem}`);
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
  if (response.maxPositions > MAX_SETUP_POSITIONS) {
    throw new Error("Phoenix returned a larger account than expected");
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

// Some wallets add a priority fee when signing. That is allowed with caps: compute limit at the network
// maximum and price at 1 lamport per compute unit, so at most about 0.0014 SOL extra.
const COMPUTE_BUDGET_PROGRAM = "ComputeBudget111111111111111111111111111111";
const MAX_COMPUTE_UNITS = 1_400_000;
const MAX_MICRO_LAMPORTS_PER_UNIT = 1_000_000n;

function isAllowedComputeBudget(data: ReadonlyUint8Array | undefined): boolean {
  if (!data) return false;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (data[0] === 2 && data.length === 5) return view.getUint32(1, true) <= MAX_COMPUTE_UNITS;
  if (data[0] === 3 && data.length === 9) return view.getBigUint64(1, true) <= MAX_MICRO_LAMPORTS_PER_UNIT;
  return false;
}

// Before relaying a signed onboarding transaction to Phoenix, check it holds only what onboarding may
// contain: it decodes, the user pays, every Phoenix instruction passes the same setup rules as the plan,
// any extra is a capped wallet priority fee, and the user's signature is valid.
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
  const expectedTrader = await getPhoenixTraderSubaccountAddress({
    authority: authority as Authority,
    traderPdaIndex: 0,
    subaccountIndex: 0,
    phoenixProgramAddress: phoenixProgram as PhoenixProgramAddress,
  });
  let setupCount = 0;
  for (const ix of message.instructions) {
    const program = message.staticAccounts[ix.programAddressIndex];
    if (program === COMPUTE_BUDGET_PROGRAM && isAllowedComputeBudget(ix.data)) continue;
    const accounts = (ix.accountIndices ?? []).map((i) => message.staticAccounts[i]);
    if (program !== phoenixProgram || setupProblem(ix.data ?? [], accounts, expectedTrader)) {
      throw new RangeError("The setup transaction was changed, so it was not sent. Try again.");
    }
    setupCount += 1;
  }
  if (setupCount === 0 || setupCount > MAX_SETUP_INSTRUCTIONS) {
    throw new RangeError("The setup transaction was changed, so it was not sent. Try again.");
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
