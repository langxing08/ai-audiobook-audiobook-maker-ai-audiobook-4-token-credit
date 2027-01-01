"use client";

/**
 * Funnel step instrumentation (owner request orq_rtra1k7ydj).
 *
 * Emits visit_landed when the tool or pricing page loads, and paywall_seen
 * the first time a data-shipsite-paywall plan card scrolls into view. It
 * calls the site's own event helper (track), so the events travel on the
 * same analytics wiring as every other event — no new script, no new
 * account, nothing extra loaded.
 */

import { useEffect } from "react";
import { track } from "@/lib/shipsite-events";

export default function FunnelSteps({ surface }: { surface: "tool" | "pricing" }) {
  useEffect(() => {
    track("visit_landed", { surface });
    if (surface !== "pricing") return;
    const targets = Array.from(
      document.querySelectorAll<HTMLElement>("[data-shipsite-paywall]"),
    );
    if (!targets.length) return;
    let reported = false;
    const io = new IntersectionObserver(
      (entries) => {
        if (reported) return;
        for (const entry of entries) {
          if (entry.isIntersecting) {
            reported = true;
            const offer =
              (entry.target as HTMLElement).dataset.shipsiteOffer ?? null;
            track("paywall_seen", { surface, offer_id: offer });
            io.disconnect();
            return;
          }
        }
      },
      { threshold: 0.35 },
    );
    for (const target of targets) io.observe(target);
    return () => io.disconnect();
  }, [surface]);
  return null;
}
