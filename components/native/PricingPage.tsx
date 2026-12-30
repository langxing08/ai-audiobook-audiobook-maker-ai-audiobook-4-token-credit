"use client";
// /pricing/ — what the free browser lane gives, and what the cloud lane will
// cost when accounts arrive. The site launches free-first: nothing is on sale
// yet, so the paid tiers carry their contract figures and a "Coming soon"
// state while the free tier carries the page's one working action.
import { useState } from "react";
import { Section, Faq, inline } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import type { NativeRouteProps } from "./registry";

type SubTier = {
  id: string;
  label: string;
  big: string; // the figure the column shows large for this row
  bigUnit: string;
  billed: string;
  save?: string;
  credits: string;
  perCredit: string;
};

const SUB_MONTHLY: SubTier[] = [
  {
    id: "pro",
    label: "Pro",
    big: "$6",
    bigUnit: "a month",
    billed: "$6 billed monthly",
    credits: "150 credits a month",
    perCredit: "$0.04 per credit",
  },
  {
    id: "studio",
    label: "Studio",
    big: "$14",
    bigUnit: "a month",
    billed: "$14 billed monthly",
    credits: "450 credits a month",
    perCredit: "$0.031 per credit",
  },
];

const SUB_YEARLY: SubTier[] = [
  {
    id: "pro-annual",
    label: "Pro yearly",
    big: "$3.75",
    bigUnit: "a month",
    billed: "$45 billed yearly",
    save: "Save 37.5%",
    credits: "150 credits a month",
    perCredit: "$0.025 per credit",
  },
  {
    id: "studio-annual",
    label: "Studio yearly",
    big: "$10.75",
    bigUnit: "a month",
    billed: "$129 billed yearly",
    save: "Save 23.2%",
    credits: "450 credits a month",
    perCredit: "$0.024 per credit",
  },
];

const PACKS = [
  {
    id: "pack-100",
    label: "100 credits",
    big: "$12",
    bigUnit: "one-time",
    billed: "$12, once",
    credits: "100 credits, never expire",
    perCredit: "$0.12 per credit",
  },
  {
    id: "pack-300",
    label: "300 credits",
    big: "$30",
    bigUnit: "one-time",
    billed: "$30, once",
    credits: "300 credits, never expire",
    perCredit: "$0.10 per credit",
  },
];

