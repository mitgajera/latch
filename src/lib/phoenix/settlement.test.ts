import {
  PhoenixHttpError,
  SwapDirection,
  buildSwapNativeIx,
  encodeSwapNative,
  getPhoenixGlobalVaultAddress,
  getPhoenixTraderSubaccountAddress,
  packVenueInstructions,
  resolvePhoenixBuilderAddresses,
  type ActiveTraderBufferAddressArray,
  type Authority,
  type GlobalTraderIndexAddressArray,
  type MintAddress,
  type PerpAssetMapAddress,
  type TokenAccountAddress,
  type TraderAddress,
  type WithdrawQueueAddress,
} from "@ellipsis-labs/rise";
import {
  AccountRole,
  address,
  generateKeyPairSigner,
  getBase64Encoder,
  getCompiledTransactionMessageDecoder,
  getTransactionDecoder,
  type Address,
  type Instruction,
} from "@solana/kit";
import { beforeAll, describe, expect, it } from "vitest";
import type { LatchPhoenixContext } from "./client";
import type { ApiInstruction } from "./onboarding";
import {
  MAX_COMPUTE_UNITS,
  MAX_MICRO_LAMPORTS_PER_UNIT,
  MAX_WALLET_COST_LAMPORTS,
  SETTLE_BUFFER_BPS,
  SettlementLoginRequired,
  SettlementRejected,
  SettlementTooLarge,
  WITHDRAW_COMPUTE_UNITS,
  assertSettlementSimulation,
  assertSettlementSwap,
  compileSettlement,
  computeBudgetInstructions,
  decodeSwapNative,
  planSettlement,
  settlementLamports,
  type RpcClient,
  type SettlementExpectation,
  type SettlementPlan,
} from "./settlement";
import type { LiveAccount } from "./unlatch";

const COMPUTE_BUDGET = "ComputeBudget111111111111111111111111111111";
const ATA_PROGRAM = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";
const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGQPVA5DmrudmhSRAwKG4pM";
const SYSTEM = "11111111111111111111111111111111";

const DEBT = 400_000n; // $0.40 of fees left after the unlatch
const PRICE = 200_000_000n; // $200 a SOL
const SLIPPAGE = 50n;
const NATIVE_SOL = 30_000_000n; // 0.03 SOL held back as the reserve

const fresh = async () => (await generateKeyPairSigner()).address;

interface World {
  wallet: Authority;
  stranger: Address;
  trader: TraderAddress;
  mint: MintAddress;
  perpAssetMap: string;
  withdrawQueue: string;
  globalVault: string;
  globalTraderIndex: string[];
  activeTraderBuffer: string[];
  quoteAccount: Address;
  venueProgram: Address;
  pool: Address;
  program: Address;
  globalConfig: Address;
}

let w: World;

beforeAll(async () => {
  const addresses = resolvePhoenixBuilderAddresses();
  const wallet = (await fresh()) as Authority;
  const mint = (await fresh()) as MintAddress;
  w = {
    wallet,
    stranger: await fresh(),
    trader: await getPhoenixTraderSubaccountAddress({
      authority: wallet,
      traderPdaIndex: 0,
      subaccountIndex: 0,
      phoenixProgramAddress: addresses.phoenixProgramAddress,
    }),
    mint,
    perpAssetMap: await fresh(),
    withdrawQueue: await fresh(),
    globalVault: await getPhoenixGlobalVaultAddress(mint, addresses.phoenixProgramAddress),
    globalTraderIndex: [await fresh()],
    activeTraderBuffer: [await fresh(), await fresh()],
    quoteAccount: await fresh(),
    venueProgram: await fresh(),
    pool: await fresh(),
    program: addresses.phoenixProgramAddress,
    globalConfig: addresses.globalConfigurationAddress,
  };
});

function toApi(ix: Instruction): ApiInstruction {
  return {
    programId: ix.programAddress,
    data: Array.from(ix.data ?? []),
    keys: (ix.accounts ?? []).map((meta) => ({
      pubkey: meta.address,
      isSigner: meta.role === AccountRole.WRITABLE_SIGNER || meta.role === AccountRole.READONLY_SIGNER,
      isWritable: meta.role === AccountRole.WRITABLE_SIGNER || meta.role === AccountRole.WRITABLE,
    })),
  };
}

