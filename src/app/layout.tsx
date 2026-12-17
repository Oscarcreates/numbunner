import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Next, Martian_Mono } from "next/font/google";
import { Suspense } from "react";
import { MetaPixelBase, MetaPixelEvents } from "@/components/analytics/MetaPixel";
import { ServiceWorker } from "@/components/ServiceWorker";
import "./globals.css";

const atkinson = Atkinson_Hyperlegible_Next({
  subsets: ["latin"],
  weight: ["400", "600"],
  display: "swap",
  variable: "--font-atkinson",
});

const martian = Martian_Mono({
  subsets: ["latin"],
  weight: ["400"],
  display: "swap",
  variable: "--font-martian",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL ?? "https://numbunner.online"),
  title: { default: "Numbunner: foreign phone numbers, paid in naira", template: "%s · Numbunner" },
  description:
    "Get a US or Canadian phone number for SMS codes and calls in about a minute. Pay in naira by card, bank transfer or USSD.",
};

export const viewport: Viewport = { themeColor: "#ffffff" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-NG" className={`${atkinson.variable} ${martian.variable}`}>
      <body>
        {children}
        <ServiceWorker />
        <MetaPixelBase />
        <Suspense fallback={null}>
          <MetaPixelEvents />
        </Suspense>
      </body>
    </html>
  );
}
