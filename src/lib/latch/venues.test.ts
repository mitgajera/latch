import { describe, expect, it } from "vitest";
import { backpackYearly, jupiterLendSolSupply, jupiterPerpsYearly, kaminoSolSupply, pacificaYearly } from "./venues";

const SOL_RESERVE = "d4A2prbA2whesmvHaL88BH6Ewn5N4bTSU2Ze8P6Bc4Q";
const WSOL = "So11111111111111111111111111111111111111112";

describe("venue parsers", () => {
  it("reads Pacifica's hourly funding as a yearly percent (positive pays a latched position)", () => {
    expect(pacificaYearly({ data: [{ symbol: "BTC", funding_rate: "0.1" }, { symbol: "SOL", funding_rate: "0.0000125" }] })).toBe(11);
    expect(pacificaYearly({ data: [] })).toBeNull();
  });
  it("averages Backpack's recent hourly rates", () => {
    expect(backpackYearly([{ fundingRate: "0.00001" }, { fundingRate: "-0.00003" }])).toBe(-8.8);
    expect(backpackYearly([])).toBeNull();
  });
  it("shows Jupiter Perps' borrow fee as a cost", () => {
    expect(jupiterPerpsYearly({ shortBorrowRatePercent: "0.0005" })).toBe(-4.4);
    expect(jupiterPerpsYearly({})).toBeNull();
  });
  it("reads lending rates for SOL", () => {
    expect(kaminoSolSupply([{ reserve: SOL_RESERVE, supplyApy: "0.0319" }], SOL_RESERVE)).toBe(3.2);
    expect(jupiterLendSolSupply([{ assetAddress: WSOL, totalRate: "404" }], WSOL)).toBe(4);
    expect(kaminoSolSupply({}, SOL_RESERVE)).toBeNull();
  });
});
