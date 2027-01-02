// The home page: the tool first, nothing above it but the H1, the approved copy
// below in the content file's own order (tool → how-it-works → faq → start, so
// the page ends on the closing section with its link back to the tool).
import { HeroTool, Section, Closing, Faq, inline } from "@/components/Layout";
import { uiStringsFor } from "@/lib/ui-strings";
import AudiobookTool from "./AudiobookTool";
import FunnelSteps from "@/components/site/FunnelSteps";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import type { NativeRouteProps } from "./registry";

// The how-it-works figure: the plan's chapter-spine motif, drawn in code in
// the site's palette (public/images/chapter-spines.png), shown beside the
// steps so the long read has something to land on.
const spinesFigure = (
  <figure className="home-media">
    {/* Derived AVIF/WebP copies (public/images/derived, generated from the
        PNG) serve the picture at the size the aside shows; the PNG stays the
        fallback. Eager + high priority: it is the landing element beside the
        page's steps. */}
    <picture>
      <source
        type="image/avif"
        srcSet="/images/derived/chapter-spines.w480.avif 480w, /images/derived/chapter-spines.w960.avif 960w"
        sizes="(min-width: 800px) 340px, 92vw"
      />
      <source
        type="image/webp"
        srcSet="/images/derived/chapter-spines.w480.webp 480w, /images/derived/chapter-spines.w960.webp 960w"
        sizes="(min-width: 800px) 340px, 92vw"
      />
      <img
        src="/images/chapter-spines.png"
        alt="Illustration of a book parsed into chapters, drawn as book spines on a shelf — one spine per chapter, its width the time it takes to narrate"
        width={1400}
        height={760}
        loading="eager"
        fetchPriority="high"
      />
    </picture>
    <figcaption>An illustration of the tool's chapter list: one spine per chapter, its width the time it takes to narrate.</figcaption>
  </figure>
);

// The pipeline as one code-drawn figure: a landing element for the long read
// after the "Preview the voice" step, drawn in the site's palette.
const pipelineFigure = (
  <figure className="home-flow" aria-label="How a book becomes an audiobook here">
    <div className="home-flow-row">
      <span className="home-flow-step">
        <strong>Your book</strong>
        <small>EPUB, PDF or pasted text</small>
      </span>
      <span className="home-flow-arrow" aria-hidden="true">→</span>
      <span className="home-flow-step">
        <strong>Chapters parsed</strong>
        <small>on your device, nothing uploaded</small>
      </span>
      <span className="home-flow-arrow" aria-hidden="true">→</span>
      <span className="home-flow-step">
        <strong>Voice rendered</strong>
        <small>Kokoro, in your browser</small>
      </span>
      <span className="home-flow-arrow" aria-hidden="true">→</span>
      <span className="home-flow-step">
        <strong>Audio out</strong>
        <small>full MP3 plus a chapter ZIP</small>
      </span>
    </div>
    <figcaption>The whole pipeline in one line: no account, no upload, no cloud call on the free path.</figcaption>
  </figure>
);

export default function HomePage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language ?? "en");
  const sections = content.sections ?? [];
  const toolSection = sections.find((section) => section.id === "tool");
  // The hero's intro is the page description plus the tool section's own
  // instructions ("Add your manuscript above…"), both under the tool.
  const intro = [content.heroText, toolSection?.body].filter(Boolean).join("\n\n");
  const faq = content.faq ?? [];
  const ctas = content.ctas ?? [];

  return (
    <>
      <SiteHeader config={config} currentPath={route.path} />
      <FunnelSteps surface="tool" />
      <main id="main">
        <HeroTool id="tool" title={content.h1} intro={intro}>
          <AudiobookTool strings={t} />
        </HeroTool>

        {sections
          .filter((section) => section.id !== "tool")
          .map((section) => {
            if (section.id === "how-it-works") {
              return (
                <Section key={section.id} id={section.id} title={section.title} aside={spinesFigure}>
                  <ol className="home-steps">
                    {((section.steps ?? section.items) ?? []).map((item) => (
                      <li key={item.title}>
                        <p className="home-step-head">{item.title}</p>
                        <p>{inline(item.body)}</p>
                      </li>
                    ))}
                  </ol>
                  {pipelineFigure}
                </Section>
              );
            }
            if (section.id === "start") {
              return (
                <Closing
                  key={section.id}
                  id={section.id}
                  title={section.title}
                  line={section.body}
                  action={
                    <span className="ss-closing-actions">
                      <a className="ss-primary" href="#tool">
                        {ctas[0]?.label ?? t.build}
                      </a>
                      {ctas[1] ? (
                        <a className="ss-secondary" href={ctas[1].href}>
                          {ctas[1].label}
                        </a>
                      ) : null}
                      <a className="ss-secondary" href="/text-to-audiobook/">
                        Text to Audiobook Maker
                      </a>
                    </span>
                  }
                />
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
                {section.body}
              </Section>
            );
          })}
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
