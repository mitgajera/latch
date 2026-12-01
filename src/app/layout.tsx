import type { Metadata } from "next";
import { pageMetadata, staticOrigin } from "@/lib/page-metadata";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: staticOrigin(),
  ...pageMetadata({ title: "Latch", description: "Lock the dollar value of your SOL with one tap. Keep the SOL.", path: "/" }),
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full">
      <head>
        <link rel="preconnect" href="https://api.fontshare.com" />
        <link
          rel="stylesheet"
          href="https://api.fontshare.com/v2/css?f[]=general-sans@400,500,600&display=swap"
        />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
