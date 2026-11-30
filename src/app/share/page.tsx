import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Wordmark } from "@/components/logo";
import { parseShareCard, shareImagePath, shareText, toSearchParams } from "@/lib/share";
import { shareMetadata } from "@/lib/share-metadata";
import { pageOrigin } from "@/server/page-origin";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const card = parseShareCard(toSearchParams(await searchParams));
  return shareMetadata(card, await pageOrigin());
}

async function SharedCard({ searchParams }: Props) {
  const card = parseShareCard(toSearchParams(await searchParams));
  if (!card) {
    return (
      <h1 className="font-display text-[34px] leading-[1.05] font-medium tracking-[-0.04em] sm:text-[48px]">
        Keep the dollar value of your SOL steady.
      </h1>
    );
  }
  return (
    <>
      {/* The card is a generated PNG from our own route, so next/image optimisation adds nothing. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={shareImagePath(card)}
        width={1200}
        height={630}
        alt={shareText(card)}
        className="h-auto w-full rounded-[24px] shadow-[0_0_0_1px_var(--color-line)]"
      />
      <p className="tabular mt-5 text-base text-muted lg:text-[17px]">{shareText(card)}</p>
    </>
  );
}

export default function SharePage({ searchParams }: Props) {
  return (
    <main className="mx-auto flex w-full max-w-[880px] flex-1 flex-col px-5 pt-8 pb-12 lg:pt-12">
      <Link href="/" aria-label="Latch home" className="self-start">
        <Wordmark />
      </Link>
      <div className="mt-8 lg:mt-12">
        <Suspense fallback={<div className="aspect-[1200/630] w-full animate-pulse rounded-[24px] bg-card" />}>
          <SharedCard searchParams={searchParams} />
        </Suspense>
      </div>
      <Link
        href="/app"
        className="mt-7 flex h-[58px] w-full items-center justify-center rounded-full bg-ink text-[17px] font-medium text-paper transition-[transform,background] duration-300 ease-out-expo hover:bg-[#26251f] active:scale-[.98] sm:w-auto sm:self-start sm:px-10"
      >
        Latch your SOL
      </Link>
    </main>
  );
}
