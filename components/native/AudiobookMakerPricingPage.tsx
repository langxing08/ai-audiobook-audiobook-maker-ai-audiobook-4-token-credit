"use client";
// /audiobook-maker-pricing-how-much/ — what an audiobook costs, in credits and
// dollars: the three pricing models, a length-to-cost estimator, what the free
// lane includes, and when upgrading is worth it. The site launches free-first:
// every figure is the approved pricing contract's, marked "coming soon" while
// nothing is on sale, and the page's one working action is the free tool.
import { useMemo, useState } from "react";
import { Section, Faq, inline } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import type { NativeRouteProps } from "./registry";

const CHARS_PER_CREDIT = 10000; // 1 credit ≈ 10 minutes of finished audio
const FREE_CHAR_LIMIT = 300000; // the free lane's whole-book limit
const PRO_MONTHLY_CREDITS = 150; // Pro, $6 a month / $45 a year billed yearly
const STUDIO_MONTHLY_CREDITS = 450; // Studio, $14 a month / $129 a year billed yearly

const FREE_INCLUDES = [
  "Whole-book conversion, no sign-up",
  "Books up to 20 MB or 300,000 characters",
  "Voice previews and speed control",
  "MP3 download plus a chapter ZIP",
  "The file never leaves your device",
];

const UPGRADE_WHEN = [
  "Your book runs past the free lane's 300,000-character limit",
  "You want premium cloud voices instead of your browser's built-in engine",
  "You want a chaptered M4B with real chapter markers, not MP3 plus a chapter ZIP",
  "You narrate often — Pro's 150 monthly credits ($6) or Studio's 450 ($14) beat stacking packs at $12 per 100 credits",
];

type CostEstimate = {
  chars: number;
  credits: number;
  minutes: number;
  packLabel: string;
  subLabel: string;
};

