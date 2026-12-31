// Shared document body for the legal pages (privacy, terms, cookies,
// refunds). These pages are not composed designs: the approved copy is a
// document, so it renders as a document — one reading column, sections in
// the copy's order, inline links as written. Each route keeps its own page
// component; only this body is shared.
import type { ReactNode } from "react";

import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import type { NativeRouteProps } from "./registry";

type DocItem = { title: string; body: string; points?: readonly string[] };
type DocSection = { id: string; title: string; body?: string; items?: DocItem[] };

/** Render the copy's inline `[text](href)` links. */
export function inlineLinks(text: string): ReactNode[] {
  return text.split(/(\[[^\]]+\]\([^)]+\))/g).map((part, index) => {
    const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (link) return <a key={index} href={link[2]}>{link[1]}</a>;
    return part;
  });
}

export function DocSections({ sections }: { sections: readonly DocSection[] }) {
  return (
    <>
      {sections.map((section) => (
        <section key={section.id} id={section.id} className="doc-section">
          <h2>{section.title}</h2>
          {section.body ? <p className="prose">{inlineLinks(section.body)}</p> : null}
          {section.items && section.items.length > 0 ? (
            <ul className="doc-items">
              {section.items.map((item) => (
                <li key={item.title}>
                  <h3>{item.title}</h3>
                  <p className="prose">{inlineLinks(item.body)}</p>
                  {item.points && item.points.length > 0 ? (
                    <ul className="doc-item-points">
                      {item.points.map((point, index) => (
                        <li key={index}>{inlineLinks(point)}</li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ))}
    </>
  );
}

export default function LegalDoc({ route, content, config }: NativeRouteProps) {
  const ctas = content.ctas ?? [];
  const sections = content.sections ?? [];
  return (
    <>
      <SiteHeader config={config} currentPath={route.path} />
      <main id="main">
        <article className="doc-page">
          <header className="doc-hero">
            <h1>{content.h1}</h1>
            <p className="doc-lead">{inlineLinks(content.heroText)}</p>
            {ctas.length > 0 ? (
              <p className="doc-actions">
                {ctas.map((cta) => (
                  <a key={cta.href} className={cta.primary ? "ss-primary" : "ss-secondary"} href={cta.href}>
                    {cta.label}
                  </a>
                ))}
              </p>
            ) : null}
          </header>
          <DocSections sections={sections} />
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
