import type { Metadata } from "next";
import { shareImagePath, sharePagePath, shareText, solLabel, valueLabel, type ShareCard } from "./share";

const GENERIC_TITLE = "Latch";
const GENERIC_DESCRIPTION = "Lock the dollar value of your SOL with one tap. Keep the SOL.";

// Metadata for /share. A valid card becomes a large image preview on X and Open Graph clients;
// anything else falls back to the plain site description.
export function shareMetadata(card: ShareCard | null, origin: string): Metadata {
  if (!card) {
    return {
      title: GENERIC_TITLE,
      description: GENERIC_DESCRIPTION,
      openGraph: { title: GENERIC_TITLE, description: GENERIC_DESCRIPTION, url: `${origin}/`, siteName: "Latch", type: "website" },
      twitter: { card: "summary", title: GENERIC_TITLE, description: GENERIC_DESCRIPTION },
    };
  }
  const title = `${valueLabel(card.valueMicroUsd)} held steady with Latch`;
  const description = shareText(card);
  const image = {
    url: `${origin}${shareImagePath(card)}`,
    width: 1200,
    height: 630,
    alt: `I latched ${solLabel(card.lamports)} SOL. ${valueLabel(card.valueMicroUsd)} held steady.`,
  };
  return {
    title,
    description,
    openGraph: { title, description, url: `${origin}${sharePagePath(card)}`, siteName: "Latch", type: "website", images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}
