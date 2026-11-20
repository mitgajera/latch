import { describe, expect, it } from "vitest";
import { appOrigin, parseScaled, parseShareCard, shareImagePath, shareText, solLabel, valueLabel, xIntentUrl } from "./share";

const params = (query: string) => new URLSearchParams(query);

describe("parseScaled", () => {
  it("reads plain decimals and clamps extra precision", () => {
    expect(parseScaled("5", 9)).toBe(5_000_000_000n);
    expect(parseScaled("148.2", 6)).toBe(148_200_000n);
    expect(parseScaled("1.1234567", 6)).toBe(1_123_456n);
  });

  it("rejects junk", () => {
    for (const junk of [null, "", "-1", "1e3", "abc", "1.", ".5", "0x10", "1,000", "Infinity", "1".repeat(13)]) {
      expect(parseScaled(junk, 6)).toBeNull();
    }
  });
});

describe("parseShareCard", () => {
  it("accepts a consistent card", () => {
    expect(parseShareCard(params("sol=5&price=148.20&value=741.00"))).toEqual({
      lamports: 5_000_000_000n,
      priceMicroUsd: 148_200_000n,
      valueMicroUsd: 741_000_000n,
    });
  });

  it("computes the value when it is left out", () => {
    expect(parseShareCard(params("sol=2&price=100"))?.valueMicroUsd).toBe(200_000_000n);
  });

  it("rejects a value that does not match amount times price", () => {
    expect(parseShareCard(params("sol=5&price=148.20&value=1000000"))).toBeNull();
    expect(parseShareCard(params("sol=5&price=148.20&value=740"))).not.toBeNull();
  });

  it("keeps tiny accepted amounts visible on the card", () => {
    const card = parseShareCard(params("sol=0.00005&price=9000"));
    expect(card).not.toBeNull();
    expect(solLabel(card!.lamports)).toBe("0.00005");
    expect(valueLabel(card!.valueMicroUsd)).toBe("$0.45");
  });

  it("rejects unknown and repeated keys", () => {
    expect(parseShareCard(params("sol=5&price=148.20&x=1"))).toBeNull();
    expect(parseShareCard(params("sol=5&sol=6&price=148.20"))).toBeNull();
  });

  it("rejects zero, missing and out of range amounts", () => {
    expect(parseShareCard(params("price=148"))).toBeNull();
    expect(parseShareCard(params("sol=0&price=148"))).toBeNull();
    expect(parseShareCard(params("sol=5&price=0"))).toBeNull();
    expect(parseShareCard(params("sol=100001&price=1"))).toBeNull();
    expect(parseShareCard(params("sol=1&price=10001"))).toBeNull();
    expect(parseShareCard(params("sol=100000&price=10000"))).not.toBeNull();
    expect(parseShareCard(params("sol=0.000000001&price=1"))).toBeNull();
  });
});

describe("labels and links", () => {
  const card = { lamports: 5_000_000_000n, priceMicroUsd: 148_200_000n, valueMicroUsd: 741_000_000n };

  it("formats amounts for the card", () => {
    expect(solLabel(5_000_000_000n)).toBe("5");
    expect(solLabel(2_500_000_000n)).toBe("2.5");
    expect(solLabel(1_234_567_890_000n)).toBe("1,234.56789");
    expect(solLabel(50_000n)).toBe("0.00005");
    expect(solLabel(1n)).toBe("0.000000001");
    expect(solLabel(100_000_000_000n)).toBe("100");
    expect(valueLabel(741_000_000n)).toBe("$741");
    expect(valueLabel(741_500_000n)).toBe("$741.50");
  });

  it("round trips the image path through the parser", () => {
    const path = shareImagePath(card);
    expect(path).toBe("/api/share/latch?sol=5&price=148.2&value=741");
    expect(parseShareCard(new URL(path, "http://x").searchParams)).toEqual(card);
  });

  it("writes share text without trading words", () => {
    const text = shareText(card);
    expect(text).toBe("I latched 5 SOL at $148.20. $741 held steady.");
    expect(text).not.toMatch(/short|perp|margin|funding|leverage/i);
  });

  it("builds an X intent", () => {
    const url = new URL(xIntentUrl("hi there", "https://latch.app"));
    expect(url.origin).toBe("https://x.com");
    expect(url.searchParams.get("text")).toBe("hi there");
    expect(url.searchParams.get("url")).toBe("https://latch.app");
  });

  it("prefers a valid configured app URL", () => {
    expect(appOrigin("http://localhost:3000/x", "https://latch.app/")).toBe("https://latch.app");
    expect(appOrigin("http://localhost:3000/x", "")).toBe("http://localhost:3000");
    expect(appOrigin("http://localhost:3000/x", "javascript:alert(1)")).toBe("http://localhost:3000");
    expect(appOrigin("http://localhost:3000/x", "not a url")).toBe("http://localhost:3000");
  });
});
