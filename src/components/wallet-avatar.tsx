// A soft gradient disc drawn from the wallet address, so the same wallet always looks the same.
const PALETTE = ["#0f3d30", "#cdeedd", "#b9dccb", "#dfe7fb", "#15306f", "#fde3c8", "#23a36d", "#3a3934"];

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function WalletAvatar({ address, className = "size-6" }: { address: string; className?: string }) {
  const h = hash(address);
  const a = PALETTE[h % PALETTE.length];
  const b = PALETTE[(h >>> 3) % PALETTE.length];
  const c = PALETTE[(h >>> 7) % PALETTE.length];
  const angle = (h >>> 11) % 360;
  return (
    <span
      aria-hidden="true"
      style={{ background: `conic-gradient(from ${angle}deg, ${a}, ${b}, ${c}, ${a})` }}
      className={`block flex-none rounded-full shadow-[inset_0_0_0_1px_rgba(11,11,10,.06)] ${className}`}
    />
  );
}
