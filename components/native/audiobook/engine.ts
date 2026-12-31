// The browser TTS engine for Audiobook Maker: kokoro-js running the open
// Kokoro-82M ONNX model on WASM. kokoro-js resolves the model, tokenizer and
// voice bins from hard-coded huggingface.co URLs, so a narrow fetch shim
// redirects exactly those URLs to this site's own mirror under /kokoro/** —
// files the postbuild step (scripts/fetch-kokoro-model.mjs) pins there and
// verifies against the sha256 recorded at pin time. No request leaves for a
// third-party host at render time, and nothing else is intercepted.

import type { Chapter } from "./parse";

export const SAMPLE_RATE = 24_000;
const MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";
const HF_PREFIX = `https://huggingface.co/${MODEL_ID}/resolve/`;
const LOCAL_PREFIX = "/kokoro/hub/main/";
const MODEL_FILE = "onnx/model_quantized.onnx";

export class EngineError extends Error {
  code: "engine_load" | "render";
  constructor(message: string, code: "engine_load" | "render" = "engine_load") {
    super(message);
    this.name = "EngineError";
    this.code = code;
  }
}

/** Thrown when the visitor presses Stop; partial chapters stay usable. */
export class StoppedError extends Error {
  constructor() {
    super("stopped");
    this.name = "StoppedError";
  }
}

export type TTS = import("kokoro-js").KokoroTTS;

/** A byte array as a BlobPart; DOM lib genericity makes the direct call fail to typecheck. */
export function blobOf(bytes: Uint8Array, type: string): Blob {
  return new Blob([bytes as unknown as BlobPart], { type });
}

let shimReady = false;
function installShim() {
  if (shimReady || typeof window === "undefined" || typeof window.fetch !== "function") return;
  shimReady = true;
  const raw = window.fetch.bind(window);
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith(HF_PREFIX)) return raw(input as RequestInfo, init);
    const rest = url.slice(HF_PREFIX.length).replace(/^[^/]+\//, ""); // drop the revision segment
    if (rest === MODEL_FILE) return assembleModel();
    const local = new URL(LOCAL_PREFIX + rest, location.origin);
    return raw(local.href, init);
  }) as typeof window.fetch;
}

/** The model ships as pinned parts; fetch, checksum and hand it over whole. */
let modelPromise: Promise<Response> | null = null;
async function assembleModel(): Promise<Response> {
  modelPromise ??= (async () => {
    const url = new URL(LOCAL_PREFIX + MODEL_FILE, location.origin).href;
    const manifest = (await (await fetch(url + ".parts.json")).json()) as {
      bytes: number;
      parts: { path: string; bytes: number; sha256: string }[];
    };
    const blobs: BlobPart[] = [];
    let bytes = 0;
    for (const part of manifest.parts) {
      const buf = await (await fetch(new URL(".", url).href + part.path)).arrayBuffer();
      const digest = await sha256Hex(buf);
      if (buf.byteLength !== part.bytes || digest !== part.sha256) {
        throw new EngineError(`a voice model part failed its checksum (${part.path})`);
      }
      bytes += buf.byteLength;
      blobs.push(buf);
    }
    return new Response(new Blob(blobs, { type: "application/octet-stream" }), {
      status: 200,
      headers: { "Content-Length": String(bytes) },
    });
  })();
  try {
    return await modelPromise;
  } catch (e) {
    modelPromise = null; // a later press may retry the download
    throw e;
  }
}

async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

let ttsPromise: Promise<TTS> | null = null;

export type LoadProgress = { percent: number };

/** Loads the engine once; later calls await the same load. */
export async function loadEngine(onProgress?: (p: LoadProgress) => void): Promise<TTS> {
  ttsPromise ??= (async () => {
    installShim();
    let mod: typeof import("kokoro-js");
    try {
      mod = await import("kokoro-js");
    } catch (e) {
      throw new EngineError(`the voice engine bundle failed to load (${String(e)})`);
    }
    try {
      mod.env.wasmPaths = "/kokoro/ort/"; // ORT's wasm + glue are pinned into dist/kokoro/ort/
      return await mod.KokoroTTS.from_pretrained(MODEL_ID, {
        dtype: "q8",
        device: "wasm",
        progress_callback: (p: { status?: string; loaded?: number; total?: number }) => {
          if (p.status === "progress" && p.total && onProgress) {
            onProgress({ percent: Math.min(99, Math.round(((p.loaded ?? 0) / p.total) * 100)) });
          }
        },
      });
    } catch (e) {
      ttsPromise = null;
      throw new EngineError(e instanceof Error ? e.message : String(e));
    }
  })();
  try {
    return await ttsPromise;
  } catch (e) {
    ttsPromise = null; // a later press may retry
    throw e;
  }
}

// ---------- synthesis ----------

/** Yields to the browser between sentences (MessageChannel survives tab-throttling timers). */
function yieldFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof MessageChannel === "function") {
      const ch = new MessageChannel();
      ch.port1.onmessage = () => {
        ch.port1.close();
        resolve();
      };
      ch.port2.postMessage(0);
    } else {
      setTimeout(resolve, 0);
    }
  });
}

