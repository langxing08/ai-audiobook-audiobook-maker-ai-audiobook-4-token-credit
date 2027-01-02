// /pdf-to-audiobook/ — the tool-variant landing page: the same browser
// audiobook engine preset to PDF input, wrapped in the approved copy in
// content/pdf-to-audiobook.json. The tool first (hero), then the page's
// sections in the content file's own order, the FAQ, and the closing section
// that links back to the tool, the guide and the cost page. Free-first rules
// hold: no sign-in, no checkout control anywhere on the page.
import { Fragment } from "react";
import { HeroTool, Section, Closing, Faq, inline } from "@/components/Layout";
import { uiStringsFor } from "@/lib/ui-strings";
import AudiobookTool from "./AudiobookTool";
import FunnelSteps from "@/components/site/FunnelSteps";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import page from "@/content/pdf-to-audiobook.json";
import type { NativeRouteProps } from "./registry";

const paragraphBreak = /\r?\n(?:[ \t]*\r?\n)+/;

function bodyBlocks(text: string) {
  return text
    .split(paragraphBreak)
    .filter((block) => block.trim())
    .map((block, index) => (
      <p key={index}>{inline(block)}</p>
    ));
}

type Item = { title: string; body: string };
type PageSection = { id: string; title: string; body: string; items?: Item[] };

export default function PdfToAudiobookPage({ route, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language ?? "en");
  const sections = (page.sections ?? []) as PageSection[];
  const toolSection = sections.find((section) => section.id === "tool");
  const intro = [page.heroText, toolSection?.body].filter(Boolean).join("\n\n");
  const faq = page.faq ?? [];
  const ctas = page.ctas ?? [];
  // The approved copy keeps the FAQ in its own array beside the sections. It
  // renders at a "faq" section when the file declares one; this file does not,
  // so the FAQ is placed just before the closing section: tool first, then
  // the sections in content order, the FAQ, the closing.
  const hasFaqSection = sections.some((section) => section.id === "faq");
  const faqBlock = faq.length ? (
    <Section id="faq" title="Frequently asked questions">
      <Faq
        items={faq.map((item) => ({
          question: item.question,
          answer: item.answer,
        }))}
      />
    </Section>
  ) : null;

  return (
    <>
      <SiteHeader config={config} currentPath={route.path} />
      <FunnelSteps surface="tool" />
      <main id="main">
        <HeroTool id="tool" title={page.h1} intro={intro}>
          <AudiobookTool strings={t} preset="pdf" />
        </HeroTool>

        {sections
          .filter((section) => section.id !== "tool")
          .map((section) => {
            if (section.id === "start") {
              const closing = (
                <Closing
                  id={section.id}
                  title={section.title}
                  line={section.body}
                  action={
                    <span className="ss-closing-actions">
                      <a className="ss-primary" href={ctas[0]?.href ?? "#tool"}>
                        {ctas[0]?.label ?? t.build}
                      </a>
                      {ctas.slice(1).map((cta) => (
                        <a key={cta.href} className="ss-secondary" href={cta.href}>
                          {cta.label}
                        </a>
                      ))}
                      <a className="ss-secondary" href="/text-to-audiobook/">
                        Text to Audiobook Maker
                      </a>
                    </span>
                  }
                />
              );
              return !hasFaqSection && faqBlock ? (
                <Fragment key={section.id}>
                  {faqBlock}
                  {closing}
                </Fragment>
              ) : (
                closing
              );
            }
            if (section.id === "faq") {
              return (
                <Section key={section.id} id={section.id} title={section.title}>
                  <Faq
                    items={faq.map((item) => ({
                      question: item.question,
                      answer: item.answer,
                    }))}
                  />
                </Section>
              );
            }
            return (
              <Section key={section.id} id={section.id} title={section.title}>
                {bodyBlocks(section.body)}
                {section.items?.map((item) => (
                  <Fragment key={item.title}>
                    <h3>{item.title}</h3>
                    {bodyBlocks(item.body)}
                  </Fragment>
                ))}
              </Section>
            );
          })}
        {!hasFaqSection && faqBlock && !sections.some((section) => section.id === "start") ? faqBlock : null}
        <p className="ss-updated">
          Last updated{" "}
          <time dateTime={route.lastModified ?? "2027-01-01"}>
            {new Date(`${route.lastModified ?? "2027-01-01"}T00:00:00Z`).toLocaleDateString("en-GB", {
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
