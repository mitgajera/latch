import { describe, expect, it } from "vitest";
import { pageMetadata, staticOrigin } from "./page-metadata";

describe("staticOrigin", () => {
  it("uses NEXT_PUBLIC_APP_URL first, trimmed to its origin", () => {
    expect(staticOrigin({ NEXT_PUBLIC_APP_URL: "https://latch.example/app?x=1", VERCEL_PROJECT_PRODUCTION_URL: "other.example" }).href).toBe(
      "https://latch.example/",
    );
  });

  it("falls back to the Vercel production domain over https", () => {
    expect(staticOrigin({ VERCEL_PROJECT_PRODUCTION_URL: "latch.vercel.app" }).href).toBe("https://latch.vercel.app/");
  });

  it("skips an invalid or non http configured URL", () => {
    expect(staticOrigin({ NEXT_PUBLIC_APP_URL: "not a url", VERCEL_PROJECT_PRODUCTION_URL: "latch.vercel.app" }).href).toBe(
      "https://latch.vercel.app/",
    );
    expect(staticOrigin({ NEXT_PUBLIC_APP_URL: "ftp://latch.example" }).href).toBe("http://localhost:3000/");
  });

  it("uses the local dev server and its port when nothing is configured", () => {
    expect(staticOrigin({}).href).toBe("http://localhost:3000/");
    expect(staticOrigin({ PORT: "3107" }).href).toBe("http://localhost:3107/");
  });
});

describe("pageMetadata", () => {
  it("sets matching page, Open Graph and large X card text", () => {
    const metadata = pageMetadata({ title: "Learn · Latch", description: "How it works.", path: "/learn" });
    expect(metadata.title).toBe("Learn · Latch");
    expect(metadata.openGraph).toMatchObject({ title: "Learn · Latch", description: "How it works.", url: "/learn", siteName: "Latch" });
    expect(metadata.twitter).toMatchObject({ card: "summary_large_image", title: "Learn · Latch", description: "How it works." });
  });
});
