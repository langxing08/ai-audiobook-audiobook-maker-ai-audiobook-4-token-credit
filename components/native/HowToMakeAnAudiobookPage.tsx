// /how-to-make-an-audiobook/ — the step-by-step guide: what an audiobook is,
// manuscript preparation, narration, browser rendering, listening checks,
// export, and the six-step recap, closed by the cost questions. The copy is
// the approved content/how-to-make-an-audiobook.json, rendered verbatim in
// the site's own section system; the page's working actions are the free
// browser tool and the pricing page.
import { Fragment } from "react";
import { Section, Faq, inline } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import guide from "@/content/how-to-make-an-audiobook.json";
import type { NativeRouteProps } from "./registry";

const paragraphBreak = /\r?\n(?:[ \t]*\r?\n)+/;
const listItem = /^\d+\.\s/;

// A guide body is blank-line-separated blocks; a block of "1. …" lines is the
// recap's ordered list (inline() keeps its bold lead phrases and links live).
function bodyBlocks(text: string) {
  return text
    .split(paragraphBreak)
    .filter((block) => block.trim())
    .map((block, index) => {
      const lines = block.split(/\r?\n/).filter((line) => line.trim());
      if (lines.length > 1 && lines.every((line) => listItem.test(line))) {
        return (
          <ol key={index}>
            {lines.map((line, i) => (
              <li key={i}>{inline(line.replace(listItem, ""))}</li>
            ))}
          </ol>
        );
      }
      return <p key={index}>{inline(block)}</p>;
    });
}

type GuideItem = { title: string; body: string };
type GuideSection = { id: string; title: string; body: string; items?: GuideItem[] };

export default function HowToMakeAnAudiobookPage({ route, config }: NativeRouteProps) {
  const sections = guide.sections as GuideSection[];
  const faq = guide.faq;
  return (
    <div className="page">
      <SiteHeader config={config} currentPath={route.path} />
      <main id="main">
        <section className="abm-pricing-hero">
          <h1>{guide.h1}</h1>
          <p className="abm-lead">{inline(guide.heroText)}</p>
          <div className="abm-hero-actions">
            {guide.ctas.map((cta) => (
              <a
                key={cta.href}
                href={cta.href}
                className={cta.primary ? "ss-primary" : "ss-secondary"}
              >
                {cta.label}
              </a>
            ))}
          </div>
        </section>

        {sections.map((section) => (
          <Section key={section.id} id={section.id} title={section.title}>
            {bodyBlocks(section.body)}
            {section.items?.map((item) => (
              <Fragment key={item.title}>
                <h3>{item.title}</h3>
                {bodyBlocks(item.body)}
              </Fragment>
            ))}
          </Section>
        ))}

        {faq.length ? (
          <Section id="faq" title="Questions people ask">
            <Faq
              items={faq.map((entry) => ({
                question: entry.question,
                answer: entry.answer,
              }))}
            />
          </Section>
        ) : null}
        <p>
          Have your manuscript as plain text? The{" "}
          <a href="/text-to-audiobook/">text to audiobook maker</a> turns pasted
          text into a chaptered audiobook in your browser, free and without
          sign-up.
        </p>
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
