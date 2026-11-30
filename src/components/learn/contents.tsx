"use client";

import { useEffect, useState } from "react";

export interface ContentsItem {
  id: string;
  label: string;
}

// Highlights the section being read: the last heading that has passed the top fifth of the screen.
function useCurrent(ids: string[]): string {
  const [current, setCurrent] = useState(ids[0]);
  useEffect(() => {
    const sections = ids.map((id) => document.getElementById(id)).filter((el): el is HTMLElement => el !== null);
    const update = () => {
      const line = window.innerHeight * 0.2;
      let found = sections[0]?.id ?? ids[0];
      for (const section of sections) {
        if (section.getBoundingClientRect().top <= line) found = section.id;
      }
      // At the very bottom the last brief sections can never reach the line, so the last one wins.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) {
        found = sections[sections.length - 1]?.id ?? found;
      }
      setCurrent(found);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [ids]);
  return current;
}

function Links({ items, current, onPick }: { items: ContentsItem[]; current: string | null; onPick?: () => void }) {
  return (
    <ol className="space-y-0.5">
      {items.map((item) => {
        const active = item.id === current;
        return (
          <li key={item.id}>
            <a
              href={`#${item.id}`}
              onClick={onPick}
              aria-current={active ? "location" : undefined}
              className={`block rounded-lg px-3 py-1.5 text-[14px] leading-snug transition-colors duration-150 ${
                active ? "bg-card font-medium text-ink" : "text-muted hover:text-ink"
              }`}
            >
              {item.label}
            </a>
          </li>
        );
      })}
    </ol>
  );
}

export function Contents({ items }: { items: ContentsItem[] }) {
  const [ids] = useState(() => items.map((item) => item.id));
  const current = useCurrent(ids);
  const [open, setOpen] = useState(false);

  return (
    <>
      {/* Phones: a folded list at the top of the page. */}
      <details
        open={open}
        onToggle={(event) => setOpen(event.currentTarget.open)}
        className="group mb-10 rounded-2xl bg-card lg:hidden"
      >
        <summary className="flex h-12 cursor-pointer list-none items-center justify-between px-4 text-[15px] font-medium [&::-webkit-details-marker]:hidden">
          On this page
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="size-[18px] text-muted transition-transform duration-200 group-open:rotate-180"
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </summary>
        <nav aria-label="On this page" className="px-1 pb-3">
          <Links items={items} current={null} onPick={() => setOpen(false)} />
        </nav>
      </details>

      {/* Desktop: a list that stays beside the text. */}
      <nav aria-label="On this page" className="sticky top-8 hidden lg:block">
        <p className="mb-3 px-3 text-[13px] font-medium text-muted">On this page</p>
        <Links items={items} current={current} />
      </nav>
    </>
  );
}
