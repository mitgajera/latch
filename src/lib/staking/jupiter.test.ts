import { describe, expect, it } from "vitest";
import { JupiterUnavailable, assertQuote, fetchStakeSwap, fetchYearlyRate, type JupiterQuote } from "./jupiter";
import { stakeToken } from "./tokens";
import { WRAPPED_SOL_MINT } from "./swap";

const JITOSOL_MINT = stakeToken("jitosol").mint;
const MSOL_MINT = stakeToken("msol").mint;

const quote = (over: Partial<JupiterQuote> = {}): JupiterQuote => ({
  inputMint: WRAPPED_SOL_MINT,
  outputMint: JITOSOL_MINT,
  inAmount: "100000000",
  outAmount: "76145073",
  otherAmountThreshold: "75764348",
  swapMode: "ExactIn",
  slippageBps: 50,
  platformFee: null,
  ...over,
});

describe("assertQuote", () => {
  it("accepts the pair, amount and mode asked for", () => {
    expect(() => assertQuote(quote(), "stake", JITOSOL_MINT, 100_000_000n)).not.toThrow();
    expect(() => assertQuote(quote({ inputMint: JITOSOL_MINT, outputMint: WRAPPED_SOL_MINT }), "unstake", JITOSOL_MINT, 100_000_000n)).not.toThrow();
  });

  it("refuses another pair, amount, mode, a platform fee or no amount out", () => {
    expect(() => assertQuote(quote(), "unstake", JITOSOL_MINT, 100_000_000n)).toThrow(/pair/);
    expect(() => assertQuote(quote({ outputMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" }), "stake", JITOSOL_MINT, 100_000_000n)).toThrow(/pair/);
    expect(() => assertQuote(quote(), "stake", JITOSOL_MINT, 100_000_001n)).toThrow(/amount/);
    expect(() => assertQuote(quote({ swapMode: "ExactOut" }), "stake", JITOSOL_MINT, 100_000_000n)).toThrow(/amount/);
    expect(() => assertQuote(quote({ platformFee: { amount: "1", feeBps: 10 } }), "stake", JITOSOL_MINT, 100_000_000n)).toThrow(/fee/);
    expect(() => assertQuote(quote({ outAmount: "" }), "stake", JITOSOL_MINT, 100_000_000n)).toThrow(/amount out/);
  });
});

describe("fetchStakeSwap", () => {
  it("asks for an exact-in quote, then the instructions for that quote with SOL wrapped for the user", async () => {
    const calls: { url: string; init?: RequestInit }[] = [];
    const fetcher = (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      const body = url.includes("/quote?") ? quote() : { swapInstruction: { programId: "x", accounts: [], data: "" } };
      return new Response(JSON.stringify(body), { status: 200 });
    }) as typeof fetch;
    const result = await fetchStakeSwap("stake", JITOSOL_MINT, "User111", 100_000_000n, 50n, fetcher, "https://jup.test");
    const asked = new URL(calls[0].url);
    expect(asked.origin + asked.pathname).toBe("https://jup.test/quote");
    expect(Object.fromEntries(asked.searchParams)).toMatchObject({
      inputMint: WRAPPED_SOL_MINT,
      outputMint: JITOSOL_MINT,
      amount: "100000000",
      slippageBps: "50",
      swapMode: "ExactIn",
      onlyDirectRoutes: "true",
    });
    expect(calls[1].url).toBe("https://jup.test/swap-instructions");
    const body = JSON.parse(String(calls[1].init?.body));
    expect(body).toMatchObject({ userPublicKey: "User111", wrapAndUnwrapSol: true, quoteResponse: quote() });
    expect(result.quote.outAmount).toBe("76145073");
  });

  it("stops before asking for instructions when the quote is for something else", async () => {
    let asked = 0;
    const fetcher = (async () => {
      asked += 1;
      return new Response(JSON.stringify(quote({ inAmount: "1" })));
    }) as unknown as typeof fetch;
    await expect(fetchStakeSwap("stake", JITOSOL_MINT, "User111", 100_000_000n, 50n, fetcher)).rejects.toThrow(/amount/);
    expect(asked).toBe(1);
  });

  it("reports Jupiter being down or refusing as unavailable", async () => {
    const down = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    await expect(fetchStakeSwap("stake", JITOSOL_MINT, "User111", 1n, 50n, down)).rejects.toBeInstanceOf(JupiterUnavailable);
    const refusing = (async () => new Response("{}", { status: 429 })) as unknown as typeof fetch;
    await expect(fetchStakeSwap("stake", JITOSOL_MINT, "User111", 1n, 50n, refusing)).rejects.toBeInstanceOf(JupiterUnavailable);
  });
});

describe("assertQuote for another token", () => {
  it("holds the quote to the token asked for", () => {
    expect(() => assertQuote(quote({ outputMint: MSOL_MINT }), "stake", MSOL_MINT, 100_000_000n)).not.toThrow();
    expect(() => assertQuote(quote(), "stake", MSOL_MINT, 100_000_000n)).toThrow(/pair/);
  });
});

describe("fetchYearlyRate", () => {
  const NOW = Date.parse("2026-12-07T12:00:00Z");
  const token = stakeToken("msol");
  const answer = (body: unknown, status = 200) => {
    const asked: string[] = [];
    const fetcher = (async (url: string) => {
      asked.push(url);
      return new Response(JSON.stringify(body), { status });
    }) as unknown as typeof fetch;
    return { fetcher, asked };
  };
  const point = (apyBase: number | null, timestamp = "2026-12-07T09:01:08.098Z", apy: number | null = apyBase) => ({ timestamp, apyBase, apy });

  it("reads the latest point of the token's own yield pool, as a fraction", async () => {
    const { fetcher, asked } = answer({ status: "success", data: [point(4.5, "2026-12-06T09:00:00Z"), point(4.76781)] });
    await expect(fetchYearlyRate(token, fetcher, NOW)).resolves.toBeCloseTo(0.0476781, 9);
    expect(asked).toEqual([`https://yields.llama.fi/chart/${token.yieldPool}`]);
  });

  it("falls back to the total yield when the base yield is missing", async () => {
    const { fetcher } = answer({ data: [point(null, undefined, 5.1)] });
    await expect(fetchYearlyRate(token, fetcher, NOW)).resolves.toBeCloseTo(0.051, 9);
  });

  it("gives null for anything missing, stale, odd or failed", async () => {
    for (const body of [{}, { data: [] }, { data: [point(60)] }, { data: [point(0)] }, { data: [point(-1)] }, { data: [point(5, "2026-12-01T00:00:00Z")] }, { data: [point(5, "nope")] }]) {
      await expect(fetchYearlyRate(token, answer(body).fetcher, NOW)).resolves.toBeNull();
    }
    await expect(fetchYearlyRate(token, answer({ data: [point(5)] }, 500).fetcher, NOW)).resolves.toBeNull();
    const down = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    await expect(fetchYearlyRate(token, down, NOW)).resolves.toBeNull();
  });
});