/** Sentences, packed into ~550-character groups (one engine call each). */
function splitSpeech(text: string): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const sentences = clean.split(/(?<=[.!?…:;])\s+/);
  const groups: string[] = [];
  let buf = "";
  for (const sentence of sentences) {
    const piece = sentence.trim();
    if (!piece) continue;
    if (buf && buf.length + piece.length + 1 > 550) {
      groups.push(buf);
      buf = piece;
    } else {
      buf = buf ? `${buf} ${piece}` : piece;
    }
  }
  if (buf) groups.push(buf);
  return groups.flatMap((g) => (g.length > 1200 ? hardSlices(g, 900) : [g]));
}

function hardSlices(text: string, size: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < text.length; i += size) {
    let end = Math.min(text.length, i + size);
    if (end < text.length) {
      const sp = text.lastIndexOf(" ", end);
      if (sp > i + size * 0.5) end = sp;
    }
    const slice = text.slice(i, end).trim();
    if (slice) out.push(slice);
  }
  return out;
}

function floatTo16(f32: Float32Array): Int16Array {
  const out = new Int16Array(f32.length);
  for (let i = 0; i < f32.length; i++) {
    const s = Math.max(-1, Math.min(1, f32[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

function extractF32(raw: unknown): Float32Array {
  const a = (raw as { audio?: unknown })?.audio;
  if (a instanceof Float32Array) return a;
  if (a && typeof a === "object" && (a as { audio?: unknown }).audio instanceof Float32Array) {
    return (a as { audio: Float32Array }).audio;
  }
  return new Float32Array(0);
}

function joinU8(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

type LameEncoder = { encodeBuffer(left: Int16Array): Uint8Array; flush(): Uint8Array };
type LameModule = { Mp3Encoder: new (channels: number, sampleRate: number, kbps: number) => LameEncoder };

let lamePromise: Promise<LameModule> | null = null;
async function lame(): Promise<LameModule> {
  lamePromise ??= (async () => {
    const mod = (await import("@breezystack/lamejs")) as unknown as LameModule & { default?: LameModule };
    const m = mod.Mp3Encoder ? mod : mod.default;
    if (!m?.Mp3Encoder) throw new Error("mp3 encoder missing");
    return m;
  })();
  try {
    return await lamePromise;
  } catch (e) {
    lamePromise = null;
    throw new EngineError(`the mp3 encoder failed to load (${String(e)})`, "render");
  }
}

export type ChapterResult = { index: number; mp3: Uint8Array; seconds: number };
export type SynthHooks = {
  onChapterStart?: (index: number) => void;
  onChapterProgress?: (index: number, percent: number) => void;
  onChapterDone?: (result: ChapterResult) => void;
  shouldStop?: () => boolean;
};

/** Renders chapters one at a time; every completed chapter is emitted whole. */
export async function synthesize(
  tts: TTS,
  chapters: Chapter[],
  voice: string,
  speed: number,
  hooks: SynthHooks,
): Promise<"done" | "stopped"> {
  const lameMod = await lame();
  for (let i = 0; i < chapters.length; i++) {
    if (hooks.shouldStop?.()) return "stopped";
    hooks.onChapterStart?.(i);
    const enc = new lameMod.Mp3Encoder(1, SAMPLE_RATE, 64);
    const chunks: Uint8Array[] = [];
    let samples = 0;
    const groups = splitSpeech(chapters[i].text);
    for (let g = 0; g < groups.length; g++) {
      if (hooks.shouldStop?.()) {
        const tail = enc.flush();
        if (tail.length) chunks.push(tail);
        if (chunks.length) {
          hooks.onChapterDone?.({ index: i, mp3: joinU8(chunks), seconds: samples / SAMPLE_RATE });
        }
        return "stopped";
      }
      const raw = await tts.generate(groups[g], { voice: voice as never, speed });
      const f32 = extractF32(raw);
      if (f32.length) {
        chunks.push(enc.encodeBuffer(floatTo16(f32)));
        samples += f32.length;
      }
      hooks.onChapterProgress?.(i, Math.round(((g + 1) / groups.length) * 100));
      await yieldFrame();
    }
    const tail = enc.flush();
    if (tail.length) chunks.push(tail);
    hooks.onChapterDone?.({ index: i, mp3: joinU8(chunks), seconds: samples / SAMPLE_RATE });
    await yieldFrame();
  }
  return "done";
}

/** A short clip (first few sentence groups) for auditioning a voice. */
export async function renderPreview(
  tts: TTS,
  text: string,
  voice: string,
  speed: number,
): Promise<{ mp3: Uint8Array; seconds: number }> {
  const lameMod = await lame();
  const groups = splitSpeech(text).slice(0, 3);
  if (!groups.length) throw new EngineError("nothing to preview", "render");
  const enc = new lameMod.Mp3Encoder(1, SAMPLE_RATE, 64);
  const chunks: Uint8Array[] = [];
  let samples = 0;
  for (const g of groups) {
    const raw = await tts.generate(g, { voice: voice as never, speed });
    const f32 = extractF32(raw);
    if (f32.length) {
      chunks.push(enc.encodeBuffer(floatTo16(f32)));
      samples += f32.length;
    }
    await yieldFrame();
  }
  const tail = enc.flush();
  if (tail.length) chunks.push(tail);
  return { mp3: joinU8(chunks), seconds: samples / SAMPLE_RATE };
}

export async function buildZip(files: { name: string; data: Uint8Array }[]): Promise<Uint8Array> {
  const { zipSync } = await import("fflate");
  const map: Record<string, [Uint8Array, { level: 0 }]> = {};
  for (const f of files) map[f.name] = [f.data, { level: 0 }];
  return zipSync(map, { level: 0 });
}
