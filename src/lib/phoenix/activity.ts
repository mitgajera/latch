import { getBase58Encoder } from "@solana/kit";

// Phoenix instruction ids are the first 8 bytes of sha256("global:<name>").
export const ACTIVITY_INSTRUCTIONS = {
  register_trader: [75, 243, 224, 167, 1, 5, 51, 32],
  place_market_order: [90, 118, 192, 252, 192, 99, 39, 145],
  sync_native: [155, 219, 36, 36, 239, 128, 21, 65],
  withdraw_native_sol: [201, 104, 187, 105, 80, 204, 84, 138],
  deposit_funds: [202, 39, 52, 211, 53, 20, 250, 88],
  delegate_trader: [3, 164, 192, 106, 119, 91, 122, 224],
} as const satisfies Record<string, readonly number[]>;

type InstructionName = keyof typeof ACTIVITY_INSTRUCTIONS;

export type ActivityKind = "setup" | "latch" | "unlatch" | "returned" | "autopilot-on" | "autopilot-off" | "other";

export interface ActivityEntry {
  signature: string;
  kind: ActivityKind;
  // Seconds since the epoch, or null when the cluster did not record a block time.
  time: number | null;
  // Lamports into the trader account (positive) or back out of it (negative). Network fees are not
  // part of it, since the trader account never pays them.
  lamports: bigint;
  ok: boolean;
  // Signed and paid by another key than the wallet: Latch's automation key acting under delegation.
  byAutopilot: boolean;
}

// The subset of a `getTransaction` reply with `encoding: "json"` that classification needs.
export interface RawInstruction {
  programIdIndex: number;
  accounts: readonly number[];
  data: string; // base58
}

export interface RawTransaction {
  blockTime: bigint | number | null;
  transaction: {
    signatures: readonly string[];
    message: { accountKeys: readonly string[]; instructions: readonly RawInstruction[] };
  };
  meta: {
    err: unknown;
    preBalances: readonly (bigint | number)[];
    postBalances: readonly (bigint | number)[];
    innerInstructions?: readonly { index: number; instructions: readonly RawInstruction[] }[] | null;
    loadedAddresses?: { writable: readonly string[]; readonly: readonly string[] } | null;
  } | null;
}

const SIDE_BID = 0;
const SIDE_ASK = 1;
const IOC_PACKET = 2;
const REDUCE_ONLY = 0x80;

interface MarketOrder {
  side: number;
  reduceOnly: boolean;
}

function instructionName(data: Uint8Array): InstructionName | null {
  if (data.length < 8) return null;
  for (const [name, id] of Object.entries(ACTIVITY_INSTRUCTIONS) as [InstructionName, readonly number[]][]) {
    if (id.every((byte, i) => data[i] === byte)) return name;
  }
  return null;
}

// place_market_order data: id (8), packet kind (1), then the immediate-or-cancel packet: side u8,
// price Option<u64>, base lots u64, quote lots Option<u64>, min base u64, min quote u64, self trade
// u8, match limit Option<u64>, client order id u128, last valid slot Option<u64>, flags u8.
export function decodeMarketOrder(data: Uint8Array): MarketOrder | null {
  if (data.length < 10 || data[8] !== IOC_PACKET) return null;
  let offset = 9;
  const side = data[offset++];
  const option = () => {
    const tag = data[offset++];
    if (tag === 1) offset += 8;
    else if (tag !== 0) offset = Number.NaN;
  };
  option(); // price
  offset += 8; // base lots
  option(); // quote lots
  offset += 8 + 8 + 1; // min base, min quote, self trade
  option(); // match limit
  offset += 16; // client order id
  option(); // last valid slot
  if (!Number.isInteger(offset) || offset >= data.length) return null;
  if (side !== SIDE_BID && side !== SIDE_ASK) return null;
  return { side, reduceOnly: (data[offset] & REDUCE_ONLY) !== 0 };
}

function decodeData(data: string): Uint8Array | null {
  try {
    return new Uint8Array(getBase58Encoder().encode(data));
  } catch {
    return null;
  }
}

function toBigInt(value: bigint | number | undefined): bigint {
  if (value === undefined) return 0n;
  return typeof value === "bigint" ? value : BigInt(value);
}

// delegate_trader accounts: program, two Phoenix accounts, the authority, the trader, then the new
// delegate. Handing the delegation back to the authority itself turns autopilot off.
const DELEGATE_AUTHORITY = 3;
const DELEGATE_NEW = 5;

// Reads a transaction that touched the user's trader account and says, in Latch terms, what it did.
// `authority` is the user's wallet, when known; without it nothing is marked as autopilot.
export function classifyTransaction(
  raw: RawTransaction,
  phoenixProgram: string,
  traderAccount: string,
  authority?: string,
): ActivityEntry {
  const { message } = raw.transaction;
  const keys = [
    ...message.accountKeys,
    ...(raw.meta?.loadedAddresses?.writable ?? []),
    ...(raw.meta?.loadedAddresses?.readonly ?? []),
  ];
  const all = [...message.instructions, ...(raw.meta?.innerInstructions ?? []).flatMap((inner) => inner.instructions)];

  const names = new Set<InstructionName>();
  const orders: MarketOrder[] = [];
  let delegatedTo: "self" | "other" | null = null;
  for (const ix of all) {
    if (keys[ix.programIdIndex] !== phoenixProgram) continue;
    const data = decodeData(ix.data);
    if (!data) continue;
    const name = instructionName(data);
    if (!name) continue;
    names.add(name);
    if (name === "delegate_trader") {
      const owner = keys[ix.accounts[DELEGATE_AUTHORITY]];
      const delegate = keys[ix.accounts[DELEGATE_NEW]];
      if (owner !== undefined && delegate !== undefined) delegatedTo = owner === delegate ? "self" : "other";
    }
    if (name === "place_market_order") {
      const order = decodeMarketOrder(data);
      if (order) orders.push(order);
    }
  }

  const deposits = names.has("sync_native") || names.has("deposit_funds");
  const sells = orders.some((order) => order.side === SIDE_ASK && !order.reduceOnly);
  const buysBack = orders.some((order) => order.side === SIDE_BID && order.reduceOnly);

  let kind: ActivityKind = "other";
  // A sell with no deposit is a latch of SOL already in the account, as autopilot does.
  if (sells) kind = "latch";
  else if (buysBack) kind = "unlatch";
  else if (delegatedTo === "other") kind = "autopilot-on";
  else if (delegatedTo === "self") kind = "autopilot-off";
  else if (names.has("register_trader")) kind = "setup";
  else if (names.has("withdraw_native_sol") && orders.length === 0 && !deposits) kind = "returned";

  const index = keys.indexOf(traderAccount);
  const lamports =
    index < 0 || !raw.meta
      ? 0n
      : toBigInt(raw.meta.postBalances[index]) - toBigInt(raw.meta.preBalances[index]);

  return {
    signature: raw.transaction.signatures[0] ?? "",
    kind,
    time: raw.blockTime === null ? null : Number(raw.blockTime),
    lamports,
    ok: raw.meta !== null && (raw.meta.err === null || raw.meta.err === undefined),
    byAutopilot: authority !== undefined && message.accountKeys[0] !== undefined && message.accountKeys[0] !== authority,
  };
}
