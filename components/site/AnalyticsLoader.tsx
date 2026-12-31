"use client";
// The owner's analytics tags (lib/site-config.json → analyticsTags) load on
// the production build only. The component renders nothing: its one effect
// appends each configured vendor's script to <head>, with the vendor's
// bootstrap written as ordinary code (never script text) so the tag reports
// before the vendor script itself arrives.
//
// Every URL in this file is one of the vendors' own bootstrap addresses.
// No file of this site injects a cloudflareinsights beacon beyond the
// configured tag below: any other beacon on a live page is Cloudflare's own
// injection, which Shipsite disables at the zone, never site code.

import { useEffect } from "react";
import { siteConfig } from "../../lib/site-config";

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
  }
}

type AnalyticsTags = NonNullable<typeof siteConfig.analyticsTags>;

function markLoaded(el: HTMLScriptElement, key: string) {
  el.setAttribute("data-analytics", key);
  if (!el.defer) el.async = true;
}

export default function AnalyticsLoader() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;
    const tags = siteConfig.analyticsTags as AnalyticsTags | undefined;
    if (!tags) return;

    const head = document.head;
    const fresh = (key: string) =>
      !head.querySelector(`script[data-analytics="${key}"]`);

    // Google Analytics 4
    if (tags.ga4 && fresh("ga4")) {
      window.dataLayer = window.dataLayer || [];
      window.gtag = function gtag(...args: unknown[]) {
        window.dataLayer?.push(args);
      };
      window.gtag("js", new Date());
      window.gtag("config", tags.ga4);
      const el = document.createElement("script");
      el.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tags.ga4)}`;
      markLoaded(el, "ga4");
      head.appendChild(el);
    }

    // Microsoft Clarity
    if (tags.clarity && fresh("clarity")) {
      if (!window.clarity) {
        const clarity = function clarity(...args: unknown[]) {
          const withQueue = clarity as unknown as { q?: unknown[] };
          withQueue.q = withQueue.q || [];
          withQueue.q.push(args);
        };
        window.clarity = clarity;
      }
      const el = document.createElement("script");
      el.src = `https://www.clarity.ms/tag/${encodeURIComponent(tags.clarity)}`;
      markLoaded(el, "clarity");
      head.appendChild(el);
    }

    // Google Tag Manager
    if (tags.gtm && fresh("gtm")) {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      const el = document.createElement("script");
      el.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(tags.gtm)}`;
      markLoaded(el, "gtm");
      head.appendChild(el);
    }

    // Cloudflare Web Analytics beacon
    if (tags.cloudflare && fresh("cloudflare-beacon")) {
      const el = document.createElement("script");
      el.src = "https://static.cloudflareinsights.com/beacon.min.js";
      el.defer = true;
      el.setAttribute(
        "data-cf-beacon",
        JSON.stringify({ token: tags.cloudflare })
      );
      markLoaded(el, "cloudflare-beacon");
      head.appendChild(el);
    }

    // Plausible
    if (tags.plausible?.src && fresh("plausible")) {
      try {
        const src = new URL(tags.plausible.src);
        if (src.protocol === "https:") {
          const el = document.createElement("script");
          el.src = tags.plausible.src;
          el.defer = true;
          if (tags.plausible.domain) {
            el.setAttribute("data-domain", tags.plausible.domain);
          }
          markLoaded(el, "plausible");
          head.appendChild(el);
        }
      } catch {
        // An invalid configured URL is skipped, never guessed.
      }
    }
  }, []);

  return null;
}
