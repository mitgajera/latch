import { describe, expect, it } from "vitest";
import { parseShareCard, sharePagePath, toSearchParams } from "./share";
import { shareMetadata } from "./share-metadata";

const ORIGIN = "https://latch.example";
const card = { lamports: 5_000_000_000n, priceMicroUsd: 148_200_000n, valueMicroUsd: 741_000_000n };

describe("shareMetadata", () => {
  it("makes the card a large image preview with absolute URLs", () => {
    const meta = shareMetadata(card, ORIGIN);
    const image = {
      url: "https://latch.example/api/share/latch?sol=5&price=148.2&value=741",
      width: 1200,
      height: 630,
      alt: "I latched 5 SOL. $741 held steady.",
    };
    expect(meta.title).toBe("$741 held steady with Latch");
    expect(meta.description).toBe("I latched 5 SOL at $148.20. $741 held steady.");
    expect(meta.openGraph).toMatchObject({ url: "https://latch.example/share?sol=5&price=148.2&value=741", images: [image] });
    expect(meta.twitter).toMatchObject({ card: "summary_large_image", images: [image] });
  });

  it("falls back to generic metadata without an image", () => {
    const meta = shareMetadata(null, ORIGIN);
    expect(meta.title).toBe("Latch");
    expect(meta.twitter).toMatchObject({ card: "summary" });
    expect(JSON.stringify(meta)).not.toContain("/api/share/latch");
  });
});

describe("share page params", () => {
  it("round trips the page path", () => {
    const params = new URL(sharePagePath(card), ORIGIN).searchParams;
    expect(parseShareCard(params)).toEqual(card);
  });

  it("keeps repeated keys so they are rejected", () => {
    expect(parseShareCard(toSearchParams({ sol: ["5", "6"], price: "148.2" }))).toBeNull();
    expect(parseShareCard(toSearchParams({ sol: "5", price: "148.2", value: undefined }))).not.toBeNull();
    expect(parseShareCard(toSearchParams({}))).toBeNull();
  });
});
