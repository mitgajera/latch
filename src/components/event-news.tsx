"use client";

import type { HeadlineJson, Topic } from "@/lib/client/briefing";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const TONES: Record<Topic, string> = {
  Fed: "bg-sky text-sky-ink",
  Inflation: "bg-amber text-amber-ink",
  Solana: "bg-mint text-mint-ink",
  Markets: "bg-card text-ink-2",
};

function ago(at: number, now: number): string {
  const elapsed = Math.max(0, now - at);
  if (elapsed < HOUR) return `${Math.max(1, Math.floor(elapsed / MINUTE))}m ago`;
  if (elapsed < 24 * HOUR) return `${Math.floor(elapsed / HOUR)}h ago`;
  return `${Math.floor(elapsed / (24 * HOUR))}d ago`;
}

// The latest headlines that bear on SOL and the announcements, linked to the outlets that wrote them.
export function EventNews({ headlines, now }: { headlines: HeadlineJson[]; now: number | null }) {
  if (!headlines.length || now === null) return null;
  const sources = [...new Set(headlines.map((headline) => headline.source))];
  return (
    <div className="rounded-[24px] bg-paper p-5 shadow-card sm:rounded-[28px] sm:p-[26px] lg:col-span-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="font-display text-[22px] leading-tight font-medium tracking-[-0.02em]">In the news</h3>
        <p className="text-xs text-muted">From {sources.join(", ")}. Updated every 10 minutes.</p>
      </div>
      <ul className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {headlines.map((headline) => (
          <li key={headline.url}>
            <a
              href={headline.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex h-full flex-col gap-2.5 rounded-[18px] border border-line px-4 pt-3.5 pb-3 transition-colors duration-150 hover:bg-card"
            >
              <span className={`self-start rounded-full px-2.5 py-0.5 text-xs font-medium ${TONES[headline.topic]}`}>{headline.topic}</span>
              <span className="line-clamp-3 text-[15px] leading-snug font-medium text-ink group-hover:underline group-hover:decoration-line group-hover:underline-offset-2">
                {headline.title}
              </span>
              <span className="tabular mt-auto text-[13px] text-muted">
                {headline.source} · <time dateTime={new Date(headline.publishedAt).toISOString()}>{ago(headline.publishedAt, now)}</time>
                <span className="sr-only"> (opens in a new tab)</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
