import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { Faq } from "@/components/landing/faq";
import { HeroStage } from "@/components/landing/hero-stage";
import "@/components/landing/landing.css";
import { motion } from "@/components/landing/motion";
import { LandingFooter } from "@/components/landing/landing-footer";
import { LandingHeader } from "@/components/landing/landing-header";
import { LiveNumbers } from "@/components/landing/live-numbers";
import { ProofStrip } from "@/components/landing/proof-strip";
import { HowItWorks, WhySafe } from "@/components/landing/sections";
import { ShieldSection } from "@/components/landing/shield-section";
import { container, primaryButton, sectionTitle, textLink } from "@/components/landing/styles";
import { pageMetadata } from "@/lib/page-metadata";
import { pageOrigin } from "@/server/page-origin";

const TITLE = "Latch: lock the dollar value of your SOL";
const DESCRIPTION = "Lock the dollar value of your SOL with one tap and keep the SOL. Built on Phoenix, in your own account, unlatch any time.";

// Link previews need absolute URLs. pageOrigin() uses NEXT_PUBLIC_APP_URL when set and otherwise the
// host the request came in on, so previews and local runs point at themselves.
export async function generateMetadata(): Promise<Metadata> {
  const origin = await pageOrigin();
  return { metadataBase: new URL(origin), ...pageMetadata({ title: TITLE, description: DESCRIPTION, path: "/" }) };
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
      <div className={`${motion.night} relative flex min-h-[100svh] flex-col overflow-hidden text-paper`}>
        <LandingHeader />
        <section aria-labelledby="hero-title" className="flex flex-1 flex-col">
          <div className={`${container} ${motion.drift} grid gap-6 pt-8 pb-10 sm:pt-14 lg:grid-cols-12 lg:items-end lg:gap-10 lg:pt-[clamp(2rem,7vh,5rem)] lg:pb-[clamp(2rem,6vh,4rem)]`}>
            <h1
              id="hero-title"
              className={`font-display text-[46px] leading-[0.96] font-medium tracking-[-0.04em] text-balance sm:text-[68px] lg:col-span-8 lg:text-[clamp(72px,6.4vw,96px)] ${motion.rise}`}
            >
              Lock the dollar value of your SOL. <span className="text-mint">One tap.</span>
            </h1>
            <div className={`flex flex-col items-start gap-6 lg:col-span-4 lg:pb-2 ${motion.riseLate}`}>
              <p className="max-w-[400px] text-[17px] leading-relaxed text-forest-soft sm:text-[18px]">
                Keep the SOL. Its dollar value holds still while the market moves, in your own account, and you can
                unlatch any time.
              </p>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
                <Link
                  href="/app"
                  className={`${primaryButton} h-14 px-7 text-[17px]`}
                >
                  Open app
                </Link>
                <a
                  href="#how"
                  className={`${textLink} text-[16px]`}
                >
                  How it works
                </a>
              </div>
            </div>
          </div>
          <HeroStage />
        </section>
        <div className="mt-8">
          <ProofStrip />
        </div>
      </div>

      <main id="main" className="flex-1">
        <HowItWorks />

        <section aria-labelledby="live-title" className="bg-forest text-paper">
          <div className={`${container} flex flex-col gap-12 py-24 lg:py-32`}>
            <h2 id="live-title" className={`${sectionTitle} max-w-[720px]`}>
              Live from Phoenix.
            </h2>
            <LiveNumbers />
          </div>
        </section>

        <ShieldSection />

        <WhySafe />

        <Faq />
      </main>
      <LandingFooter />
      <Suspense>
        <RequestTime />
      </Suspense>
    </>
  );
}