function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${minutes} minutes`;
  if (rest === 0) return hours === 1 ? "1 hour" : `${hours} hours`;
  return `${hours} hr ${rest} min`;
}

function computeCost(chars: number): CostEstimate {
  const credits = Math.ceil(chars / CHARS_PER_CREDIT);
  const minutes = credits * 10;

  // Greedy pack cost from the contract's two packs: $30 per 300 credits, $12 per 100.
  const packs300 = Math.floor(credits / 300);
  const remainder = credits - packs300 * 300;
  const packs100 = remainder > 0 ? Math.ceil(remainder / 100) : 0;
  const packCost = packs300 * 30 + packs100 * 12;
  const parts: string[] = [];
  if (packs300 > 0) parts.push(`${packs300} × 300-credit pack${packs300 > 1 ? "s" : ""}`);
  if (packs100 > 0) parts.push(`${packs100} × 100-credit pack${packs100 > 1 ? "s" : ""}`);
  const packLabel = `$${packCost} once — ${parts.join(" plus ")}`;

  let subLabel: string;
  if (credits <= PRO_MONTHLY_CREDITS) {
    subLabel = "Pro — $6 a month covers it (150 credits a month)";
  } else if (credits <= STUDIO_MONTHLY_CREDITS) {
    subLabel = "Studio — $14 a month covers it (450 credits a month)";
  } else {
    const months = Math.ceil(credits / STUDIO_MONTHLY_CREDITS);
    subLabel = `Studio — about ${months} months at $14 (450 credits a month)`;
  }

  return { chars, credits, minutes, packLabel, subLabel };
}

export default function AudiobookMakerPricingPage({ route, content, config }: NativeRouteProps) {
  const [charsInput, setCharsInput] = useState("90000");

  const estimate = useMemo<CostEstimate | null>(() => {
    const chars = Number(charsInput.replace(/[^0-9]/g, ""));
    if (!chars || chars <= 0) return null;
    return computeCost(chars);
  }, [charsInput]);

  const sections = content.sections ?? [];
  const modelsSection = sections.find((section) => section.id === "models");
  const estimatorSection = sections.find((section) => section.id === "estimator");
  const freeSection = sections.find((section) => section.id === "free-includes");
  const upgradeSection = sections.find((section) => section.id === "upgrade");
  const faqTitle = sections.find((section) => section.id === "faq")?.title ?? "Audiobook cost questions";
  const table = modelsSection?.table;
  const faq = content.faq ?? [];

  return (
    <>
      <SiteHeader config={config} currentPath={route.path} />
      <main id="main">
        <section className="abm-pricing-hero">
          <h1>{content.h1}</h1>
          <p className="abm-lead">{inline(content.heroText)}</p>
          <div className="abm-hero-actions">
            <a className="ss-primary" href="/">Make an audiobook free</a>
            <a className="ss-secondary" href="/pricing/">Full plan details</a>
          </div>
        </section>

        {modelsSection && table ? (
          <section id="models" className="abm-section">
            <h2>{modelsSection.title}</h2>
            <p className="abm-lead">{inline(modelsSection.body)}</p>
            <div className="abm-tablewrap">
              <table className="abm-table">
                <caption className="abm-visually-hidden-title">{table.caption}</caption>
                <thead>
                  <tr>
                    {table.columns.map((column) => (
                      <th key={column} scope="col">
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {table.rows.map((row) => (
                    <tr key={row.cells.join("|")}>
                      {row.cells.map((cell, index) => (
                        <td key={index}>{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {estimatorSection ? (
          <section id="estimator" className="abm-section">
            <h2>{estimatorSection.title}</h2>
            <p className="abm-lead">{inline(estimatorSection.body)}</p>
            <div className="abm-cost-box">
              <div className="abm-cost-field">
                <label className="ss-field-label" htmlFor="abm-cost-chars">
                  Your book&apos;s length in characters
                </label>
                <span className="ss-field-control">
                  <input
                    id="abm-cost-chars"
                    inputMode="numeric"
                    autoComplete="off"
                    value={charsInput}
                    onChange={(event) => setCharsInput(event.target.value.replace(/[^0-9]/g, ""))}
                  />
                </span>
              </div>
              {estimate ? (
                <dl className="abm-cost-result">
                  <div>
                    <dt>Credits needed</dt>
                    <dd>{estimate.credits.toLocaleString("en-US")} credits</dd>
                  </div>
                  <div>
                    <dt>Finished audio</dt>
                    <dd>about {formatMinutes(estimate.minutes)}</dd>
                  </div>
                  <div>
                    <dt>Free browser lane</dt>
                    <dd>
                      {estimate.chars <= FREE_CHAR_LIMIT
                        ? "$0 — it fits"
                        : `over its ${FREE_CHAR_LIMIT.toLocaleString("en-US")}-character limit`}
                    </dd>
                  </div>
                  <div>
                    <dt>Credit packs (coming soon)</dt>
                    <dd>{estimate.packLabel}</dd>
                  </div>
                  <div>
                    <dt>Monthly plan (coming soon)</dt>
                    <dd>{estimate.subLabel}</dd>
                  </div>
                </dl>
              ) : (
                <p className="abm-cost-note">Type a length above to see the estimate.</p>
              )}
              <p className="abm-cost-note">
                Packs are $12 per 100 credits and $30 per 300. Nothing is on sale yet — the tool is free today.
              </p>
            </div>
          </section>
        ) : null}

        {freeSection ? (
          <Section id={freeSection.id} title={freeSection.title}>
            {freeSection.body}
            <ul className="abm-list">
              {FREE_INCLUDES.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p>
              Want the whole free path walked through end to end? <a href="/how-to-make-an-audiobook/">How to make an audiobook</a> takes a book through this same engine, step by step.
            </p>
          </Section>
        ) : null}

        {upgradeSection ? (
          <Section id={upgradeSection.id} title={upgradeSection.title}>
            {upgradeSection.body}
            <ul className="abm-list">
              {UPGRADE_WHEN.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </Section>
        ) : null}

        {faq.length > 0 ? (
          <section id="faq" className="abm-section">
            <h2>{faqTitle}</h2>
            <Faq
              items={faq.map((item) => ({
                question: item.question,
                answer: item.answer,
              }))}
            />
          </section>
        ) : null}

        <Section id="start" title="Make your audiobook now">
          The whole tool is free, in your browser — open it, add your book, and hear the first chapters today.
          <div className="abm-hero-actions">
            <a className="ss-primary" href="/">Make an audiobook free</a>
          </div>
        </Section>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
