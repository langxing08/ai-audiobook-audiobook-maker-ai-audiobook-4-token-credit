"use client";
// /pricing/ sample render — a verifiable example of the paid outcome. The
// tool's own engine renders a short CC0 demo text in the visitor's browser:
// the same loadEngine/renderPreview path the free tool runs, so the clip on
// this page is a real output of the product made on the spot, not a
// recording of one. The run reports task_start/task_complete through its
// data-state like any other real tool run.
import { useCallback, useEffect, useRef, useState } from "react";
import { loadEngine, renderPreview, blobOf, type TTS } from "./audiobook/engine";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";

// Written for this site and dedicated to the public domain (CC0).
const DEMO_TEXT =
  "This is a sample render made by Audiobook Maker, right in your browser. The demo text is written for this site and released under CC0, so you may use it freely. Your own book would never leave your device.";

function fmtDuration(s: number): string {
  const t = Math.max(0, Math.round(s || 0));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}

export default function PricingSample({ strings: t }: { strings: UiStrings }) {
  const [phase, setPhase] = useState<"idle" | "working" | "success" | "error">("idle");
  const [status, setStatus] = useState("");
  const [url, setUrl] = useState<string | null>(null);
  const [ran, setRan] = useState(false);
  const urlRef = useRef<string | null>(null);
  const ttsRef = useRef<TTS | null>(null);

  useEffect(() => {
    return () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    };
  }, []);

  const onPlay = useCallback(async () => {
    if (phase === "working") return;
    setPhase("working");
    setStatus(t.statusLoadingModel);
    try {
      if (!ttsRef.current) {
        ttsRef.current = await loadEngine((p) =>
          setStatus(`${t.statusLoadingModel} ${p.percent}%`),
        );
      }
      setStatus(t.statusPreviewing);
      const { mp3, seconds } = await renderPreview(ttsRef.current, DEMO_TEXT, "af_heart", 1);
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      const next = URL.createObjectURL(blobOf(mp3, "audio/mpeg"));
      urlRef.current = next;
      setUrl(next);
      setStatus(formatMessage(t.pricingSampleReady, { duration: fmtDuration(seconds) }));
      setRan(true);
      setPhase("success");
    } catch {
      setStatus(t.pricingSampleError);
      setPhase("error");
    }
  }, [phase, t]);

  return (
    <div
      className="abm-card abm-sample-card"
      data-capability="audiobook-maker"
      data-operation="sample-render"
      data-state={phase}
    >
      <button type="button" className="ss-primary" onClick={onPlay} disabled={phase === "working"}>
        {ran ? t.pricingSampleAgain : t.pricingSamplePlay}
      </button>
      {status ? (
        <p className="abm-sample-status" role="status">
          {status}
        </p>
      ) : null}
      {url ? (
        <>
          <audio
            className="abm-sample-audio"
            controls
            preload="none"
            src={url}
            aria-label={t.pricingSampleAria}
          />
          <p className="abm-sample-caption">{t.sampleCaption}</p>
        </>
      ) : null}
      {phase === "idle" ? <p className="abm-card-note">{t.pricingSampleNote}</p> : null}
      {ran ? (
        <p className="abm-card-note">
          {t.feedbackAsk} <a href="/contact/">{t.feedbackLink}</a>
        </p>
      ) : null}
    </div>
  );
}
