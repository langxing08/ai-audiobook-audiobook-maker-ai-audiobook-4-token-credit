"use client";

/**
 * Audiobook Maker — the tool itself.
 *
 * One primary press: the visitor's file or pasted text is parsed into
 * chapters in the browser (EPUB/PDF/TXT, nothing leaves the device), the
 * chapters fill the shelf as spines, and narration is synthesized chapter by
 * chapter with kokoro-js (Kokoro-82M ONNX, wasm). Progress, preview, the
 * player and the downloads all land inside ONE data-tool-output.
 *
 * DOM contract (tool-specs): root data-capability/data-operation/data-state
 * (idle|working|success|result|error) + data-error code; every input carries
 * data-tool-input; the primary action is .capability-actions button.primary
 * with data-jtbd-action; progress is a real <progress> with the stage in
 * words beside it (data-tool-status).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";
import { track } from "@/lib/shipsite-events";
import {
  BookParseError,
  chaptersFromText,
  parseBookFile,
  type Chapter,
} from "./audiobook/parse";
import {
  EngineError,
  buildZip,
  loadEngine,
  blobOf,
  renderPreview,
  synthesize,
  type ChapterResult,
  type TTS,
} from "./audiobook/engine";

const SAMPLE_TEXT =
  "Chapter One\nThe old lighthouse keeper rose before dawn.\n\nChapter Two\nThe storm arrived on a Tuesday.";

type Phase = "idle" | "working" | "success" | "result" | "error";

type Spine = {
  title: string;
  status: "queued" | "rendering" | "done";
  seconds?: number;
  url?: string;
  percent?: number;
};

const ERROR_CODES: Record<string, string> = {
  errorUnsupported: "unsupported_file",
  errorTooLarge: "too_large",
  errorTooLong: "too_long",
  errorEncrypted: "encrypted",
  errorNoText: "no_text",
  errorEmpty: "empty_input",
  errorEngine: "engine_load",
  errorRender: "render_failed",
};

function fmtDuration(s: number): string {
  const t = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return h > 0
    ? `${h}:${mm}:${String(sec).padStart(2, "0")}`
    : `${mm}:${String(sec).padStart(2, "0")}`;
}

function fmtBytes(n: number): string {
  return n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

function chapterFileName(title: string, index: number): string {
  const slug = title
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 60);
  return slug || `chapter-${index + 1}`;
}

export default function AudiobookTool({ strings: t, preset }: { strings: UiStrings; preset?: "epub" | "pdf" }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState(SAMPLE_TEXT);
  const [voice, setVoice] = useState("af_heart");
  const [speed, setSpeed] = useState(1);
  const [spines, setSpines] = useState<Spine[]>([]);
  const [selected, setSelected] = useState(0);
  const [percent, setPercent] = useState(0);
  const [statusText, setStatusText] = useState("");
  const [fullUrl, setFullUrl] = useState<string | null>(null);
  const [zipUrl, setZipUrl] = useState<string | null>(null);
  const [fullSeconds, setFullSeconds] = useState(0);
  const [fullBytes, setFullBytes] = useState(0);
  const [stoppedEarly, setStoppedEarly] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(0);
  // First result from the visible defaults: the sample text preloaded in the
  // paste box is parsed on load, so the shelf and a summary are on screen
  // before any press. Re-parses (debounced) while the visitor edits, in idle.
  const [readyInfo, setReadyInfo] = useState<{ chapters: number; chars: number } | null>(null);

  const stopRef = useRef(false);
  const ttsRef = useRef<TTS | null>(null);
  const parsedRef = useRef<Chapter[] | null>(null);
  const reportedChaptersRef = useRef<number | null>(null);
  const urlsRef = useRef<string[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const previewRef = useRef<HTMLAudioElement | null>(null);
  const textRef = useRef<HTMLTextAreaElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const trackUrl = useCallback((url: string) => {
    urlsRef.current.push(url);
  }, []);
  const revokeAll = useCallback(() => {
    for (const url of urlsRef.current) URL.revokeObjectURL(url);
    urlsRef.current = [];
  }, []);
  useEffect(() => () => revokeAll(), [revokeAll]);

  const countLabel = useCallback(
    (n: number) => (n === 1 ? t.oneChapter : formatMessage(t.chaptersCount, { count: n })),
    [t],
  );

  const ensureEngine = useCallback(async (): Promise<TTS> => {
    if (ttsRef.current) return ttsRef.current;
    setStatusText(t.statusLoadingModel);
    const tts = await loadEngine((p) =>
      setStatusText(`${t.statusLoadingModel} ${p.percent}%`),
    );
    ttsRef.current = tts;
    return tts;
  }, [t]);

  const errorFor = useCallback((e: unknown): { key: string; fallback: string } => {
    if (e instanceof BookParseError) {
      const map: Record<string, [string, string]> = {
        unsupported: ["errorUnsupported", t.errorUnsupported],
        too_large: ["errorTooLarge", t.errorTooLarge],
        too_long: ["errorTooLong", t.errorTooLong],
        encrypted: ["errorEncrypted", t.errorEncrypted],
        no_text: ["errorNoText", t.errorNoText],
        empty: ["errorEmpty", t.errorEmpty],
      };
      const hit = map[e.code];
      if (hit) return { key: hit[0], fallback: hit[1] };
    }
    if (e instanceof EngineError && e.code === "engine_load")
      return { key: "errorEngine", fallback: t.errorEngine };
    return { key: "errorRender", fallback: t.errorRender };
  }, [t]);

  const onBuild = useCallback(async () => {
    if (phase === "working") return;
    if (!file && !text.trim()) {
      textRef.current?.focus();
      return;
    }
    stopRef.current = false;
    setErrorKey(null);
    setStoppedEarly(false);
    setSelected(0);
    revokeAll();
    setFullUrl(null);
    setZipUrl(null);
    setPreviewUrl(null);
    setPreviewPlaying(false);
    setPlaying(false);
    setPos(0);
    setDur(0);
    setPercent(0);
    const parsed = file || text.trim();
    track("render_started", { input: file ? "file" : "text", voice, speed, hasSource: Boolean(parsed) });
    setPhase("working");
    try {
      setStatusText(t.statusParsing);
      const chapters = file ? await parseBookFile(file) : chaptersFromText(text);
      parsedRef.current = chapters;
      setSpines(chapters.map((c) => ({ title: c.title, status: "queued" as const })));
      setStatusText(formatMessage(t.statusFound, { count: chapters.length }));
      track("chapters_ready", { moment: "build", chapters: chapters.length });
      const tts = await ensureEngine();

      const results: ChapterResult[] = [];
      const outcome = await synthesize(tts, chapters, voice, speed, {
        onChapterStart: (i) => {
          setSpines((prev) =>
            prev.map((s, j) => (j === i ? { ...s, status: "rendering" as const, percent: 0 } : s)),
          );
        },
        onChapterProgress: (i, chPercent) => {
          const overall = Math.round(((i + chPercent / 100) / chapters.length) * 100);
          setPercent(overall);
          setStatusText(
            formatMessage(t.statusRendering, {
              current: i + 1,
              total: chapters.length,
              percent: overall,
            }),
          );
          setSpines((prev) =>
            prev.map((s, j) =>
              j === i && s.status === "rendering" ? { ...s, percent: chPercent } : s,
            ),
          );
        },
        onChapterDone: (r) => {
          const url = URL.createObjectURL(blobOf(r.mp3, "audio/mpeg"));
          trackUrl(url);
          results.push(r);
          setSpines((prev) =>
            prev.map((s, j) =>
              j === r.index
                ? { ...s, status: "done" as const, seconds: r.seconds, url, percent: 100 }
                : s,
            ),
          );
        },
        shouldStop: () => stopRef.current,
      });

      const ordered = [...results].sort((a, b) => a.index - b.index);
      if (!ordered.length) throw new EngineError("render produced no audio", "render");
      const full = new Blob(
        ordered.map((r) => blobOf(r.mp3, "audio/mpeg")),
        { type: "audio/mpeg" },
      );
      const fu = URL.createObjectURL(full);
      trackUrl(fu);
      setFullUrl(fu);
      const seconds = ordered.reduce((n, r) => n + r.seconds, 0);
      setFullSeconds(seconds);
      setFullBytes(full.size);
      const zip = await buildZip(
        ordered.map((r) => ({
          name: `${chapterFileName(chapters[r.index].title, r.index)}.mp3`,
          data: r.mp3,
        })),
      );
      const zu = URL.createObjectURL(blobOf(zip, "application/zip"));
      trackUrl(zu);
      setZipUrl(zu);
      track("result_ready", {
        seconds: Math.round(seconds),
        bytes: full.size,
        chapters: chapters.length,
        stopped: outcome === "stopped",
      });
      if (outcome === "stopped") {
        setStoppedEarly(true);
        setStatusText(t.statusStopped);
        setPhase("result");
      } else {
        setStatusText(
          formatMessage(t.statusDone, {
            summary: countLabel(chapters.length),
            duration: fmtDuration(seconds),
          }),
        );
        setPhase("success");
      }
    } catch (e) {
      const err = errorFor(e);
      setErrorKey(err.key);
      setStatusText(err.fallback);
      setPhase("error");
    }
  }, [phase, file, text, voice, speed, t, revokeAll, trackUrl, ensureEngine, countLabel, errorFor]);

  const previewSource = useCallback(async (): Promise<string> => {
    const chapters = parsedRef.current;
    if (chapters?.length) {
      const idx = Math.min(selected, chapters.length - 1);
      return chapters[idx].text.slice(0, 600);
    }
    if (file) {
      setStatusText(t.statusParsing);
      const chapters2 = await parseBookFile(file);
      parsedRef.current = chapters2;
      if (spines.length === 0) {
        setSpines(chapters2.map((c) => ({ title: c.title, status: "queued" as const })));
      }
      return chapters2[Math.min(selected, chapters2.length - 1)].text.slice(0, 600);
    }
    if (text.trim()) return text.slice(0, 600);
    textRef.current?.focus();
    throw new BookParseError("empty");
  }, [file, text, selected, spines.length, t]);

  const onPreview = useCallback(async () => {
    if (previewBusy || phase === "working") return;
    const el = previewRef.current;
    if (!el) return;
    if (previewPlaying) {
      el.pause();
      return;
    }
    if (previewUrl) {
      track("voice_preview_played", { voice, reused: true });
      el.play();
      return;
    }
    setPreviewBusy(true);
    setErrorKey(null);
    try {
      const source = await previewSource();
      const tts = await ensureEngine();
      const clip = await renderPreview(tts, source, voice, speed);
      const url = URL.createObjectURL(blobOf(clip.mp3, "audio/mpeg"));
      trackUrl(url);
      setPreviewUrl(url);
      el.src = url;
      track("voice_preview_played", { voice });
      await el.play();
    } catch (e) {
      const err = errorFor(e);
      setErrorKey(err.key);
      setStatusText(err.fallback);
      setPhase("error");
    } finally {
      setPreviewBusy(false);
    }
  }, [previewBusy, phase, previewPlaying, previewUrl, previewSource, ensureEngine, voice, speed, trackUrl, errorFor, t]);

  const onStartOver = useCallback(() => {
    stopRef.current = false;
    revokeAll();
    parsedRef.current = null;
    setFile(null);
    setText("");
    setSpines([]);
    setSelected(0);
    setFullUrl(null);
    setZipUrl(null);
    setPreviewUrl(null);
    setPreviewPlaying(false);
    setPlaying(false);
    setPos(0);
    setDur(0);
    setFullSeconds(0);
    setFullBytes(0);
    setStoppedEarly(false);
    setErrorKey(null);
    setStatusText("");
    setPercent(0);
    setPhase("idle");
    if (fileRef.current) fileRef.current.value = "";
  }, [revokeAll]);

  const onTrySample = useCallback(() => {
    track("tool_used", { input: "sample" });
    setText(SAMPLE_TEXT);
    setStatusText("");
    setErrorKey(null);
  }, []);

  // Compute the first result from the visible defaults on load (item j):
  // chapters detected, character count and the shelf of spines, before any
  // press. Gated to idle so a run's real results are never replaced.
  useEffect(() => {
    if (phase !== "idle") return;
    const timer = window.setTimeout(() => {
      if (file) {
        // A file takes over the input; the pasted text's shelf would mislead.
        setReadyInfo(null);
        setSpines((prev) => (prev.length ? [] : prev));
        parsedRef.current = null;
        return;
      }
      if (!text.trim()) {
        setReadyInfo(null);
        setSpines((prev) => (prev.length ? [] : prev));
        parsedRef.current = null;
        return;
      }
      try {
        const chapters = chaptersFromText(text);
        parsedRef.current = chapters;
        setReadyInfo({ chapters: chapters.length, chars: text.trim().length });
        // Funnel step: the automatic chapter split has produced a shelf. One
        // event per distinct chapter count, not one per keystroke.
        if (reportedChaptersRef.current !== chapters.length) {
          reportedChaptersRef.current = chapters.length;
          track("chapters_ready", {
            moment: "auto",
            chapters: chapters.length,
            chars: text.trim().length,
          });
        }
        setSpines(chapters.map((c) => ({ title: c.title, status: "queued" as const })));
      } catch {
        setReadyInfo(null);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [text, file, phase]);

  const canBuild = Boolean(file || text.trim());

  return (
    <section className="abm-section" id="tool" aria-label={t.toolLabel}>
      <form
        noValidate
        onSubmit={(e) => e.preventDefault()}
        data-capability="audiobook-maker"
        data-operation="tool-spec"
        data-state={phase}
        data-error={errorKey ? ERROR_CODES[errorKey] ?? "error" : undefined}
      >
        <div className="abm-card" data-result={spines.length > 0 ? "true" : undefined}>
          <div className="abm-inputs">
            <div className="abm-input-col">
              <label
                className="ss-drop"
                data-over="false"
                onDragOver={(e) => {
                  e.preventDefault();
                  e.currentTarget.dataset.over = "true";
                }}
                onDragLeave={(e) => {
                  e.currentTarget.dataset.over = "false";
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.currentTarget.dataset.over = "false";
                  const dropped = e.dataTransfer.files?.[0];
                  if (dropped) {
                    track("tool_used", { input: "file", bytes: dropped.size });
                    setFile(dropped);
                  }
                }}
              >
                {/* Ported from reference interaction #032 (Lucian, MIT):
                    marching dashes while a file is held over the zone. */}
                <svg className="abm-march" aria-hidden="true" focusable="false">
                  <rect />
                </svg>
                <input
                  ref={fileRef}
                  type="file"
                  className="ss-drop-input"
                  data-tool-input="source"
                  accept={preset === "epub" ? ".epub,application/epub+zip" : preset === "pdf" ? ".pdf,application/pdf" : ".epub,.pdf,.txt,.md,application/pdf,application/epub+zip,text/plain"}
                  onChange={(e) => {
                    const chosen = e.target.files?.[0];
                    if (chosen) {
                      track("tool_used", { input: "file", bytes: chosen.size });
                      setFile(chosen);
                      setErrorKey(null);
                    }
                  }}
                />
                <span className="ss-drop-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5" />
                    <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
                  </svg>
                </span>
                <span className="ss-drop-label">{t.fileLabel}</span>
                <span className="ss-drop-hint">{preset === "epub" ? "EPUB — up to about 20 MB" : preset === "pdf" ? "PDF — up to about 20 MB" : t.fileFormats}</span>
                <span className="ss-drop-cta">{t.chooseFile}</span>
              </label>
              <p className="abm-filechip" data-present={file ? "true" : "false"}>
                {file ? (
                  <>
                    <span className="abm-filechip-name">{file.name}</span>
                    <span className="abm-filechip-size">{fmtBytes(file.size)}</span>
                    <button type="button" className="abm-filechip-remove" onClick={() => { setFile(null); if (fileRef.current) fileRef.current.value = ""; }}>
                      {t.removeFile}
                    </button>
                  </>
                ) : (
                  t.noFile
                )}
              </p>
            </div>
            <div className="abm-input-col">
              <label className="ss-field-label" htmlFor="abm-text">{t.textLabel}</label>
              <textarea
                id="abm-text"
                ref={textRef}
                className="ss-field abm-paste"
                data-tool-input="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                onPaste={() => track("tool_used", { input: "text" })}
                placeholder={t.textPlaceholder}
                spellCheck={false}
              />
              <div className="abm-note abm-sampler" data-shipsite-sample>
                <p>{t.sampleCaption}</p>
                <button type="button" className="ss-secondary abm-sample-btn" onClick={onTrySample}>{t.trySample}</button>
              </div>
            </div>
          </div>

          <p className="abm-privacy">{t.privacyLine}</p>

          <div className="abm-controls-row">
            <label className="abm-voice">
              <span>{t.voiceLabel}</span>
              <select
                className="ss-select"
                data-tool-input="voice"
                value={voice}
                onChange={(e) => setVoice(e.target.value)}
              >
                <option value="af_heart">{t.voiceHeart}</option>
                <option value="af_bella">{t.voiceBella}</option>
                <option value="am_michael">{t.voiceMichael}</option>
                <option value="bm_george">{t.voiceGeorge}</option>
              </select>
            </label>
            <details className="abm-more">
              <summary>{t.moreOptions}</summary>
              <div className="abm-more-body">
                <button
                  type="button"
                  className="ss-secondary"
                  onClick={onPreview}
                  aria-disabled={phase === "working" || previewBusy || !canBuild ? "true" : undefined}
                >
                  {previewPlaying ? t.previewPause : previewBusy ? t.statusPreviewing : t.listenPreview}
                </button>
                <label className="abm-speed">
                  <span>{t.speedLabel}</span>
                  <input
                    type="range"
                    min={0.5}
                    max={2}
                    step={0.1}
                    value={speed}
                    onChange={(e) => setSpeed(Number(e.target.value))}
                    aria-label={t.speedLabel}
                  />
                  <output>{speed.toFixed(1)}×</output>
                </label>
                <p className="abm-note">{t.speedHint}</p>
              </div>
            </details>
          </div>

          <div className="capability-actions">
            <button
              type="button"
              className="ss-primary"
              data-jtbd-action
              data-tool-action="primary"
              aria-disabled={phase === "working" ? undefined : canBuild ? undefined : "true"}
              aria-busy={phase === "working" ? "true" : undefined}
              onClick={phase === "working" ? () => { stopRef.current = true; } : onBuild}
            >
              {phase === "working" ? t.stop : canBuild ? t.build : t.buildNotReady}
            </button>
            <p className="abm-note abm-enginenote">{t.engineNote}</p>
          </div>

          {errorKey && (
            <p className="abm-error-line" role="alert">
              {ERROR_KEY_TEXT(errorKey, t)}
            </p>
          )}

          <div className="abm-progress-row">
            {phase === "working" && (
              <progress
                className="abm-progress"
                value={percent > 0 ? percent : undefined}
                max={100}
                aria-label={t.progressAria}
              />
            )}
            {statusText && (
              <p className="abm-status" data-tool-status role="status" aria-live="polite">
                {statusText}
                {phase === "working" && <span className="abm-keepopen"> {t.keepTabOpen}</span>}
              </p>
            )}
          </div>

          <div className="abm-output" data-tool-output>
            {readyInfo && phase === "idle" && (
              <p className="abm-summary abm-ready">
                {countLabel(readyInfo.chapters)} detected in your text ·{" "}
                {readyInfo.chars.toLocaleString("en-US")} characters — press “{t.build}” to render the audio.
              </p>
            )}
            {spines.length > 0 ? (
              <>
                <p className="abm-summary">
                  {countLabel(spines.length)}
                  {fullUrl && fullSeconds > 0 && (
                    <>
                      {" — "}
                      {formatMessage(t.duration, { duration: fmtDuration(fullSeconds) })}
                      {fullBytes > 0 && ` · ${fmtBytes(fullBytes)} MP3`}
                    </>
                  )}
                </p>
                <div className="abm-spines" aria-hidden="true">
                  {spines.map((s, i) => (
                    <span className="abm-spine" data-status={s.status} key={i}>
                      <span
                        className="abm-spine-fill"
                        style={{ height: `${s.status === "done" ? 100 : s.percent ?? 0}%` }}
                      />
                      <span className="abm-spine-num">{i + 1}</span>
                    </span>
                  ))}
                </div>
                <ol className="abm-chapters" aria-label={t.selectChapter}>
                  {spines.map((s, i) => (
                    <li className="abm-chapter-row" data-status={s.status} key={i}>
                      <button
                        type="button"
                        className="abm-chapter"
                        aria-pressed={selected === i}
                        onClick={() => setSelected(i)}
                      >
                        <span className="abm-chapter-title">{i + 1}. {s.title}</span>
                        <span className="abm-chapter-time">
                          {s.status === "done" && s.seconds != null ? fmtDuration(s.seconds) : s.status === "rendering" ? t.renderingBadge : ""}
                        </span>
                      </button>
                      {s.url && (
                        <a
                          className="abm-chapter-dl"
                          href={s.url}
                          download={`${chapterFileName(s.title, i)}.mp3`}
                        >
                          {t.downloadChapter}
                        </a>
                      )}
                    </li>
                  ))}
                </ol>
                <div className="abm-transport">
                  {fullUrl ? (
                    <a className="abm-download" href={fullUrl} download="audiobook.mp3">
                      {t.downloadMp3}
                    </a>
                  ) : (
                    <span className="abm-download abm-dl-disabled" aria-disabled="true">
                      {t.downloadMp3}
                    </span>
                  )}
                  {zipUrl ? (
                    <a className="abm-download" href={zipUrl} download="audiobook-chapters.zip">
                      {t.downloadZip}
                    </a>
                  ) : (
                    <span className="abm-download abm-dl-disabled" aria-disabled="true">
                      {t.downloadZip}
                    </span>
                  )}
                </div>
                {fullUrl && (
                  <div className="abm-player">
                    <p className="abm-player-caption">{t.listenPreview}</p>
                    <div className="abm-player-row">
                    <button
                      type="button"
                      className="abm-play"
                      aria-label={playing ? t.pauseAria : t.playAria}
                      aria-pressed={playing}
                      onClick={() => {
                        const el = audioRef.current;
                        if (!el) return;
                        if (el.paused) el.play();
                        else el.pause();
                      }}
                    >
                      {playing ? (
                        <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
                          <rect x="6" y="5" width="4" height="14" rx="1" />
                          <rect x="14" y="5" width="4" height="14" rx="1" />
                        </svg>
                      ) : (
                        <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
                          <path d="M8 5.5v13l11-6.5z" />
                        </svg>
                      )}
                    </button>
                    <input
                      type="range"
                      className="abm-seek"
                      min={0}
                      max={dur || 0}
                      step={0.1}
                      value={Math.min(pos, dur || 0)}
                      onChange={(e) => {
                        const el = audioRef.current;
                        if (el && dur > 0) el.currentTime = Number(e.target.value);
                      }}
                      aria-label={t.seekAria}
                    />
                    <span className="abm-time">
                      {fmtDuration(pos)} / {fmtDuration(dur)}
                    </span>
                    </div>
                  </div>
                )}
                {stoppedEarly && <p className="abm-note">{t.stoppedNote}</p>}
              </>
            ) : null}
            {phase === "success" && (
              <>
                <p className="abm-note">{t.cloudTeaser} {t.cloudUnavailable}</p>
                <p className="abm-note">
                  {t.feedbackAsk}{" "}
                  <a className="ss-quietlink" href="/contact/">{t.feedbackLink}</a>
                </p>
              </>
            )}
            {(phase === "success" || phase === "result") && (
              <p className="abm-resetrow">
                <button type="button" className="ss-quietlink" onClick={onStartOver}>
                  {t.startOver}
                </button>
              </p>
            )}
          </div>
        </div>
      </form>
      <audio
        ref={audioRef}
        src={fullUrl ?? undefined}
        preload="metadata"
        hidden
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(e) => setPos(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDur(e.currentTarget.duration || 0)}
      />
      <audio
        ref={previewRef}
        hidden
        onPlay={() => setPreviewPlaying(true)}
        onPause={() => setPreviewPlaying(false)}
        onEnded={() => setPreviewPlaying(false)}
      />
    </section>
  );
}

function ERROR_KEY_TEXT(key: string, t: UiStrings): string {
  switch (key) {
    case "errorUnsupported": return t.errorUnsupported;
    case "errorTooLarge": return t.errorTooLarge;
    case "errorTooLong": return t.errorTooLong;
    case "errorEncrypted": return t.errorEncrypted;
    case "errorNoText": return t.errorNoText;
    case "errorEmpty": return t.errorEmpty;
    case "errorEngine": return t.errorEngine;
    default: return t.errorRender;
  }
}
