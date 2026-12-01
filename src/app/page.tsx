import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Faq } from "@/components/landing/faq";
import { HeroDemo } from "@/components/landing/hero-demo";
import { LandingFooter } from "@/components/landing/landing-footer";
import { LandingHeader } from "@/components/landing/landing-header";
import { LiveNumbers } from "@/components/landing/live-numbers";
import { HowItWorks, ShieldTeaser, WhySafe } from "@/components/landing/sections";
import { container, primaryButton, sectionTitle, textLink } from "@/components/landing/styles";
import { pageOrigin } from "@/server/page-origin";

const TITLE = "Latch: lock the dollar value of your SOL";
const DESCRIPTION = "Lock the price of your SOL and keep the SOL. Built on Phoenix, in your own account, unlatch any time.";

// Link previews need absolute URLs. pageOrigin() uses NEXT_PUBLIC_APP_URL when set and otherwise the
// host the request came in on, so previews and local runs point at themselves.
export async function generateMetadata(): Promise<Metadata> {
  const origin = await pageOrigin();
  return {
    metadataBase: new URL(origin),
    title: TITLE,
    description: DESCRIPTION,
    openGraph: {
      title: TITLE,
      description: DESCRIPTION,
      siteName: "Latch",
      type: "website",
      url: "/",
      images: [{ url: "/og.png", width: 1200, height: 630, alt: "Latch. Lock the price of your SOL. Keep the SOL." }],
    },
    twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: ["/og.png"] },
  };
}

// The metadata reads the request, so Cache Components needs the page marked as request-time. This
// empty marker does that while the rest of the page still prerenders as a static shell.
async function RequestTime() {
  await connection();
  return null;
}

export default function Landing() {
  return (
    <>
      <LandingHeader />
      <main id="main" className="flex-1">
        <section aria-labelledby="hero-title" className={`${container} pt-6 pb-8 sm:pt-14 lg:pt-16 lg:pb-8`}>
          <h1
            id="hero-title"
            className="max-w-[1000px] font-display text-[46px] leading-[0.98] font-medium tracking-[-0.04em] text-balance sm:text-[64px] lg:text-[88px]"
          >
            Lock the price of your SOL. <span className="text-forest">Keep the SOL.</span>
          </h1>
          <div className="mt-6 grid gap-8 sm:mt-10 sm:gap-12 lg:mt-14 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-14">
            <div className="flex flex-col items-start gap-5 sm:gap-7 lg:pt-12">
              <p className="max-w-[440px] text-[18px] leading-relaxed text-ink-2 lg:text-[19px]">
                Latch holds the dollar value of your SOL steady while the market moves, and lets go the moment you ask.
              </p>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
                <Link href="/app" className={`${primaryButton} h-14 px-7 text-[17px]`}>
                  Open app
                </Link>
                <a href="#how" className={`${textLink} text-[16px]`}>
                  How it works
                </a>
              </div>
            </div>
            <HeroDemo />
          </div>
        </section>

        <HowItWorks />

        <WhySafe />

        <section aria-labelledby="live-title" className="bg-forest text-paper">
          <div className={`${container} flex flex-col gap-12 py-24 lg:py-32`}>
            <h2 id="live-title" className={`${sectionTitle} max-w-[720px]`}>
              Live from Phoenix.
            </h2>
            <LiveNumbers />
          </div>
        </section>

        <ShieldTeaser />

        <Faq />
      </main>
      <LandingFooter />
      <Suspense>
        <RequestTime />
      </Suspense>
    </>
  );
}
