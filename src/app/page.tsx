import type { Metadata } from "next";
import Link from "next/link";
import { Faq } from "@/components/landing/faq";
import { HeroDemo } from "@/components/landing/hero-demo";
import { LandingFooter } from "@/components/landing/landing-footer";
import { LandingHeader } from "@/components/landing/landing-header";
import { LiveNumbers } from "@/components/landing/live-numbers";
import { HowItWorks, ShieldTeaser, WhySafe } from "@/components/landing/sections";
import { container, primaryButton, sectionTitle, textLink } from "@/components/landing/styles";
import { appOrigin } from "@/lib/share";

const TITLE = "Latch: lock the dollar value of your SOL";
const DESCRIPTION = "Lock the price of your SOL and keep the SOL. Built on Phoenix, in your own account, unlatch any time.";

// Absolute base for the preview image and URL, so link unfurls work on any host.
const SITE_URL = appOrigin("https://latch-two-tau.vercel.app");

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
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
    </>
  );
}
