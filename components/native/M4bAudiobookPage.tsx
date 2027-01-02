// /m4b-audiobook/ — the format guide behind the "m4b audiobook" search
// intent: what the M4B container is, how it differs from MP3 (chapters,
// bookmarks, cover art), when the format is worth choosing, and the site's
// free four-step conversion flow. The copy is the approved
// content/m4b-audiobook.json, rendered verbatim in the site's own section
// system; the page's working actions are the free browser tool and the
// sibling guide and pricing pages.
import { Fragment } from "react";
import { Section, Faq, inline } from "@/components/Layout";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import guide from "@/content/m4b-audiobook.json";
import type { NativeRouteProps } from "./registry";

const paragraphBreak = /\r?\n(?:[ \t]*\r?\n)+/;
const orderedItem = /^\d+\.\s/;
const bulletItem = /^-\s/;

// A guide body is blank-line-separated blocks; a block of "1. …" lines is an
// ordered list and a block of "- …" lines an unordered one (inline() keeps
// its bold lead phrases and links live).
function bodyBlocks(text: string) {
  return text
    .split(paragraphBreak)
    .filter((block) => block.trim())
    .map((block, index) => {
      const lines = block.split(/\r?\n/).filter((line) => line.trim());
      if (lines.length > 1 && lines.every((line) => orderedItem.test(line))) {
        return (
          <ol key={index}>
            {lines.map((line, i) => (
              <li key={i}>{inline(line.replace(orderedItem, ""))}</li>
            ))}
          </ol>
        );
      }
      if (lines.length > 1 && lines.every((line) => bulletItem.test(line))) {
        return (
          <ul key={index}>
            {lines.map((line, i) => (
              <li key={i}>{inline(line.replace(bulletItem, ""))}</li>
            ))}
          </ul>
        );
      }
      return <p key={index}>{inline(block)}</p>;
    });
}

type Cta = { label: string; href: string; primary?: boolean };
type GuideItem = { title: string; body: string };
type GuideSection = { id: string; title: string; body: string; items?: GuideItem[] };

export default function M4bAudiobookPage({ route, config }: NativeRouteProps) {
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
            {(guide.ctas as Cta[]).map((cta) => (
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
          Starting from plain text instead of a file? The{" "}
          <a href="/text-to-audiobook/">text to audiobook maker</a> builds a
          chaptered audiobook from pasted text in your browser, free and
          without sign-up.
        </p>
      </main>
      <SiteFooter config={config} />
    </div>
  );
}
