import { describe, expect, it } from "vitest";
import { EMPTY_BRIEFING, readBriefing } from "./briefing";

const headline = { title: "Fed holds", url: "https://a.co/1", publishedAt: 1, source: "A", topic: "Fed" };
const outcome = { eventId: "rates-2026-10-27", text: "The Fed held rates steady", source: "Kalshi", url: "https://kalshi.com/x" };
const statement = { eventId: "rates-2026-10-27", url: "https://www.federalreserve.gov/x.htm" };
const polymarket = { eventId: "rates-2026-12-08", outcome: "a 0.25 point rate rise", probabilityPercent: 91, source: "Polymarket", url: "https://polymarket.com/event/x" };
const world = { eventId: "rates-2026-12-08", outcome: "a 0.25 point rate rise", probabilityPercent: 96, source: "World", url: "https://world.xyz/" };

describe("readBriefing", () => {
  it("keeps well-formed entries", () => {
    expect(readBriefing({ headlines: [headline], outcomes: [outcome], statements: [statement], polymarket: [polymarket], world: [world] })).toEqual({
      headlines: [headline],
      outcomes: [outcome],
      statements: [statement],
      polymarket: [polymarket],
      world: [world],
    });
  });

  it("drops unsafe links, unknown topics, bad numbers and junk", () => {
    const answer = readBriefing({
      headlines: [headline, { ...headline, url: "javascript:alert(1)" }, { ...headline, topic: "Sports" }, { ...headline, publishedAt: "soon" }],
      outcomes: [{ ...outcome, source: "Other" }],
      statements: [{ eventId: "x", url: "ftp://x" }],
      polymarket: [{ ...polymarket, probabilityPercent: 140 }],
      world: [{ ...world, source: "Polymarket" }, { ...world, url: "javascript:alert(1)" }],
    });
    expect(answer).toEqual({ ...EMPTY_BRIEFING, headlines: [headline] });
    expect(readBriefing(null)).toEqual(EMPTY_BRIEFING);
    expect(readBriefing({ headlines: "nope" })).toEqual(EMPTY_BRIEFING);
  });
});
