import { describe, expect, it } from "vitest";
import { eventById } from "./calendar";
import { fedStatements, parseFeed, pickHeadlines, topicOf, type FeedItem } from "./rss";

const HOUR = 3_600_000;

const FED_FEED = `<?xml version="1.0"?><rss><channel><title>FRB</title>
  <item>
    <title>Minutes of the Board&#39;s discount rate meetings on October 19 and October 28, 2026</title>
    <link><![CDATA[https://www.federalreserve.gov/newsevents/pressreleases/monetary20261124a.htm]]></link>
    <pubDate><![CDATA[Tue, 24 Nov 2026 19:00:00 GMT]]></pubDate>
  </item>
  <item>
    <title>Federal Reserve issues FOMC statement</title>
    <link><![CDATA[https://www.federalreserve.gov/newsevents/pressreleases/monetary20261028a.htm]]></link>
    <pubDate><![CDATA[Wed, 28 Oct 2026 18:00:00 GMT]]></pubDate>
  </item>
</channel></rss>`;

const NEWS_FEED = `<rss><channel>
  <item>
    <title><![CDATA[Solana <b>jumps</b> 6% as traders eye the Fed &amp; CPI]]></title>
    <link>https://decrypt.co/1/solana-jumps</link>
    <pubDate>Mon, 30 Nov 2026 23:26:02 +0000</pubDate>
    <guid isPermaLink="false">https://decrypt.co/?p=1</guid>
  </item>
  <item>
    <title>No link here</title>
    <pubDate>Mon, 30 Nov 2026 22:00:00 +0000</pubDate>
  </item>
  <item>
    <title>Bad link</title>
    <link>javascript:alert(1)</link>
    <pubDate>Mon, 30 Nov 2026 22:00:00 +0000</pubDate>
  </item>
  <item>
    <title>No date</title>
    <link>https://decrypt.co/2</link>
  </item>
  <item>
    <title>Falls back to the guid</title>
    <guid>https://decrypt.co/3/guid-link</guid>
    <pubDate>Mon, 30 Nov 2026 21:00:00 +0000</pubDate>
  </item>
</channel></rss>`;

describe("parseFeed", () => {
  it("reads titles, CDATA links and dates, decoding entities and dropping markup", () => {
    const items = parseFeed(FED_FEED, "Federal Reserve");
    expect(items).toHaveLength(2);
    expect(items[0].title).toBe("Minutes of the Board's discount rate meetings on October 19 and October 28, 2026");
    expect(items[1]).toEqual({
      title: "Federal Reserve issues FOMC statement",
      url: "https://www.federalreserve.gov/newsevents/pressreleases/monetary20261028a.htm",
      publishedAt: Date.parse("2026-10-28T18:00:00Z"),
      source: "Federal Reserve",
    });
  });

  it("skips items without a safe link or a date and falls back to the guid link", () => {
    const items = parseFeed(NEWS_FEED, "Decrypt");
    expect(items.map((item) => item.title)).toEqual(["Solana jumps 6% as traders eye the Fed & CPI", "Falls back to the guid"]);
    expect(items[1].url).toBe("https://decrypt.co/3/guid-link");
  });

  it("caps very long titles and survives junk", () => {
    const long = "Solana ".repeat(60);
    const [item] = parseFeed(`<item><title>${long}</title><link>https://a.co/x</link><pubDate>Mon, 30 Nov 2026 21:00:00 +0000</pubDate></item>`, "A");
    expect(item.title.length).toBeLessThanOrEqual(200);
    expect(parseFeed("not xml at all", "A")).toEqual([]);
    expect(parseFeed("", "A")).toEqual([]);
  });
});

describe("topicOf", () => {
  it("files headlines under the Fed, inflation or Solana", () => {
    expect(topicOf("Powell signals a pause")).toBe("Fed");
    expect(topicOf("Minutes of the Federal Open Market Committee, October 27-28")).toBe("Fed");
    expect(topicOf("US CPI cools in October")).toBe("Inflation");
    expect(topicOf("SOL tops $100 again")).toBe("Solana");
    expect(topicOf("Solana validators upgrade")).toBe("Solana");
    expect(topicOf("Bitcoin heads for worst month since 2022")).toBe("Markets");
    expect(topicOf("Galaxy leads a $103M deal for SKY")).toBeNull();
    expect(topicOf("El sol sale hoy")).toBeNull();
  });
});

describe("pickHeadlines", () => {
  const NOW = Date.parse("2026-12-01T12:00:00Z");
  const item = (title: string, hoursAgo: number, source = "A"): FeedItem => ({
    title,
    url: `https://${source.toLowerCase()}.co/${encodeURIComponent(title)}`,
    publishedAt: NOW - hoursAgo * HOUR,
    source,
  });

  it("keeps relevant, recent headlines, newest first, with a cap per source", () => {
    const picked = pickHeadlines(
      [
        item("Fed holds rates", 5, "A"),
        item("Solana ETF flows rise", 1, "A"),
        item("Inflation cools", 2, "A"),
        item("Galaxy buys tokens", 0.2, "B"),
        item("Powell speaks today", 3, "B"),
        item("Old Fed story", 100, "B"),
      ],
      NOW,
    );
    expect(picked.map((h) => [h.title, h.topic])).toEqual([
      ["Solana ETF flows rise", "Solana"],
      ["Inflation cools", "Inflation"],
      ["Powell speaks today", "Fed"],
    ]);
  });

  it("fills spare places with market stories, without pushing out the main topics", () => {
    const picked = pickHeadlines(
      [item("Bitcoin falls 5%", 0.5, "A"), item("Stocks rally", 0.6, "B"), item("Ether ETF outflows", 0.7, "C"), item("Fed holds rates", 10, "D")],
      NOW,
      { limit: 3 },
    );
    expect(picked.map((h) => h.title)).toEqual(["Bitcoin falls 5%", "Stocks rally", "Fed holds rates"]);
  });

  it("drops the same story from a second outlet and respects the limit", () => {
    const picked = pickHeadlines([item("Fed holds rates!", 1, "A"), item("Fed holds rates", 2, "B"), item("CPI rises", 3, "C")], NOW, { limit: 1 });
    expect(picked).toHaveLength(1);
    expect(pickHeadlines([item("Fed holds rates!", 1, "A"), item("Fed holds rates", 2, "B")], NOW)).toHaveLength(1);
  });
});

describe("fedStatements", () => {
  it("links each rate decision to the FOMC statement released with it", () => {
    const items = parseFeed(FED_FEED, "Federal Reserve");
    const october = eventById("rates-2026-10-27")!;
    const september = eventById("rates-2026-09-15")!;
    const cpi = eventById("inflation-2026-10")!;
    expect(fedStatements(items, [october, september, cpi])).toEqual([
      { eventId: "rates-2026-10-27", url: "https://www.federalreserve.gov/newsevents/pressreleases/monetary20261028a.htm" },
    ]);
  });
});
