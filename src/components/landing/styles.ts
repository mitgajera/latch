// Shared class lists for the landing page, so every button and link reads as one family.

export const container = "mx-auto w-full max-w-[1240px] px-5 sm:px-8 lg:px-12";

// The page's one action, mint on the forest field. Callers add height, padding and type size.
export const primaryButton =
  "inline-flex items-center rounded-full bg-mint font-medium text-mint-ink transition-[transform,background-color] duration-200 ease-out hover:bg-paper active:scale-[.97] focus-visible:outline-mint motion-reduce:transition-none";

// A quiet link on the forest field.
export const textLink =
  "rounded font-medium text-paper underline decoration-paper/30 underline-offset-[5px] transition-colors hover:decoration-paper focus-visible:outline-mint";

export const sectionTitle = "font-display text-[34px] leading-[1.02] font-medium tracking-[-0.035em] text-balance sm:text-[44px] lg:text-[52px]";
