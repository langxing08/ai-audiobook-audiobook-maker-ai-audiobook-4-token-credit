"use client";

// /contact/ — the form IS the first screen: name (optional), email for the
// reply, the message, one send action and a status line. The copy's two
// sections follow below in the copy's order. The site's own Worker keeps
// each message in D1 (POST /api/_site/contact); on failure the draft stays.
import { useState } from "react";

import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { DocSections, inlineLinks } from "./LegalDoc";
import type { NativeRouteProps } from "./registry";

type SendState = "idle" | "sending" | "sent" | "limited" | "error";

export default function ContactPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const [state, setState] = useState<SendState>("idle");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setState("sending");
    try {
      const response = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: String(data.get("name") ?? "").trim(),
          email: String(data.get("email") ?? "").trim(),
          message: String(data.get("message") ?? "").trim(),
        }),
      });
      if (response.ok) {
        setState("sent");
        form.reset();
      } else {
        setState(response.status === 429 ? "limited" : "error");
      }
    } catch {
      setState("error");
    }
  }

  const statusText =
    state === "sending" ? t.contactSending
    : state === "sent" ? t.contactOk
    : state === "limited" ? t.contactRateLimited
    : state === "error" ? t.contactFail
    : "";

  return (
    <>
      <SiteHeader config={config} currentPath={route.path} />
      <main id="main">
        <article className="doc-page">
          <header className="doc-hero">
            <h1>{content.h1}</h1>
            <p className="doc-lead">{inlineLinks(content.heroText)}</p>
          </header>
          <form className="contact-form" data-shipsite-contact onSubmit={submit}>
            <div className="abm-input-col">
              <label className="ss-field-label" htmlFor="contact-name">{t.contactName}</label>
              <input className="ss-field" id="contact-name" name="name" type="text" autoComplete="name" />
            </div>
            <div className="abm-input-col">
              <label className="ss-field-label" htmlFor="contact-email">{t.contactEmail}</label>
              <input className="ss-field" id="contact-email" name="email" type="email" autoComplete="email" required />
            </div>
            <div className="abm-input-col">
              <label className="ss-field-label" htmlFor="contact-message">{t.contactMessage}</label>
              <textarea className="ss-field" id="contact-message" name="message" required minLength={2} />
            </div>
            <button className="ss-btn-primary contact-send" type="submit" aria-busy={state === "sending"} disabled={state === "sending"}>
              {state === "sending" ? t.contactSending : t.contactSend}
            </button>
            <p
              className={state === "sent" ? "contact-status is-ok" : "contact-status"}
              data-shipsite-status
              role="status"
              aria-live="polite"
            >
              {statusText}
            </p>
          </form>
          <DocSections sections={content.sections ?? []} />
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
