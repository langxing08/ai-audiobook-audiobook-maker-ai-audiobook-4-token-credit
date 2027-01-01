"use client";

/**
 * Funnel step instrumentation (owner request orq_rtra1k7ydj).
 *
 * Emits visit_landed when the tool or pricing page loads, and paywall_seen
 * the first time a data-shipsite-paywall plan card scrolls into view. It
 * calls the site's own event helper (track), so the events travel on the
 * same analytics wiring as every other event — no new script, no new
 * account, nothing extra loaded.
 *
 * visit_landed is deduplicated per visitor session: one count per session
 * with a 30-minute idle window (the same window the measurement kit uses
 * for its visitor session id), so a visitor who reloads or moves between
 * the tool and the pricing page is not counted as several arrivals. The
 * server deduplicates again by session id when one is sent.
 */

import { useEffect } from "react";
import { track } from "@/lib/shipsite-events";

const VISIT_KEY = "shipsite:visit_landed";
const SESSION_IDLE_MS = 30 * 60 * 1000;

function visitAlreadyCounted(): boolean {
  try {
    const raw = sessionStorage.getItem(VISIT_KEY);
    if (!raw) return false;
    const at = Number(JSON.parse(raw)?.at);
    if (!Number.isFinite(at)) return false;
    const age = Date.now() - at;
    if (age >= 0 && age < SESSION_IDLE_MS) return true;
  } catch {
    /* storage unavailable: count the visit, never lose it */
  }
  return false;
}

function markVisitCounted() {
  try {
    sessionStorage.setItem(VISIT_KEY, JSON.stringify({ at: Date.now() }));
  } catch {
    /* storage unavailable: the server-side sid dedupe still applies */
  }
}

export default function FunnelSteps({ surface }: { surface: "tool" | "pricing" }) {
  useEffect(() => {
    if (!visitAlreadyCounted()) {
      markVisitCounted();
      track("visit_landed", { surface });
    }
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
