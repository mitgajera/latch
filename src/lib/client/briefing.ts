// The /api/briefing answer, checked on arrival. Anything malformed is dropped, so a bad source only
// hides its own piece.

export type Topic = "Fed" | "Inflation" | "Solana" | "Markets";

export interface HeadlineJson {
  title: string;
  url: string;
  publishedAt: number;
  source: string;
  topic: Topic;
}

export interface OutcomeJson {
  eventId: string;
  text: string;
  source: "Kalshi";
  url: string;
}

export interface StatementJson {
  eventId: string;
  url: string;
}

export interface PolymarketJson {
  eventId: string;
  outcome: string;
  probabilityPercent: number;
  source: "Polymarket";
  url: string;
}

export interface WorldJson {
  eventId: string;
  outcome: string;
  probabilityPercent: number;
  source: "World";
  url: string;
}

export interface BriefingJson {
  headlines: HeadlineJson[];
  outcomes: OutcomeJson[];
  statements: StatementJson[];
  polymarket: PolymarketJson[];
  world: WorldJson[];
}

export const EMPTY_BRIEFING: BriefingJson = { headlines: [], outcomes: [], statements: [], polymarket: [], world: [] };

const TOPICS = new Set<Topic>(["Fed", "Inflation", "Solana", "Markets"]);

type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value: unknown, max = 300): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= max;
}

function isLink(value: unknown): value is string {
  return isText(value, 2_000) && /^https?:\/\//.test(value);
}

function isHeadline(value: unknown): value is HeadlineJson {
  return (
    isRecord(value) &&
    isText(value.title) &&
    isLink(value.url) &&
    typeof value.publishedAt === "number" &&
    Number.isFinite(value.publishedAt) &&
    isText(value.source, 60) &&
    TOPICS.has(value.topic as Topic)
  );
}

function isOutcome(value: unknown): value is OutcomeJson {
  return isRecord(value) && isText(value.eventId, 60) && isText(value.text) && value.source === "Kalshi" && isLink(value.url);
}

function isStatement(value: unknown): value is StatementJson {
  return isRecord(value) && isText(value.eventId, 60) && isLink(value.url);
}

function isSourcedOdds(value: unknown, source: string): boolean {
  return (
    isRecord(value) &&
    isText(value.eventId, 60) &&
    isText(value.outcome) &&
    typeof value.probabilityPercent === "number" &&
    value.probabilityPercent >= 1 &&
    value.probabilityPercent <= 99 &&
    value.source === source &&
    isLink(value.url)
  );
}

function isPolymarket(value: unknown): value is PolymarketJson {
  return isSourcedOdds(value, "Polymarket");
}

function isWorld(value: unknown): value is WorldJson {
  return isSourcedOdds(value, "World");
}

function listOf<T>(value: unknown, guard: (item: unknown) => item is T): T[] {
  return Array.isArray(value) ? value.filter(guard) : [];
}

export function readBriefing(data: unknown): BriefingJson {
  if (!isRecord(data)) return EMPTY_BRIEFING;
  return {
    headlines: listOf(data.headlines, isHeadline),
    outcomes: listOf(data.outcomes, isOutcome),
    statements: listOf(data.statements, isStatement),
    polymarket: listOf(data.polymarket, isPolymarket),
    world: listOf(data.world, isWorld),
  };
}

// Never throws: a failed request reads as an empty briefing.
export async function fetchBriefing(signal?: AbortSignal): Promise<BriefingJson> {
  try {
    const response = await fetch("/api/briefing", { signal });
    return response.ok ? readBriefing(await response.json()) : EMPTY_BRIEFING;
  } catch {
    return EMPTY_BRIEFING;
  }
}
