import { getTransferSolInstruction, SYSTEM_PROGRAM_ADDRESS } from "@solana-program/system";
import { ASSOCIATED_TOKEN_PROGRAM_ADDRESS, TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";
import {
  address,
  createNoopSigner,
  getBase64Encoder,
  getCompiledTransactionMessageDecoder,
  getTransactionDecoder,
  isOffCurveAddress,
  type Address,
  type Instruction,
} from "@solana/kit";

// Sending SOL out of a Latch (Privy) wallet to another address. All amounts are lamports.

// The rent-exempt minimum for an account with no data. Solana refuses to open a new account below it
// and refuses to leave an existing account with a balance between zero and it.
export const EMPTY_ACCOUNT_RENT_LAMPORTS = 890_880n;
// One signature's base fee. Latch adds no priority fee to this transaction.
export const WITHDRAW_FEE_LAMPORTS = 5_000n;

const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

export interface DestinationAccount {
  owner: string;
  executable: boolean;
}

function sol(lamports: bigint): string {
  const whole = lamports / 1_000_000_000n;
  const fraction = (lamports % 1_000_000_000n).toString().padStart(9, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole.toString();
}

// The most that can be sent: everything but the fee, which leaves the wallet empty and so allowed.
export function maxWithdrawLamports(walletLamports: bigint): bigint {
  return walletLamports > WITHDRAW_FEE_LAMPORTS ? walletLamports - WITHDRAW_FEE_LAMPORTS : 0n;
}

// Checks a withdrawal and throws a RangeError, worded for the user, when it cannot or should not be sent.
// `destinationAccount` is null when nothing exists at that address yet.
export function checkWithdraw({
  sender,
  destination,
  lamports,
  walletLamports,
  destinationAccount,
}: {
  sender: string;
  destination: string;
  lamports: bigint;
  walletLamports: bigint;
  destinationAccount: DestinationAccount | null;
}): void {
  if (lamports <= 0n) throw new RangeError("Enter an amount to send.");
  if (destination === sender) throw new RangeError("That is this wallet's own address. Enter the address you want to send to.");
  if (destinationAccount) {
    if (destinationAccount.executable) throw new RangeError("That address is a program, not a wallet. SOL sent there could not be recovered.");
    const owner = destinationAccount.owner;
    if (owner === TOKEN_PROGRAM_ADDRESS || owner === TOKEN_2022_PROGRAM || owner === ASSOCIATED_TOKEN_PROGRAM_ADDRESS) {
      throw new RangeError("That address is a token account, not a wallet. Send to the wallet's own address instead.");
    }
    if (owner !== SYSTEM_PROGRAM_ADDRESS) {
      throw new RangeError("That address belongs to an app, not a wallet. SOL sent there could get stuck. Send to a wallet address.");
    }
  } else if (isOffCurveAddress(address(destination))) {
    // No key exists for a program-derived address, and nothing lives there yet: SOL sent would be stuck.
    throw new RangeError("That address belongs to an app and has no owner who can sign. Send to a wallet address.");
  } else if (lamports < EMPTY_ACCOUNT_RENT_LAMPORTS) {
    throw new RangeError(`That address is new to Solana, so it needs at least ${sol(EMPTY_ACCOUNT_RENT_LAMPORTS)} SOL to open.`);
  }
  const max = maxWithdrawLamports(walletLamports);
  if (max === 0n) throw new RangeError("This wallet has no SOL to send.");
  // Solana takes the fee first, and the wallet may not sit below the rent minimum in between.
  if (max < EMPTY_ACCOUNT_RENT_LAMPORTS) {
    throw new RangeError(`This wallet holds too little SOL to send: Solana needs at least ${sol(EMPTY_ACCOUNT_RENT_LAMPORTS + WITHDRAW_FEE_LAMPORTS)} SOL in it.`);
  }
  if (lamports > max) throw new RangeError(`Not enough SOL. You can send at most ${sol(max)} SOL after the network fee.`);
  const left = walletLamports - WITHDRAW_FEE_LAMPORTS - lamports;
  if (left > 0n && left < EMPTY_ACCOUNT_RENT_LAMPORTS) {
    throw new RangeError(
      `That would leave less than ${sol(EMPTY_ACCOUNT_RENT_LAMPORTS)} SOL, which Solana does not allow. Send it all with Max, or leave at least ${sol(EMPTY_ACCOUNT_RENT_LAMPORTS)} SOL.`,
    );
  }
}

// Checks, in the browser, that a transaction to be signed is exactly the reviewed withdrawal: one system
// transfer of `lamports` from `sender` to `destination`, paid by `sender`, nothing else. Whatever the
// server sends, the wallet never signs anything different from what the user approved.
export function verifyWithdrawTransaction(base64: string, sender: string, destination: string, lamports: bigint): void {
  const fail = () => {
    throw new Error("The transaction to sign does not match what you reviewed. Nothing was sent.");
  };
  let message;
  try {
    const { messageBytes } = getTransactionDecoder().decode(getBase64Encoder().encode(base64));
    message = getCompiledTransactionMessageDecoder().decode(messageBytes);
  } catch {
    return fail();
  }
  if (message.version !== 0 || (message.addressTableLookups?.length ?? 0) > 0) return fail();
  const { header, staticAccounts, instructions } = message;
  if (header.numSignerAccounts !== 1 || header.numReadonlySignerAccounts !== 0 || header.numReadonlyNonSignerAccounts !== 1) return fail();
  if (staticAccounts.length !== 3 || staticAccounts[0] !== sender || staticAccounts[1] !== destination || staticAccounts[2] !== SYSTEM_PROGRAM_ADDRESS) {
    return fail();
  }
  if (instructions.length !== 1) return fail();
  const [ix] = instructions;
  const data = ix.data;
  if (ix.programAddressIndex !== 2 || ix.accountIndices?.length !== 2 || ix.accountIndices[0] !== 0 || ix.accountIndices[1] !== 1) return fail();
  if (!data || data.length !== 12 || data[0] !== 2 || data[1] !== 0 || data[2] !== 0 || data[3] !== 0) return fail();
  if (new DataView(data.buffer, data.byteOffset + 4, 8).getBigUint64(0, true) !== lamports) return fail();
}

// The one instruction a withdrawal needs: a plain system transfer, signed by the sender.
export function withdrawInstructions(sender: string, destination: string, lamports: bigint): Instruction[] {
  return [
    getTransferSolInstruction({
      source: createNoopSigner(address(sender)),
      destination: address(destination) as Address,
      amount: lamports,
    }),
  ];
}
