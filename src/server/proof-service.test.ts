import { describe, expect, it } from "vitest";
import { ConfigError } from "./http";
import { DEMO_WALLET, proofWallets } from "./proof-service";

const OTHER = "92SNriFKWWvsrTutgrkXpz6SXxYJpQdJqGGH5KZ3RCYL";

describe("proofWallets", () => {
  it("falls back to the demo wallet when none are configured", () => {
    expect(proofWallets(undefined)).toEqual([DEMO_WALLET]);
    expect(proofWallets("  ")).toEqual([DEMO_WALLET]);
  });

  it("reads a comma separated list, trimmed and without repeats", () => {
    expect(proofWallets(` ${DEMO_WALLET}, ${OTHER},,${DEMO_WALLET} `)).toEqual([DEMO_WALLET, OTHER]);
  });

  it("refuses anything that is not an address", () => {
    expect(() => proofWallets(`${DEMO_WALLET},nope`)).toThrow(ConfigError);
  });
});
