export const APP_TABS = [
  { href: "/app", label: "Home" },
  { href: "/app/protect", label: "Protect" },
  { href: "/app/earn", label: "Earn" },
  { href: "/app/activity", label: "Activity" },
  { href: "/app/profile", label: "Profile" },
] as const;

export type AppTab = (typeof APP_TABS)[number];

// The tab a path belongs to, or -1 outside the app (Learn, Proof).
export function tabIndex(pathname: string): number {
  return APP_TABS.findIndex((tab) => tab.href === pathname);
}