// A venue that takes the SOL Phoenix hands the wallet and pays USDC into the wallet's token account.
function venueInstructions(extra: Instruction[] = []): Instruction[] {
  return [
    {
      programAddress: w.venueProgram,
      accounts: [
        { address: w.wallet, role: AccountRole.WRITABLE_SIGNER },
        { address: w.pool, role: AccountRole.WRITABLE },
        { address: w.quoteAccount, role: AccountRole.WRITABLE },
        { address: address(TOKEN_PROGRAM), role: AccountRole.READONLY },
      ],
      data: Uint8Array.from([9, 9, 9]),
    },
    ...extra,
  ];
}

interface SwapOptions {
  direction?: SwapDirection;
  amountIn?: bigint;
  minAmountOut?: bigint;
  venue?: Instruction[];
  signer?: string;
  trader?: TraderAddress;
}

async function swapIx(options: SwapOptions = {}): Promise<ApiInstruction> {
  const signer = (options.signer ?? w.wallet) as Authority;
  const ix = await buildSwapNativeIx({
    signer,
    traderAccount: options.trader ?? w.trader,
    mint: w.mint,
    perpAssetMap: w.perpAssetMap as PerpAssetMapAddress,
    signerQuoteTokenAccount: w.quoteAccount as TokenAccountAddress,
    withdrawQueue: w.withdrawQueue as WithdrawQueueAddress,
    globalTraderIndex: w.globalTraderIndex as GlobalTraderIndexAddressArray,
    activeTraderBuffer: w.activeTraderBuffer as ActiveTraderBufferAddressArray,
    direction: options.direction ?? SwapDirection.Sell,
    amountIn: options.amountIn ?? 2_000_000n,
    minAmountOut: options.minAmountOut ?? 401_000n,
    venue: packVenueInstructions(signer, options.venue ?? venueInstructions()),
  });
  return toApi(ix as Instruction);
}

function ataCreate(owner: string = w.wallet): ApiInstruction {
  return {
    programId: ATA_PROGRAM,
    data: [1],
    keys: [
      { pubkey: w.wallet, isSigner: true, isWritable: true },
      { pubkey: w.quoteAccount, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: false, isWritable: false },
      { pubkey: w.mint, isSigner: false, isWritable: false },
      { pubkey: SYSTEM, isSigner: false, isWritable: false },
      { pubkey: TOKEN_PROGRAM, isSigner: false, isWritable: false },
    ],
  };
}

const budget = (data: number[]): ApiInstruction => ({ programId: COMPUTE_BUDGET, data, keys: [] });
const limitIx = (units: number) => budget([2, units & 0xff, (units >> 8) & 0xff, (units >> 16) & 0xff, units >>> 24]);
const priceIx = (price: number) => budget([3, price & 0xff, (price >> 8) & 0xff, (price >> 16) & 0xff, 0, 0, 0, 0, 0]);

function expectation(overrides: Partial<SettlementExpectation> = {}): SettlementExpectation {
  return {
    authority: w.wallet,
    phoenixProgram: w.program,
    traderAccount: w.trader,
    globalConfig: w.globalConfig,
    perpAssetMap: w.perpAssetMap,
    globalVault: w.globalVault,
    withdrawQueue: w.withdrawQueue,
    arenas: [...w.globalTraderIndex, ...w.activeTraderBuffer],
    maxLamportsIn: 2_000_000n,
    debtMicroUsd: DEBT,
    ...overrides,
  };
}

describe("settlementLamports", () => {
  it("sells enough SOL at the worst accepted price to cover the debt plus the buffer", () => {
    const lamports = settlementLamports(DEBT, PRICE, SLIPPAGE);
    // $0.40 * 1.005 at $199 a SOL is 0.00202010... SOL, rounded up.
    expect(lamports).toBe(2_020_101n);
    const worst = (PRICE * (10_000n - SLIPPAGE)) / 10_000n;
    expect((lamports * worst) / 1_000_000_000n).toBeGreaterThanOrEqual((DEBT * (10_000n + SETTLE_BUFFER_BPS)) / 10_000n);
  });

  it("refuses no debt, a zero price or slippage that wipes out the price", () => {
    expect(() => settlementLamports(0n, PRICE, SLIPPAGE)).toThrow(/no debt/);
    expect(() => settlementLamports(DEBT, 0n, SLIPPAGE)).toThrow(/price/);
    expect(() => settlementLamports(DEBT, PRICE, 10_000n)).toThrow(/slippage/);
  });
});

