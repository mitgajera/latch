// The design's buttons: a 50px pill in ink, forest or mint, and a 40px outlined one for lesser actions.
const button =
  "press inline-flex items-center justify-center gap-2 rounded-full font-semibold whitespace-nowrap transition-[background-color,box-shadow,color] duration-200 disabled:cursor-not-allowed disabled:opacity-50";
export const btnInk = `${button} h-[50px] px-[22px] text-[15.5px] bg-ink text-paper hover:bg-ink-hover`;
export const btnForest = `${button} h-[50px] px-[22px] text-[15.5px] bg-forest text-mint shadow-held hover:bg-forest-hover`;
export const btnMint = `${button} h-[50px] px-[22px] text-[15.5px] bg-mint text-mint-ink hover:bg-[#dbf4e7]`;
export const btnLine = `${button} h-10 px-4 text-sm bg-paper text-ink shadow-[0_0_0_1px_var(--color-decor)] hover:shadow-[0_0_0_1px_var(--color-ink)]`;
export const btnInkSmall = `${button} h-10 px-4 text-sm bg-ink text-paper hover:bg-ink-hover`;
