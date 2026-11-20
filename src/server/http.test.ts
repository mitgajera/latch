import { describe, expect, it } from "vitest";
import { UserError, asUserErrorAsync, requireTransaction } from "./http";

describe("requireTransaction", () => {
  it("accepts base64 up to the size of the largest Solana transaction", () => {
    expect(requireTransaction("AQID", "transaction")).toBe("AQID");
    expect(requireTransaction("A".repeat(1644), "transaction")).toHaveLength(1644);
  });

  it("rejects anything that is not a plausible base64 transaction", () => {
    for (const bad of [undefined, 42, "", "not base64!", "A".repeat(1648)]) {
      expect(() => requireTransaction(bad, "transaction")).toThrow(UserError);
    }
  });
});

describe("asUserErrorAsync", () => {
  it("turns validation failures into user errors and leaves other errors alone", async () => {
    await expect(asUserErrorAsync(async () => Promise.reject(new RangeError("bad input")))).rejects.toMatchObject({
      message: "bad input",
      status: 422,
    });
    await expect(asUserErrorAsync(async () => Promise.reject(new Error("network")))).rejects.not.toBeInstanceOf(UserError);
    await expect(asUserErrorAsync(async () => 7)).resolves.toBe(7);
  });
});
