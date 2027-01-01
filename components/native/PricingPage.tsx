"use client";
// /pricing/ — what the free browser lane gives, and what the cloud lane will
// cost when accounts arrive. The site launches free-first: nothing is on sale
// yet, so the paid tiers carry their contract figures and a "Coming soon"
// state while the free tier carries the page's one working action.
import { useState } from "react";
import { Section, Faq, inline } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { track } from "@/lib/shipsite-events";
import FunnelSteps from "@/components/site/FunnelSteps";
import PricingSample from "./PricingSample";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";

type CloudPlan = {
  id: string;
  label: string;
  monthly: string; // the contract's monthly price
  yearly: string; // the contract's yearly price, shown beside the monthly one
  credits: string;
  best?: boolean;
};

// Exactly the plans the approved pricing contract sells, by name, price and period.
const CLOUD_PLANS: CloudPlan[] = [
  {
    id: "pro",
    label: "Pro",
    monthly: "$6 a month",
    yearly: "$45 a year, billed yearly",
    credits: "150 credits a month",
    best: true,
  },
  {
    id: "studio",
    label: "Studio",
    monthly: "$14 a month",
    yearly: "$129 a year, billed yearly",
    credits: "450 credits a month",
  },
];

const PACKS = [
  {
    id: "pack-100",
    label: "100 credits",
    price: "$12 once",
    credits: "100 credits, never expire",
  },
  {
    id: "pack-300",
    label: "300 credits",
    price: "$30 once",
    credits: "300 credits, never expire",
  },
];

export default function PricingPage({ route, content, config }: NativeRouteProps) {
  const [subId, setSubId] = useState("pro");
  const [packId, setPackId] = useState("pack-100");

  const sub = CLOUD_PLANS.find((tier) => tier.id === subId) ?? CLOUD_PLANS[0];
  const pack = PACKS.find((tier) => tier.id === packId) ?? PACKS[0];
  const sections = content.sections ?? [];
  const plansSection = sections.find((section) => section.id === "plans");
  const sampleSection = sections.find((section) => section.id === "sample");
  const comparisonSection = sections.find((section) => section.id === "comparison");
  const table = comparisonSection?.table;
  const otherSections = sections.filter((section) => !["plans", "comparison", "faq", "sample"].includes(section.id));
  const faq = content.faq ?? [];
  const ctas = content.ctas ?? [];

  return (
    <>
      <SiteHeader config={config} currentPath={route.path} />
      <FunnelSteps surface="pricing" />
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

        {sampleSection ? (
          <section id="sample" className="abm-section abm-section-sample">
            <h2>{sampleSection.title}</h2>
            <p className="abm-lead">{inline(sampleSection.body)}</p>
            <PricingSample strings={uiStringsFor(config.language ?? "en")} />
          </section>
        ) : null}

        {plansSection ? (
          <section id="plans" className="abm-plans">
            <h2 className="abm-visually-hidden-title">{plansSection.title}</h2>
            <p className="abm-plans-lead">{inline(plansSection.body)}</p>
            <div className="abm-tier-grid">
              {/* Free — the lane that exists today */}
              <div className="abm-card abm-card-free">
                <h3>Free</h3>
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
                <p className="abm-card-note">No account, no credits, no card — it all runs in your browser.</p>
              </div>

              {/* Cloud subscription — contract figures, on sale when accounts arrive */}
              <div className="abm-card abm-card-cloud" data-shipsite-paywall data-shipsite-moment="page" data-shipsite-offer={subId}>
                <div className="abm-card-head">
                  <h3>Cloud plans</h3>
                  <span className="abm-soon">Coming soon</span>
                </div>
                <div className="abm-rows" role="radiogroup" aria-label="Cloud plan">
                  {CLOUD_PLANS.map((tier) => (
                    <label key={tier.id} className={"abm-row" + (tier.id === subId ? " is-picked" : "")}>
                      <input
                        type="radio"
                        name="abm-sub-tier"
                        value={tier.id}
                        checked={tier.id === subId}
                        onChange={() => {
                          setSubId(tier.id);
                          track("buy_clicked", { where: "pricing", offer_id: tier.id });
                        }}
                      />
                      <span className="abm-row-name">
                        {tier.label}
                        {tier.best ? <em className="abm-tag">Best value</em> : null}
                      </span>
                      <span className="abm-row-price">
                        {tier.monthly} · {tier.yearly}
                      </span>
                    </label>
                  ))}
                </div>
                <p className="abm-big">
                  {sub.monthly.replace(" a month", "")}
                  <span className="abm-big-unit"> a month</span>
                </p>
                <p className="abm-big-sub">{sub.yearly}</p>
                <p className="abm-big-sub">{sub.credits}</p>
                <p className="abm-card-note">
                  For books that outgrow the free tier; the FAQ below spells out what one credit covers.
                </p>
              </div>

              {/* One-time packs */}
              <div className="abm-card" data-shipsite-paywall data-shipsite-moment="page" data-shipsite-offer="pack-100">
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
                        onChange={() => {
                          setPackId(tier.id);
                          track("buy_clicked", { where: "pricing", offer_id: tier.id });
                        }}
                      />
                      <span className="abm-row-name">{tier.label}</span>
                      <span className="abm-row-price">{tier.price}</span>
                    </label>
                  ))}
                </div>
                <p className="abm-big">
                  {pack.price.replace(" once", "")}
                  <span className="abm-big-unit"> once</span>
                </p>
                <p className="abm-big-sub">{pack.credits}</p>
                <p className="abm-card-note">Bought once — no subscription, no renewal.</p>
              </div>
            </div>
            <p className="abm-sale-note">
              Cloud plans and packs open when accounts arrive. Until then the whole tool is free, in your browser.
            </p>
            <p className="abm-card-note">
              Planning a book? See <a href="/audiobook-maker-pricing-how-much/">how much it costs to turn a book into an audiobook</a> — credits, minutes, and where the free lane already covers you.
            </p>
          </section>
        ) : null}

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

        <p className="ss-updated">
          Last updated{" "}
          <time dateTime={route.lastModified ?? "2026-12-30"}>
            {new Date(`${route.lastModified ?? "2026-12-30"}T00:00:00Z`).toLocaleDateString("en-GB", {
              day: "numeric",
              month: "long",
              year: "numeric",
              timeZone: "UTC",
            })}
          </time>
        </p>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