export default function PricingPage({ route, content, config }: NativeRouteProps) {
  const [period, setPeriod] = useState<"month" | "year">("month");
  const [subId, setSubId] = useState("pro");
  const [packId, setPackId] = useState("pack-100");

  const rows = period === "month" ? SUB_MONTHLY : SUB_YEARLY;
  // A switch of period keeps the same plan (Pro stays Pro), at its other cadence.
  const counterpart = (id: string) =>
    id.startsWith("studio") ? (period === "month" ? "studio" : "studio-annual") : period === "month" ? "pro" : "pro-annual";
  const sub = rows.find((tier) => tier.id === subId) ?? rows[0];
  const pack = PACKS.find((tier) => tier.id === packId) ?? PACKS[0];
  const sections = content.sections ?? [];
  const plansSection = sections.find((section) => section.id === "plans");
  const comparisonSection = sections.find((section) => section.id === "comparison");
  const table = comparisonSection?.table;
  const otherSections = sections.filter((section) => !["plans", "comparison", "faq"].includes(section.id));
  const faq = content.faq ?? [];
  const ctas = content.ctas ?? [];

  return (
    <>
      <SiteHeader config={config} currentPath={route.path} />
      <main id="main">
        <section className="abm-pricing-hero">
          <h1>{content.h1}</h1>
          <p className="abm-lead">{inline(content.heroText)}</p>
          {ctas.length > 0 ? (
            <div className="abm-hero-actions">
              <a className="ss-primary" href={ctas[0]?.href ?? "/"}>{ctas[0]?.label}</a>
              {ctas[1] ? (
                <a className="ss-secondary" href={ctas[1].href}>{ctas[1].label}</a>
              ) : null}
            </div>
          ) : null}
        </section>

        {plansSection ? (
          <section id="plans" className="abm-plans">
            <h2 className="abm-visually-hidden-title">{plansSection.title}</h2>
            <p className="abm-plans-lead">{inline(plansSection.body)}</p>
            <div className="abm-tier-grid">
              {/* Free — the lane that exists today */}
              <div className="abm-card abm-card-free">
                <h3>Free</h3>
                <p className="abm-card-sub">everything in your browser</p>
                <p className="abm-big">
                  $0<span className="abm-big-unit"> forever</span>
                </p>
                <ul className="abm-list">
                  <li>Whole-book conversion, no sign-up</li>
                  <li>Books up to 20 MB or 300,000 characters</li>
                  <li>Voice previews and speed control</li>
                  <li>MP3 download plus a chapter ZIP</li>
                  <li>The file never leaves your device</li>
                </ul>
                <a className="ss-primary abm-card-action" href="/">
                  Start converting free
                </a>
                <p className="abm-card-note">No account, no credits, no card.</p>
              </div>

              {/* Cloud subscription — contract figures, on sale when accounts arrive */}
              <div className="abm-card abm-card-cloud">
                <div className="abm-card-head">
                  <h3>Cloud credits — monthly</h3>
                  <span className="abm-soon">Coming soon</span>
                </div>
                <div className="abm-toggle" role="group" aria-label="Billing period">
                  <button
                    type="button"
                    className={period === "month" ? "is-on" : ""}
                    aria-pressed={period === "month"}
                    onClick={() => {
                      setPeriod("month");
                      setSubId(counterpart(subId));
                    }}
                  >
                    Monthly
                  </button>
                  <button
                    type="button"
                    className={period === "year" ? "is-on" : ""}
                    aria-pressed={period === "year"}
                    onClick={() => {
                      setPeriod("year");
                      setSubId(counterpart(subId));
                    }}
                  >
                    Yearly — save up to 37.5%
                  </button>
                </div>
                <div className="abm-rows" role="radiogroup" aria-label="Cloud plan">
                  {rows.map((tier) => (
                    <label key={tier.id} className={"abm-row" + (tier.id === subId ? " is-picked" : "")}>
                      <input
                        type="radio"
                        name="abm-sub-tier"
                        value={tier.id}
                        checked={tier.id === subId}
                        onChange={() => setSubId(tier.id)}
                      />
                      <span className="abm-row-name">
                        {tier.label.replace(/ (yearly|monthly)$/, "")}
                        {tier.id === "pro" || tier.id === "pro-annual" ? (
                          <em className="abm-tag">Best value</em>
                        ) : null}
                        {period === "year" && tier.label.endsWith("yearly") ? (
                          <span className="abm-row-period">per year</span>
                        ) : null}
                      </span>
                      <span className="abm-row-price">
                        {period === "year" ? tier.billed.replace(" billed yearly", "") : tier.big}
                        <span className="abm-row-unit">/{period === "year" ? "yr" : "mo"}</span>
                      </span>
                      {tier.save ? <span className="abm-save">{tier.save}</span> : null}
                    </label>
                  ))}
                </div>
                <p className="abm-big">
                  {sub.big}
                  <span className="abm-big-unit"> {sub.bigUnit}</span>
                </p>
                <p className="abm-big-sub">{sub.credits}</p>
                <p className="abm-big-sub">{sub.perCredit}</p>
                <p className="abm-card-note">
                  {sub.save ? `${sub.save} versus monthly. ` : ""}
                  {sub.billed}. 1 credit = 10,000 characters, about 10 minutes of audio. Premium cloud voices, one
                  chaptered M4B per book.
                </p>
              </div>

              {/* One-time packs */}
              <div className="abm-card">
                <div className="abm-card-head">
                  <h3>One-time packs</h3>
                  <span className="abm-soon">Coming soon</span>
                </div>
                <div className="abm-rows" role="radiogroup" aria-label="Credit pack">
                  {PACKS.map((tier) => (
                    <label key={tier.id} className={"abm-row" + (tier.id === packId ? " is-picked" : "")}>
                      <input
                        type="radio"
                        name="abm-pack-tier"
                        value={tier.id}
                        checked={tier.id === packId}
                        onChange={() => setPackId(tier.id)}
                      />
                      <span className="abm-row-name">{tier.label}</span>
                      <span className="abm-row-price">{tier.big}</span>
                    </label>
                  ))}
                </div>
                <p className="abm-big">
                  {pack.big}
                  <span className="abm-big-unit"> {pack.bigUnit}</span>
                </p>
                <p className="abm-big-sub">{pack.credits}</p>
                <p className="abm-big-sub">{pack.perCredit}</p>
                <p className="abm-card-note">The same premium voices and M4B packaging as the monthly plans.</p>
              </div>
            </div>
            <p className="abm-sale-note">
              Cloud plans and packs open when accounts arrive. Until then the whole tool is free, in your browser.
            </p>
          </section>
        ) : null}

        {comparisonSection && table ? (
          <section id="comparison" className="abm-section">
            <h2>{comparisonSection.title}</h2>
            <p className="abm-lead">{inline(comparisonSection.body)}</p>
            <div className="abm-tablewrap">
              <table className="abm-table">
                <caption className="abm-visually-hidden-title">{table.caption}</caption>
                <thead>
                  <tr>
                    {table.columns.map((column, index) => (
                      <th key={column} scope="col" className={index === 2 ? "abm-tint" : ""}>
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {table.rows.map((row) => (
                    <tr key={row.cells.join("|")}>
                      {row.cells.map((cell, index) => (
                        <td key={index} className={index === 2 ? "abm-tint" : ""}>
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {otherSections.map((section) => (
          <Section key={section.id} id={section.id} title={section.title}>
            {section.body}
          </Section>
        ))}

        {faq.length > 0 ? (
          <section id="faq" className="abm-section">
            <h2>{sections.find((section) => section.id === "faq")?.title ?? "Billing questions"}</h2>
            <Faq
              items={faq.map((item) => ({
                question: item.question,
                answer: item.answer,
              }))}
            />
          </section>
        ) : null}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
