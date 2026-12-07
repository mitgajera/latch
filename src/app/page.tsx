import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { Hero } from "@/components/landing/hero";
import "@/components/landing/landing.css";
import { LandingEffects } from "@/components/landing/motion";
import { LandingFooter } from "@/components/landing/landing-footer";
import { LandingHeader } from "@/components/landing/landing-header";
import { NextMoment } from "@/components/landing/next-moment";
import { ProofStrip } from "@/components/landing/proof-strip";
import { ShieldBento } from "@/components/landing/shield-bento";
import { Stats } from "@/components/landing/stats";
import { Story } from "@/components/landing/story";
import { Trust } from "@/components/landing/trust";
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
    <div className="lnd">
      <LandingHeader />
      <main id="main">
        <div className="wrap">
          <Hero />
        </div>
        <ProofStrip />
        <div className="wrap">
          <Stats />
        </div>
        <Story />
        <ShieldBento />
        <Trust />
        <NextMoment />
      </main>
      <LandingFooter />
      <LandingEffects />
      <Suspense>
        <RequestTime />
      </Suspense>
    </div>
  );
}