describe("decodeSwapNative", () => {
  it("reads back what the Rise SDK encodes", () => {
    const venue = packVenueInstructions(w.wallet, venueInstructions());
    const data = encodeSwapNative(SwapDirection.Sell, 123n, 456n, venue.instructions);
    const decoded = decodeSwapNative(data);
    expect(decoded).toMatchObject({ direction: SwapDirection.Sell, amountIn: 123n, minAmountOut: 456n });
    expect(decoded.venue).toHaveLength(1);
    expect(decoded.venue[0].accounts[0]).toEqual({ index: 1, isSigner: true, isWritable: true });
    expect(Array.from(decoded.venue[0].data)).toEqual([9, 9, 9]);
  });

  it("refuses truncated data, trailing bytes and other instructions", () => {
    const data = Array.from(encodeSwapNative(SwapDirection.Sell, 1n, 1n, []));
    expect(() => decodeSwapNative(data.slice(0, -1))).toThrow(/truncated/);
    expect(() => decodeSwapNative([...data, 0])).toThrow(/trailing/);
    expect(() => decodeSwapNative([0, ...data.slice(1)])).toThrow(/not a swap/);
  });
});

describe("assertSettlementSwap", () => {
  it("accepts compute budget, the user's token account and one swap, keeping only the last two", async () => {
    const result = assertSettlementSwap([limitIx(300_000), priceIx(5_000), ataCreate(), await swapIx()], expectation());
    expect(result.instructions).toHaveLength(2);
    expect(result.instructions[0].programAddress).toBe(ATA_PROGRAM);
    expect(result).toMatchObject({ amountIn: 2_000_000n, minQuoteOut: 401_000n, computeUnitLimit: 300_000, microLamportsPerUnit: 5_000n });
  });

  it("rejects any other program, such as a System transfer to someone else", async () => {
    const transfer: ApiInstruction = {
      programId: SYSTEM,
      data: [2, 0, 0, 0, 0, 202, 154, 59, 0, 0, 0, 0],
      keys: [
        { pubkey: w.wallet, isSigner: true, isWritable: true },
        { pubkey: w.stranger, isSigner: false, isWritable: true },
      ],
    };
    expect(() => assertSettlementSwap([transfer], expectation())).toThrow(/unexpected program/);
    expect(() => assertSettlementSwap([budget([4, 0, 0, 0, 0])], expectation())).toThrow(/compute budget/);
  });

  it("rejects a signer other than the user, anywhere", async () => {
    const swap = await swapIx();
    swap.keys.push({ pubkey: w.stranger, isSigner: true, isWritable: false });
    expect(() => assertSettlementSwap([swap], expectation())).toThrow(/unexpected signer/);
  });

  it("rejects a swap for another trader account or signed by someone else", async () => {
    const other = await swapIx({ trader: (await fresh()) as TraderAddress });
    expect(() => assertSettlementSwap([other], expectation())).toThrow(/trader account/);
    const theirs = await swapIx({ signer: w.stranger, venue: [] });
    expect(() => assertSettlementSwap([theirs], expectation())).toThrow(/unexpected signer/);
  });

  it("rejects a swap that sells more SOL than asked for, buys instead, or does not clear the debt", async () => {
    const tooMuch = await swapIx({ amountIn: 2_000_001n });
    const buy = await swapIx({ direction: SwapDirection.Buy });
    const short = await swapIx({ minAmountOut: DEBT - 1n });
    expect(() => assertSettlementSwap([tooMuch], expectation())).toThrow(/more SOL/);
    expect(() => assertSettlementSwap([buy], expectation())).toThrow(/does not sell/);
    expect(() => assertSettlementSwap([short], expectation())).toThrow(/not clear the debt/);
  });

  it("rejects a venue instruction that needs anyone but the user to sign", async () => {
    const swap = await swapIx();
    const data = decodeSwapNative(swap.data);
    const venueStart = 12 + 3;
    // Flip the signer bit on the pool account (packed index 2) inside the instruction bytes.
    const metaOffset = swap.data.length - data.venue[0].accounts.length + 1;
    swap.data[metaOffset] |= 0b10;
    expect(swap.keys[venueStart + 2].pubkey).toBe(w.pool);
    expect(() => assertSettlementSwap([swap], expectation())).toThrow(/unexpected signer/);
  });

  it("rejects a venue that calls back into Phoenix", async () => {
    const reentry: Instruction = { programAddress: w.program, accounts: [], data: Uint8Array.from([1]) };
    const swap = await swapIx({ venue: venueInstructions([reentry]) });
    expect(() => assertSettlementSwap([swap], expectation())).toThrow(/back into Phoenix/);
  });

  it("rejects two swaps, no swap, or a token account for someone else", async () => {
    const swap = await swapIx();
    expect(() => assertSettlementSwap([swap, swap], expectation())).toThrow(/more than one swap/);
    expect(() => assertSettlementSwap([ataCreate()], expectation())).toThrow(/no swap/);
    expect(() => assertSettlementSwap([ataCreate(w.stranger), swap], expectation())).toThrow(/not the user's/);
  });

  it("rejects a swap against other exchange accounts", async () => {
    const swap = await swapIx();
    expect(() => assertSettlementSwap([swap], expectation({ withdrawQueue: w.stranger }))).toThrow(/withdraw queue/);
    expect(() => assertSettlementSwap([swap], expectation({ arenas: [w.stranger] }))).toThrow(/trader index/);
  });
});

describe("computeBudgetInstructions", () => {
  it("adds room for the withdraw and caps the limit and price", () => {
    const [limit, price] = computeBudgetInstructions(200_000, 5n);
    expect(new DataView(limit.data!.buffer).getUint32(1, true)).toBe(200_000 + WITHDRAW_COMPUTE_UNITS);
    expect(new DataView(price.data!.buffer).getBigUint64(1, true)).toBe(5n);
    const [maxLimit, maxPrice] = computeBudgetInstructions(MAX_COMPUTE_UNITS, MAX_MICRO_LAMPORTS_PER_UNIT * 10n);
    expect(new DataView(maxLimit.data!.buffer).getUint32(1, true)).toBe(MAX_COMPUTE_UNITS);
    expect(new DataView(maxPrice.data!.buffer).getBigUint64(1, true)).toBe(MAX_MICRO_LAMPORTS_PER_UNIT);
    expect(computeBudgetInstructions(null, null)).toEqual([]);
  });
});

describe("planSettlement", () => {
  const live = (): LiveAccount => ({
    traderAccount: w.trader,
    nativeSolLamports: NATIVE_SOL,
    quoteBalanceMicroUsd: -DEBT,
    debtMicroUsd: DEBT,
    position: { baseLots: 0n, entryPriceQuoteLotsPerBaseLot: 0n, unsettledFundingMicroUsd: 0n },
  });

  function fakeContext(answer: (request: { amountAtoms?: number }) => Promise<unknown>) {
    const requests: Record<string, unknown>[] = [];
    const ctx = {
      instructions: { addresses: resolvePhoenixBuilderAddresses() },
      phoenix: {
        exchange: {
          ready: async () => ({
            exchange: {
              perpAssetMap: w.perpAssetMap,
              globalVault: w.globalVault,
              withdrawQueue: w.withdrawQueue,
              globalTraderIndex: w.globalTraderIndex,
              activeTraderBuffer: w.activeTraderBuffer,
            },
          }),
        },
        api: {
          collateral: () => ({
            buildSwapTransaction: async (request: Record<string, unknown>) => {
              requests.push(request);
              return answer(request);
            },
          }),
        },
      },
    } as unknown as LatchPhoenixContext;
    return { ctx, requests };
  }

  const response = async (request: { amountAtoms?: number }) => ({
    transaction: "AA==",
    transactionVersion: 0,
    instructions: [limitIx(250_000), ataCreate(), await swapIx({ amountIn: BigInt(request.amountAtoms!) })],
    addressLookupTableAddresses: [w.pool],
    venue: "test",
    amountInAtoms: request.amountAtoms,
    swapNativeAmountInAtoms: request.amountAtoms,
    expectedAmountOutAtoms: 403_000,
    minAmountOutAtoms: 401_000,
    priceImpactBps: 3,
    contextSlot: 1,
    computeUnitLimit: 250_000,
    blockhash: SYSTEM,
    lastValidBlockHeight: 1,
  });

  it("asks for an exact-in SOL sale sized from the debt, paid by the user, and withdraws the rest", async () => {
    const { ctx, requests } = fakeContext(response);
    const plan = await planSettlement(ctx, w.wallet, live(), PRICE, SLIPPAGE);
    const lamports = settlementLamports(DEBT, PRICE, SLIPPAGE);
    expect(requests).toEqual([
      {
        authority: w.wallet,
        assetIn: "sol",
        assetOut: "quote",
        amountAtoms: Number(lamports),
        slippageBps: Number(SLIPPAGE),
        traderSubaccountIndex: 0,
        feePayer: w.wallet,
        transactionVersion: 0,
      },
    ]);
    expect(plan.lamportsIn).toBe(lamports);
    expect(plan.withdrawLamports).toBe(NATIVE_SOL - lamports);
    expect(plan.lookupTables).toEqual([w.pool]);
    // Compute limit, compute price is absent, token account, swap, then the withdraw.
    expect(plan.instructions.map((ix) => ix.programAddress)).toEqual([COMPUTE_BUDGET, ATA_PROGRAM, w.program, w.program]);
    expect(new DataView(plan.instructions[0].data!.buffer).getUint32(1, true)).toBe(250_000 + WITHDRAW_COMPUTE_UNITS);
    const withdraw = plan.instructions[3];
    expect(withdraw.accounts?.[3].address).toBe(w.wallet);
    expect(new DataView(withdraw.data!.buffer, withdraw.data!.byteOffset).getBigUint64(9, true)).toBe(NATIVE_SOL - lamports);
  });

  it("reports a login requirement when Phoenix answers 401 or 403", async () => {
    for (const status of [401, 403]) {
      const { ctx } = fakeContext(async () => {
        throw new PhoenixHttpError(status, `HTTP ${status}`);
      });
      await expect(planSettlement(ctx, w.wallet, live(), PRICE, SLIPPAGE)).rejects.toBeInstanceOf(SettlementLoginRequired);
    }
  });

  it("passes other Phoenix failures through unchanged", async () => {
    const { ctx } = fakeContext(async () => {
      throw new PhoenixHttpError(500, "HTTP 500");
    });
    await expect(planSettlement(ctx, w.wallet, live(), PRICE, SLIPPAGE)).rejects.toBeInstanceOf(PhoenixHttpError);
  });

  it("refuses without asking Phoenix when the SOL left cannot cover the debt", async () => {
    const { ctx, requests } = fakeContext(response);
    await expect(planSettlement(ctx, w.wallet, { ...live(), nativeSolLamports: 1_000n }, PRICE, SLIPPAGE)).rejects.toThrow(
      RangeError,
    );
    expect(requests).toEqual([]);
  });

  it("refuses a swap Phoenix sized larger than asked", async () => {
    const { ctx } = fakeContext(async (request) => ({
      ...(await response(request)),
      instructions: [await swapIx({ amountIn: BigInt(request.amountAtoms!) + 1n })],
    }));
    await expect(planSettlement(ctx, w.wallet, live(), PRICE, SLIPPAGE)).rejects.toThrow(/more SOL/);
  });
});

describe("compileSettlement", () => {
  const BLOCKHASH = "EkSnNWid2cvwEVnVx9aBqawnmiCNiDgp3gUdkDPTKN1N";

  function fakeRpc(tables: Record<string, string[]> = {}) {
    return {
      getLatestBlockhash: () => ({ send: async () => ({ value: { blockhash: BLOCKHASH, lastValidBlockHeight: 99n } }) }),
      getMultipleAccounts: (addresses: string[]) => ({
        send: async () => ({
          context: { slot: 1n },
          value: addresses.map((table) => ({
            data: {
              parsed: {
                info: {
                  addresses: tables[table],
                  authority: w.wallet,
                  deactivationSlot: "18446744073709551615",
                  lastExtendedSlot: "1",
                  lastExtendedSlotStartIndex: 0,
                },
                type: "lookupTable",
              },
              program: "address-lookup-table",
              space: 56n + 32n * BigInt(tables[table].length),
            },
            executable: false,
            lamports: 1_000_000n,
            owner: "AddressLookupTab1e1111111111111111111111111",
            space: 56n + 32n * BigInt(tables[table].length),
          })),
        }),
      }),
    } as unknown as RpcClient;
  }

  async function bigPlan(accounts: number, lookupTables: Address[] = []): Promise<{ plan: SettlementPlan; keys: Address[] }> {
    const keys = await Promise.all(Array.from({ length: accounts }, fresh));
    const ix: Instruction = {
      programAddress: w.program,
      accounts: [{ address: w.wallet, role: AccountRole.WRITABLE_SIGNER }, ...keys.map((key) => ({ address: key, role: AccountRole.WRITABLE }))],
      data: new Uint8Array(40),
    };
    return { plan: { instructions: [ix], lookupTables, lamportsIn: 1n, minQuoteOut: 1n, withdrawLamports: 1n }, keys };
  }

  it("compiles a small settlement for the user's wallet as fee payer", async () => {
    const { plan } = await bigPlan(3);
    const built = await compileSettlement(fakeRpc(), w.wallet, plan);
    expect(built.lastValidBlockHeight).toBe(99n);
    const tx = getTransactionDecoder().decode(getBase64Encoder().encode(built.transaction));
    const message = getCompiledTransactionMessageDecoder().decode(tx.messageBytes);
    expect(message.staticAccounts[0]).toBe(w.wallet);
  });

  it("refuses a settlement too large for one transaction", async () => {
    const { plan } = await bigPlan(40);
    await expect(compileSettlement(fakeRpc(), w.wallet, plan)).rejects.toBeInstanceOf(SettlementTooLarge);
  });

  it("fits the same settlement once Phoenix's lookup table holds its accounts", async () => {
    const table = await fresh();
    const { plan, keys } = await bigPlan(40, [table]);
    const built = await compileSettlement(fakeRpc({ [table]: keys }), w.wallet, plan);
    const tx = getTransactionDecoder().decode(getBase64Encoder().encode(built.transaction));
    const message = getCompiledTransactionMessageDecoder().decode(tx.messageBytes);
    expect("addressTableLookups" in message && message.addressTableLookups?.[0]?.lookupTableAddress).toBe(table);
    expect(tx.messageBytes.length).toBeLessThan(1232);
  });
});

describe("assertSettlementSimulation", () => {
  const BEFORE = 5_000_000n;

  function fakeRpc(result: { err?: unknown; lamports?: bigint }) {
    const calls: unknown[] = [];
    const rpc = {
      getBalance: () => ({ send: async () => ({ value: BEFORE }) }),
      simulateTransaction: (tx: string, config: unknown) => {
        calls.push(config);
        return {
          send: async () => ({
            value: {
              err: result.err ?? null,
              logs: [],
              accounts: result.lamports === undefined ? [null] : [{ lamports: result.lamports }],
            },
          }),
        };
      },
    } as unknown as RpcClient;
    return { rpc, calls };
  }

  it("passes when the wallet ends up with its SOL back, less fees", async () => {
    const { rpc, calls } = fakeRpc({ lamports: BEFORE + 20_000_000n - 2_500_000n });
    await expect(assertSettlementSimulation(rpc, w.wallet, "AA==", 20_000_000n)).resolves.toBeUndefined();
    expect(calls[0]).toMatchObject({ sigVerify: false, replaceRecentBlockhash: true, accounts: { addresses: [w.wallet] } });
  });

  it("rejects a transaction that fails in simulation", async () => {
    const { rpc } = fakeRpc({ err: { InstructionError: [1, { Custom: 0x2002 }] }, lamports: BEFORE });
    await expect(assertSettlementSimulation(rpc, w.wallet, "AA==", 1n)).rejects.toBeInstanceOf(SettlementRejected);
  });

  it("rejects a transaction that would take more of the wallet's SOL than fees", async () => {
    const lamports = BEFORE + 20_000_000n - MAX_WALLET_COST_LAMPORTS - 1n;
    const { rpc } = fakeRpc({ lamports });
    await expect(assertSettlementSimulation(rpc, w.wallet, "AA==", 20_000_000n)).rejects.toThrow(/more SOL/);
    const { rpc: silent } = fakeRpc({});
    await expect(assertSettlementSimulation(silent, w.wallet, "AA==", 1n)).rejects.toThrow(/did not report/);
  });
});
