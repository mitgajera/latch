import { describe, expect, it } from "vitest";
import { JupiterUnavailable, assertQuote, fetchJitoYearlyRate, fetchStakeSwap, type JupiterQuote } from "./jupiter";
import { JITOSOL_MINT } from "./pool";
import { WRAPPED_SOL_MINT } from "./swap";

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
    expect(() => assertQuote(quote(), "stake", 100_000_000n)).not.toThrow();
    expect(() => assertQuote(quote({ inputMint: JITOSOL_MINT, outputMint: WRAPPED_SOL_MINT }), "unstake", 100_000_000n)).not.toThrow();
  });

  it("refuses another pair, amount, mode, a platform fee or no amount out", () => {
    expect(() => assertQuote(quote(), "unstake", 100_000_000n)).toThrow(/pair/);
    expect(() => assertQuote(quote({ outputMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" }), "stake", 100_000_000n)).toThrow(/pair/);
    expect(() => assertQuote(quote(), "stake", 100_000_001n)).toThrow(/amount/);
    expect(() => assertQuote(quote({ swapMode: "ExactOut" }), "stake", 100_000_000n)).toThrow(/amount/);
    expect(() => assertQuote(quote({ platformFee: { amount: "1", feeBps: 10 } }), "stake", 100_000_000n)).toThrow(/fee/);
    expect(() => assertQuote(quote({ outAmount: "" }), "stake", 100_000_000n)).toThrow(/amount out/);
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
    const result = await fetchStakeSwap("stake", "User111", 100_000_000n, 50n, fetcher, "https://jup.test");
    const asked = new URL(calls[0].url);
    expect(asked.origin + asked.pathname).toBe("https://jup.test/quote");
    expect(Object.fromEntries(asked.searchParams)).toMatchObject({
      inputMint: WRAPPED_SOL_MINT,
      outputMint: JITOSOL_MINT,
      amount: "100000000",
      slippageBps: "50",
      swapMode: "ExactIn",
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
    await expect(fetchStakeSwap("stake", "User111", 100_000_000n, 50n, fetcher)).rejects.toThrow(/amount/);
    expect(asked).toBe(1);
  });

  it("reports Jupiter being down or refusing as unavailable", async () => {
    const down = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    await expect(fetchStakeSwap("stake", "User111", 1n, 50n, down)).rejects.toBeInstanceOf(JupiterUnavailable);
    const refusing = (async () => new Response("{}", { status: 429 })) as unknown as typeof fetch;
    await expect(fetchStakeSwap("stake", "User111", 1n, 50n, refusing)).rejects.toBeInstanceOf(JupiterUnavailable);
  });
});

describe("fetchJitoYearlyRate", () => {
  const answer = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

  it("reads the latest yearly rate", async () => {
    await expect(fetchJitoYearlyRate(answer({ apy: [{ data: 0.047 }, { data: 0.0488 }] }))).resolves.toBe(0.0488);
  });

  it("gives null for anything missing, odd or failed", async () => {
    await expect(fetchJitoYearlyRate(answer({}))).resolves.toBeNull();
    await expect(fetchJitoYearlyRate(answer({ apy: [{ data: 3 }] }))).resolves.toBeNull();
    await expect(fetchJitoYearlyRate(answer({ apy: [{ data: -0.01 }] }))).resolves.toBeNull();
    await expect(fetchJitoYearlyRate(answer({}, 500))).resolves.toBeNull();
  });
});
