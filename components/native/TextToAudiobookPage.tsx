"use client";

// /text-to-audiobook/ — the tool-variant landing page: the same browser
// audiobook engine preset to pasted text, wrapped in the approved copy in
// content/text-to-audiobook.json. The tool first (hero): a paste box, a
// chapter shelf that fills as the text is split, a short voice preview and a
// build-and-download panel, driven directly by the shared engine
// (./audiobook/engine.ts) and chapter splitter (./audiobook/parse.ts) behind
// the site's other tool pages. Free-first rules hold: no sign-in, no
// checkout control anywhere on the page. The whole file is one client island
// so the paste-preview-build loop works without a second module.
import { Fragment, useEffect, useRef, useState } from "react";
import { HeroTool, Section, Closing, Faq, inline } from "@/components/Layout";
import { uiStringsFor } from "@/lib/ui-strings";
import FunnelSteps from "@/components/site/FunnelSteps";
import { SiteHeader, SiteFooter } from "@/components/site/SiteChrome";
import { blobOf, buildZip, loadEngine, renderPreview, synthesize, EngineError } from "./audiobook/engine";
import type { ChapterResult, LoadProgress } from "./audiobook/engine";
import { BookParseError, MAX_RENDER_CHARS, chaptersFromText } from "./audiobook/parse";
import type { Chapter } from "./audiobook/parse";
import page from "@/content/text-to-audiobook.json";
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
type Cta = { label: string; href: string };

// Genuine Kokoro-82M v1.0 voice ids — the model the shared engine runs — so
// every option here is one the engine can actually load.
const VOICES: { id: string; label: string }[] = [
  { id: "af_heart", label: "Heart — US English, female" },
  { id: "af_bella", label: "Bella — US English, female" },
  { id: "af_nicole", label: "Nicole — US English, female" },
  { id: "am_adam", label: "Adam — US English, male" },
  { id: "am_michael", label: "Michael — US English, male" },
  { id: "bf_emma", label: "Emma — UK English, female" },
  { id: "bm_george", label: "George — UK English, male" },
];
const SPEEDS = [0.8, 1, 1.2];

// A related-tools paragraph the content file does not carry: the change asks
// this page to link its sibling tool pages directly. Same inline-link style
// as the approved copy; only existing paths are named.
const RELATED: PageSection = {
  id: "related",
  title: "Other ways to make an audiobook",
  body:
    "The same browser tool takes more than pasted text: hand it an [EPUB](/epub-to-audiobook/) or a [PDF](/pdf-to-audiobook/) and it reads the files directly, the [M4B audiobook guide](/m4b-audiobook/) explains the chaptered packaging players skip through natively, and the [full guide](/how-to-make-an-audiobook/) walks the whole process from manuscript to finished files.",
};

function fileSafe(title: string, index: number): string {
  const clean = title
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 40)
    .toLowerCase();
  return `chapter-${String(index + 1).padStart(2, "0")}${clean ? `-${clean}` : ""}.mp3`;
}

