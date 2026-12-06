import { describe, expect, it } from "vitest";
import { address } from "@solana/kit";
import type { Authority } from "@ellipsis-labs/rise";
import { autopilotActive, buildAutopilotRevoke, buildAutopilotSetup, type Delegation } from "./delegation";
import type { LatchPhoenixContext } from "./client";

const OWNER = "3WzsSyZ4YaxbbYAZY4serBpuUSjoMp4Hi49cjd5TS3wo";
const KEEPER = "Cj4mEn4gTLNdDELCEVZQNE8V9bCovkMZPn99YMjvzcAu";
const TRADER = address("914u5MUEYaDr3bVE7HnhcG5nRZL2G5bS2169oSyP4kbb");
const ctx = {} as LatchPhoenixContext;

const delegation = (over: Partial<Delegation> = {}): Delegation => ({
  traderAccount: TRADER,
  positionAuthority: OWNER,
  swapDisabled: true,
  nativeSolLamports: 100_000_000n,
  ...over,
});

const signers = (ix: { accounts?: readonly { address: string; role: number }[] }) =>
  (ix.accounts ?? []).filter((a) => a.role === 2 || a.role === 3).map((a) => String(a.address));

describe("autopilotActive", () => {
  it("is on only when the keeper trades the account and delegate swaps are off", () => {
    expect(autopilotActive(delegation({ positionAuthority: KEEPER }), KEEPER)).toBe(true);
    expect(autopilotActive(delegation({ positionAuthority: KEEPER, swapDisabled: false }), KEEPER)).toBe(false);
    expect(autopilotActive(delegation(), KEEPER)).toBe(false);
    expect(autopilotActive(null, KEEPER)).toBe(false);
  });
});

describe("buildAutopilotSetup", () => {
  it("switches delegate swaps off before appointing the keeper, signed by the owner only", async () => {
    const ixs = await buildAutopilotSetup(ctx, OWNER as Authority, address(KEEPER), 0n, delegation({ swapDisabled: false }));
    expect(ixs).toHaveLength(2);
    // UpdateTraderPreferenceBits with set:false sets the "disable delegate swaps" bit.
    const prefsData = Array.from(ixs[0].data ?? []);
    // The last toggle: target 1 (delegate swaps), set false.
    expect(prefsData.slice(-2)).toEqual([1, 0]);
    for (const ix of ixs) expect(signers(ix as never)).toEqual([OWNER]);
    // The keeper is named in the delegation but never signs.
    expect((ixs[1].accounts ?? []).some((a) => String(a.address) === KEEPER)).toBe(true);
  });
  it("leaves out steps already in place", async () => {
    expect(await buildAutopilotSetup(ctx, OWNER as Authority, address(KEEPER), 0n, delegation({ positionAuthority: KEEPER }))).toEqual([]);
    const onlyDelegate = await buildAutopilotSetup(ctx, OWNER as Authority, address(KEEPER), 0n, delegation());
    expect(onlyDelegate).toHaveLength(1);
  });
});

describe("buildAutopilotRevoke", () => {
  it("hands the position authority back to the owner, signed by the owner", () => {
    const [ix] = buildAutopilotRevoke(OWNER as Authority, TRADER);
    expect(signers(ix as never)).toEqual([OWNER]);
    expect((ix.accounts ?? []).filter((a) => String(a.address) === OWNER).length).toBeGreaterThanOrEqual(2);
  });
});
