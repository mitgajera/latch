import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { Faq } from "@/components/landing/faq";
import { Hero } from "@/components/landing/hero";
import { HeroStage } from "@/components/landing/hero-stage";
import "@/components/landing/landing.css";
import { motion } from "@/components/landing/motion";
import { LandingFooter } from "@/components/landing/landing-footer";
import { LandingHeader } from "@/components/landing/landing-header";
import { ProofStrip } from "@/components/landing/proof-strip";
import { WhySafe } from "@/components/landing/sections";
import { Story } from "@/components/landing/story";
import { ShieldBento } from "@/components/landing/shield-bento";
import { container, sectionTitle } from "@/components/landing/styles";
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
      <div className="overflow-x-clip bg-canvas">
        <LandingHeader />
        <Hero />
      </div>

      <section aria-labelledby="example-title" className={`${motion.night} relative overflow-hidden text-paper`}>
        <div className={`${container} pt-20 pb-10 lg:pt-28`}>
          <h2 id="example-title" className={`${sectionTitle} max-w-[720px]`}>
            Real prices, <span className="text-mint">one latch.</span>
          </h2>
        </div>
        <HeroStage />
        <div className="mt-8">
          <ProofStrip />
        </div>
      </section>

      <main id="main" className="flex-1">
        <Story />

        <ShieldBento />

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
