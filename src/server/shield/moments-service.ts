import type { Authority } from "@ellipsis-labs/rise";
import { movePercent } from "@/lib/latch/moments";
import { priceHistory } from "@/server/latch-service";
import { requireOwner } from "./privy-auth";
import { listShields, listTriggers, shieldStoreConfigured } from "./store";

// Every time an automatic protection actually latched for this wallet: what it protected the SOL
// through, and how far SOL moved while the dollar value was held.

export interface Moment {
  kind: "event" | "odds" | "price" | "earn";
  title: string;
  startedAt: number;
  endedAt: number | null;
  lamports: bigint;
  movePercent: number | null;
  lockSignature: string | null;
  unlockSignature: string | null;
  note: string | null;
}

const ENDED = new Set(["done", "failed"]);

export async function protectedMoments(request: Request, authority: Authority): Promise<{ moments: Moment[] }> {
  await requireOwner(request, authority);
  if (!shieldStoreConfigured()) return { moments: [] };
  const [shields, triggers, history] = await Promise.all([
    listShields(authority, 20),
    listTriggers(authority, 20),
    priceHistory("7d").catch(() => ({ points: [] as [number, bigint][] })),
  ]);
  const now = Date.now();
  const points = history.points;

  const fromShields: Moment[] = shields
    .filter((s) => s.lockSignature)
    .map((s) => {
      const ended = ENDED.has(s.status);
      const start = s.lockAt.getTime();
      const end = ended ? s.unlockAt.getTime() : null;
      return {
        kind: "event",
        title: s.eventTitle,
        startedAt: start,
        endedAt: end,
        lamports: s.hedgedLamports ?? s.lamports,
        movePercent: movePercent(points, start, end ?? now),
        lockSignature: s.lockSignature,
        unlockSignature: s.unlockSignature || null,
        note: s.error,
      };
    });

  const fromTriggers: Moment[] = triggers
    .filter((t) => t.lockedAt)
    .map((t) => {
      const start = t.lockedAt!.getTime();
      const ended = ENDED.has(t.status);
      // Older triggers did not store when they let go; for those the time limit is the latest it could have been.
      const end = ended ? (t.releasedAt?.getTime() ?? Math.min(now, start + t.maxHours * 3_600_000)) : null;
      return {
        kind: t.kind,
        title: t.kind === "odds" ? "Odds Shield" : t.kind === "earn" ? "Earn Autopilot" : "Price Shield",
        startedAt: start,
        endedAt: end,
        lamports: t.hedgedLamports ?? t.lamports,
        movePercent: movePercent(points, start, end ?? now),
        lockSignature: t.lockSignature || null,
        unlockSignature: t.unlockSignature,
        note: t.note,
      };
    });

  return { moments: [...fromShields, ...fromTriggers].sort((a, b) => b.startedAt - a.startedAt).slice(0, 20) };
}
