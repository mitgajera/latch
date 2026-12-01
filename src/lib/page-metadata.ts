import type { Metadata } from "next";

// Title, description and link preview text for a page. The preview image comes from the page's
// opengraph-image and twitter-image files, which Next adds with their size and alt text.
export function pageMetadata({ title, description, path }: { title: string; description: string; path: string }): Metadata {
  return {
    title,
    description,
    openGraph: { title, description, url: path, siteName: "Latch", type: "website" },
    twitter: { card: "summary_large_image", title, description },
  };
}

// Origin for absolute preview URLs on pages that render statically: NEXT_PUBLIC_APP_URL when set,
// then the Vercel production domain, then the local dev server.
export function staticOrigin(env: Record<string, string | undefined> = process.env): URL {
  for (const candidate of [env.NEXT_PUBLIC_APP_URL, env.VERCEL_PROJECT_PRODUCTION_URL && `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`]) {
    if (!candidate) continue;
    try {
      const url = new URL(candidate);
      if (url.protocol === "https:" || url.protocol === "http:") return new URL(url.origin);
    } catch {}
  }
  return new URL(`http://localhost:${env.PORT ?? "3000"}`);
}
