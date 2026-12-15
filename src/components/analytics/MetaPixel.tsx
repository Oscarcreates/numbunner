"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { META_PIXEL_ID, flushPixelCookie, trackPixel } from "@/lib/meta-pixel";

/** Base Meta Pixel code. Rendered once in the root layout. */
export function MetaPixelBase() {
  return (
    <>
      <Script id="meta-pixel" strategy="afterInteractive">
        {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${META_PIXEL_ID}');`}
      </Script>
      <noscript>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img height="1" width="1" style={{ display: "none" }} alt="" src={`https://www.facebook.com/tr?id=${META_PIXEL_ID}&ev=PageView&noscript=1`} />
      </noscript>
    </>
  );
}

/**
 * Page views on every client-side navigation, ViewContent on the two product pages,
 * and one-off events that a server action queued in the nb_px cookie.
 */
export function MetaPixelEvents() {
  const pathname = usePathname();
  useEffect(() => {
    trackPixel("PageView");
    if (pathname === "/buy") trackPixel("ViewContent", { content_name: "Monthly number", content_category: "number_rental", currency: "NGN" });
    if (pathname === "/quick-otp") trackPixel("ViewContent", { content_name: "Quick OTP", content_category: "quick_otp", currency: "NGN" });
    flushPixelCookie();
  }, [pathname]);
  return null;
}