function joinMp3(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** A plain-word estimate (about 150 narrated words a minute), marked as one. */
function listenEstimate(text: string): string {
  const words = text.split(/\s+/).filter(Boolean).length;
  return `~${Math.max(1, Math.round(words / 150))} min`;
}

function friendlyError(e: unknown): string {
  if (e instanceof BookParseError) {
    return e.code === "too_long"
      ? "That draft is longer than one free pass (about 300,000 characters). Paste it in parts and render them one at a time."
      : "That text could not be read as chapters. Paste a little more and try again.";
  }
  if (e instanceof EngineError) return `The voice engine hit a problem: ${e.message}`;
  return "Something went wrong while building the audio. Try again.";
}

type PreviewState = {
  status: "idle" | "loading" | "ready" | "error";
  percent: number;
  url: string | null;
  message: string | null;
};
type BuildState = {
  status: "idle" | "loading" | "rendering" | "done" | "stopped" | "error";
  percent: number;
  message: string | null;
};
type Downloads = { mp3: string; zip: string; zipFiles: number } | null;

export default function TextToAudiobookPage({ route, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language ?? "en");
  const sections = ((page.sections ?? []) as PageSection[]).flatMap((section) =>
    section.id === "formats" ? [section, RELATED] : [section],
  );
  const toolSection = sections.find((section) => section.id === "tool");
  const intro = [page.heroText, toolSection?.body].filter(Boolean).join("\n\n");
  const faq = page.faq ?? [];
  const ctas = (page.ctas ?? []) as Cta[];
  // The approved copy keeps the FAQ in its own array beside the sections and
  // declares no "faq" section, so it renders just before the closing section:
  // tool first, then the sections in content order, the FAQ, the closing.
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

  const [text, setText] = useState("");
  const [chapters, setChapters] = useState<Chapter[] | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [voice, setVoice] = useState(VOICES[0].id);
  const [speed, setSpeed] = useState(1);
  const [preview, setPreview] = useState<PreviewState>({ status: "idle", percent: 0, url: null, message: null });
  const [build, setBuild] = useState<BuildState>({ status: "idle", percent: 0, message: null });
  const [downloads, setDownloads] = useState<Downloads>(null);
  const stopRef = useRef(false);
  const urlsRef = useRef<string[]>([]);

  function releaseUrls() {
    for (const url of urlsRef.current) URL.revokeObjectURL(url);
    urlsRef.current.length = 0;
  }

  // Revoke every blob URL this visit created when the page goes away.
  useEffect(() => {
    const urls = urlsRef.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, []);

  // The chapter shelf fills as the visitor types: the same splitter the file
  // uploads run, debounced so long drafts do not parse on every keystroke.
  useEffect(() => {
    if (!text.trim()) {
      setChapters(null);
      setParseError(null);
      return;
    }
    const timer = setTimeout(() => {
      try {
        setChapters(chaptersFromText(text));
        setParseError(null);
      } catch (e) {
        setChapters(null);
        setParseError(friendlyError(e));
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [text]);

  async function startPreview() {
    if (!chapters?.length || preview.status === "loading") return;
    if (preview.url) URL.revokeObjectURL(preview.url);
    setPreview({ status: "loading", percent: 0, url: null, message: null });
    try {
      const tts = await loadEngine((p: LoadProgress) =>
        setPreview((s) => (s.status === "loading" ? { ...s, percent: p.percent } : s)),
      );
      const { mp3 } = await renderPreview(tts, chapters[0].text.slice(0, 600), voice, speed);
      const url = URL.createObjectURL(blobOf(mp3, "audio/mpeg"));
      urlsRef.current.push(url);
      setPreview({ status: "ready", percent: 100, url, message: null });
    } catch (e) {
      setPreview({ status: "error", percent: 0, url: null, message: friendlyError(e) });
    }
  }

  async function startBuild() {
    if (!chapters?.length || build.status === "loading" || build.status === "rendering") return;
    stopRef.current = false;
    if (preview.url) URL.revokeObjectURL(preview.url);
    setPreview({ status: "idle", percent: 0, url: null, message: null });
    releaseUrls();
    setDownloads(null);
    setBuild({ status: "loading", percent: 0, message: null });
    try {
      const tts = await loadEngine((p: LoadProgress) =>
        setBuild((b) => (b.status === "loading" ? { ...b, percent: p.percent } : b)),
      );
      setBuild({ status: "rendering", percent: 0, message: null });
      const done: ChapterResult[] = [];
      const result = await synthesize(tts, chapters, voice, speed, {
        onChapterStart: (index) =>
          setBuild((b) => (b.status === "rendering" ? { ...b, percent: Math.round((index / chapters.length) * 100) } : b)),
        onChapterProgress: (index, percent) =>
          setBuild((b) =>
            b.status === "rendering" ? { ...b, percent: Math.round(((index + percent / 100) / chapters.length) * 100) } : b,
          ),
        onChapterDone: (chapterResult) => done.push(chapterResult),
        shouldStop: () => stopRef.current,
      });
      if (!done.length) {
        setBuild({ status: "error", percent: 0, message: "No audio came out of that render. Paste a little more text and try again." });
        return;
      }
      const mp3Url = URL.createObjectURL(blobOf(joinMp3(done.map((r) => r.mp3)), "audio/mpeg"));
      urlsRef.current.push(mp3Url);
      const zipData = await buildZip(
        done.map((r) => ({ name: fileSafe(chapters[r.index]?.title ?? `Chapter ${r.index + 1}`, r.index), data: r.mp3 })),
      );
      const zipUrl = URL.createObjectURL(blobOf(zipData, "application/zip"));
      urlsRef.current.push(zipUrl);
      setDownloads({ mp3: mp3Url, zip: zipUrl, zipFiles: done.length });
      setBuild({
        status: result === "done" ? "done" : "stopped",
        percent: result === "done" ? 100 : Math.round((done.length / chapters.length) * 100),
        message:
          result === "stopped"
            ? `Stopped after ${done.length} of ${chapters.length} chapters — the chapters finished so far still download below.`
            : null,
      });
    } catch (e) {
      setBuild({ status: "error", percent: 0, message: friendlyError(e) });
    }
  }

  const busy = build.status === "loading" || build.status === "rendering";

  return (
    <>
      <SiteHeader config={config} currentPath={route.path} />
      <FunnelSteps surface="tool" />
      <main id="main">
        <HeroTool id="tool" title={page.h1} intro={intro}>
          <div className="t2a-tool">
            <style>{`
.t2a-tool{display:grid;gap:14px;margin-top:20px}
.t2a-field{display:grid;gap:8px}
.t2a-label{font-weight:600}
.t2a-textarea{width:100%;min-height:180px;padding:12px 14px;font:inherit;color:inherit;background:transparent;border:1px solid rgba(128,128,128,.5);border-radius:10px;resize:vertical}
.t2a-count{margin:0;opacity:.75;font-size:.9em}
.t2a-note{margin:0;opacity:.85}
.t2a-controls{display:flex;flex-wrap:wrap;gap:16px}
.t2a-select{font:inherit;color:inherit;padding:8px 10px;background:transparent;border:1px solid rgba(128,128,128,.5);border-radius:8px}
.t2a-shelf{list-style:none;margin:0;padding:0;display:grid;gap:8px;max-height:280px;overflow:auto}
.t2a-shelf li{display:flex;justify-content:space-between;gap:12px;padding:8px 12px;border:1px solid rgba(128,128,128,.4);border-radius:8px}
.t2a-est{opacity:.7;white-space:nowrap}
.t2a-actions{display:flex;flex-wrap:wrap;gap:12px;align-items:center}
.t2a-button{font:inherit;color:inherit;padding:10px 18px;border-radius:999px;border:1px solid rgba(128,128,128,.6);background:rgba(128,128,128,.14);cursor:pointer}
.t2a-button:disabled{opacity:.55;cursor:default}
            `}</style>
            <label className="t2a-label" htmlFor="t2a-text">Paste your text</label>
            <textarea
              id="t2a-text"
              className="t2a-textarea"
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={10}
              spellCheck={false}
              placeholder={'Paste a chapter or your whole draft. Give each chapter its own heading line, like "Chapter 4 — The Long Crossing".'}
              aria-describedby="t2a-count"
            />
            <p id="t2a-count" className="t2a-count">
              {text.length.toLocaleString("en-US")} of {MAX_RENDER_CHARS.toLocaleString("en-US")} characters per free pass
            </p>

            <div className="t2a-field">
              {parseError ? (
                <p className="t2a-note" role="alert">{parseError}</p>
              ) : chapters?.length ? (
                <>
                  <p className="t2a-count">
                    {chapters.length} {chapters.length === 1 ? "chapter" : "chapters"} detected
                  </p>
                  <ul className="t2a-shelf" aria-label="Chapter preview">
                    {chapters.slice(0, 60).map((chapter, index) => (
                      <li key={`${index}-${chapter.title}`}>
                        <span>
                          {index + 1}. {chapter.title}
                        </span>
                        <span className="t2a-est">{listenEstimate(chapter.text)}</span>
                      </li>
                    ))}
                  </ul>
                  {chapters.length > 60 ? (
                    <p className="t2a-count">…and {chapters.length - 60} more chapters, all included in the build.</p>
                  ) : null}
                </>
              ) : (
                <p className="t2a-note">The chapter shelf fills as you paste — each clear heading line becomes a chapter.</p>
              )}
            </div>

            <div className="t2a-controls">
              <div className="t2a-field">
                <label className="t2a-label" htmlFor="t2a-voice">Voice</label>
                <select id="t2a-voice" className="t2a-select" value={voice} onChange={(e) => setVoice(e.target.value)}>
                  {VOICES.map((v) => (
                    <option key={v.id} value={v.id}>{v.label}</option>
                  ))}
                </select>
              </div>
              <div className="t2a-field">
                <label className="t2a-label" htmlFor="t2a-speed">Speed</label>
                <select id="t2a-speed" className="t2a-select" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
                  {SPEEDS.map((s) => (
                    <option key={s} value={s}>{s}×</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="t2a-actions">
              <button
                type="button"
                className="t2a-button"
                onClick={startPreview}
                disabled={!chapters?.length || preview.status === "loading" || busy}
              >
                {preview.status === "loading"
                  ? preview.percent > 0
                    ? `Loading the voice model, ${preview.percent}%`
                    : "Loading the voice model…"
                  : "Hear a preview"}
              </button>
              <button type="button" className="t2a-button" onClick={startBuild} disabled={!canBuild(build, chapters)}>
                {build.status === "loading"
                  ? build.percent > 0
                    ? `Loading the voice model, ${build.percent}%`
                    : "Loading the voice model…"
                  : build.status === "rendering"
                    ? `Building… ${build.percent}%`
                    : "Build MP3 + chapter ZIP"}
              </button>
              {build.status === "rendering" ? (
                <button type="button" className="t2a-button" onClick={() => { stopRef.current = true; }}>
                  Stop
                </button>
              ) : null}
            </div>

            {preview.status === "ready" && preview.url ? (
              <audio controls src={preview.url} aria-label="Voice preview" />
            ) : null}
            {preview.status === "error" && preview.message ? <p className="t2a-note" role="alert">{preview.message}</p> : null}
            {build.message ? <p className="t2a-note" role="alert">{build.message}</p> : null}
            {build.status === "done" ? <p className="t2a-note">The book is built — both downloads are ready below.</p> : null}

            {downloads ? (
              <p className="ss-closing-actions">
                <a className="ss-primary" href={downloads.mp3} download="audiobook.mp3">
                  Download the MP3
                </a>
                <a className="ss-secondary" href={downloads.zip} download="audiobook-chapters.zip">
                  Download the chapter ZIP ({downloads.zipFiles} {downloads.zipFiles === 1 ? "file" : "files"})
                </a>
              </p>
            ) : null}
          </div>
        </HeroTool>

        {sections
          .filter((section) => section.id !== "tool")
          .map((section) => {
            if (section.id === "start") {
              const closing = (
                <Closing
                  key={section.id}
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

function canBuild(build: BuildState, chapters: Chapter[] | null): boolean {
  return Boolean(chapters?.length) && build.status !== "loading" && build.status !== "rendering";
}
