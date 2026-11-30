import { getPhoenixTraderSubaccountAddress, resolvePhoenixBuilderAddresses, type Authority } from "@ellipsis-labs/rise";
import { address } from "@solana/kit";
import { describe, expect, it } from "vitest";
import { phoenixAccountAddress } from "./phoenix-address";

const WALLET = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";

describe("phoenixAccountAddress", () => {
  it("matches the trader account the server reads", async () => {
    const expected = await getPhoenixTraderSubaccountAddress({
      authority: address(WALLET) as Authority,
      traderPdaIndex: 0,
      subaccountIndex: 0,
      phoenixProgramAddress: resolvePhoenixBuilderAddresses().phoenixProgramAddress,
    });
    await expect(phoenixAccountAddress(WALLET)).resolves.toBe(expected);
  });

  it("rejects an invalid address instead of throwing", () => {
    let thrown = false;
    let result: Promise<string> | null = null;
    try {
      result = phoenixAccountAddress("not-an-address");
    } catch {
      thrown = true;
    }
    expect(thrown).toBe(false);
    return expect(result).rejects.toThrow();
  });
});
