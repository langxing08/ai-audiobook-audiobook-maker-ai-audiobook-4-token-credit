// Chapter parsing for Audiobook Maker — EPUB (a zip of XHTML), PDF (text
// layer) and plain text. Everything here runs in the visitor's browser; the
// file never leaves the device.

import { strFromU8, unzipSync } from "fflate";

export type Chapter = { title: string; text: string };
export type ParseErrorCode =
  | "unsupported"
  | "encrypted"
  | "no_text"
  | "empty"
  | "too_long"
  | "too_large";

/** The browser tool's own render cap (the cloud plans take longer books). */
export const MAX_RENDER_CHARS = 300_000;
const MAX_FILE_BYTES = 20 * 1024 * 1024;

export class BookParseError extends Error {
  code: ParseErrorCode;
  constructor(code: ParseErrorCode) {
    super(code);
    this.name = "BookParseError";
    this.code = code;
  }
}

const HEAD_RE =
  /^\s*(?:#{1,3}\s+)?((chapter|part|prologue|epilogue)\b[\s.:—–-]*\S.{0,70}|[IVXLC\u2160-\u217f]{1,12})\s*$/i;

function isHeading(line: string): boolean {
  const l = line.trim();
  if (!l || l.length > 80) return false;
  return HEAD_RE.test(l);
}

function cleanTitle(line: string): string {
  return line.replace(/^#{1,3}\s*/, "").replace(/\s+/g, " ").trim();
}

/** Split raw text into chapters on standalone chapter/part-style headings. */
export function chaptersFromText(raw: string): Chapter[] {
  const paras = raw
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const collected: { title: string; paras: string[] }[] = [];
  let cur: { title: string; paras: string[] } | null = null;

  for (const para of paras) {
    const lines = para.split("\n").map((s) => s.trim()).filter(Boolean);
    // A heading can sit on its own line anywhere in a pasted paragraph (books
    // pasted from PDFs rarely keep a blank line before "Chapter 2"), so scan
    // every line, not just the first.
    let buf: string[] = [];
    const flush = () => {
      const t = buf.join(" ").trim();
      buf = [];
      if (!t) return;
      if (!cur) {
        cur = { title: "", paras: [] };
        collected.push(cur);
      }
      cur.paras.push(t);
    };
    for (const line of lines) {
      if (isHeading(line)) {
        flush();
        cur = { title: cleanTitle(line), paras: [] };
        collected.push(cur);
        continue;
      }
      buf.push(line);
    }
    flush();
  }

  const out: Chapter[] = [];
  for (const [i, c] of collected.entries()) {
    const text = c.paras.join("\n\n").trim();
    if (!text) continue;
    out.push({ title: c.title || `Chapter ${i + 1}`, text });
  }
  const total = out.reduce((n, c) => n + c.text.length, 0);
  if (total > MAX_RENDER_CHARS) throw new BookParseError("too_long");
  if (!out.length) throw new BookParseError("unsupported");
  return out;
}

export async function parseBookFile(file: File): Promise<Chapter[]> {
  if (file.size > MAX_FILE_BYTES) throw new BookParseError("too_large");
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  const isZip = head[0] === 0x50 && head[1] === 0x4b; // "PK"
  const isPdf = head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46; // "%PDF"
  const name = file.name.toLowerCase();
  const buf = new Uint8Array(await file.arrayBuffer());

  if (name.endsWith(".epub") || (isZip && !name.endsWith(".txt") && !name.endsWith(".md"))) {
    if (!isZip) throw new BookParseError("unsupported");
    return parseEpub(buf);
  }
  if (name.endsWith(".pdf") || isPdf) {
    if (!isPdf) throw new BookParseError("unsupported");
    return parsePdf(buf);
  }
  if (name.endsWith(".txt") || name.endsWith(".md") || name.endsWith(".text")) {
    return chaptersFromText(decodeText(buf));
  }
  throw new BookParseError("unsupported");
}

function decodeText(buf: Uint8Array): string {
  return new TextDecoder("utf-8").decode(buf).replace(/^\uFEFF/, "");
}

// ---------- EPUB ----------

function xmlDoc(str: string): Document {
  const doc = new DOMParser().parseFromString(str, "application/xml");
  if (doc.querySelector("parsererror")) throw new BookParseError("unsupported");
  return doc;
}

function resolveHref(baseDir: string, href: string): string {
  const parts = (baseDir + href).split("/");
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return out.join("/");
}

function parseEpub(buf: Uint8Array): Chapter[] {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(buf);
  } catch {
    throw new BookParseError("unsupported");
  }
  const containerKey = Object.keys(entries).find((k) => k === "META-INF/container.xml");
  if (!containerKey) throw new BookParseError("unsupported");
  const opfPath = xmlDoc(strFromU8(entries[containerKey]))
    .querySelector("rootfile")
    ?.getAttribute("full-path");
  if (!opfPath || !entries[opfPath]) throw new BookParseError("unsupported");

  const baseDir = opfPath.includes("/") ? opfPath.slice(0, opfPath.lastIndexOf("/") + 1) : "";
  const opf = xmlDoc(strFromU8(entries[opfPath]));
  const manifest = new Map<string, { href: string; type: string }>();
  for (const item of Array.from(opf.querySelectorAll("manifest > item"))) {
    const id = item.getAttribute("id");
    const href = item.getAttribute("href");
    if (id && href) manifest.set(id, { href, type: item.getAttribute("media-type") ?? "" });
  }
  const spineIds = Array.from(opf.querySelectorAll("spine > itemref"))
    .map((el) => el.getAttribute("idref"))
    .filter((id): id is string => Boolean(id));

  const chapters: Chapter[] = [];
  for (const id of spineIds) {
    const item = manifest.get(id);
    if (!item) continue;
    const looksHtml = /xhtml|html/i.test(item.type) || /\.(x?html|htm)$/i.test(item.href);
    if (!looksHtml) continue;
    const entry = entries[resolveHref(baseDir, item.href)] ?? entries[item.href];
    if (!entry) continue;
    const html = strFromU8(entry);
    let doc = new DOMParser().parseFromString(html, "application/xhtml+xml");
    if (doc.querySelector("parsererror")) doc = new DOMParser().parseFromString(html, "text/html");
    const body = doc.body ?? doc.documentElement;
    if (!body) continue;
    const text = extractBodyText(body);
    if (text.replace(/\s/g, "").length < 40) continue; // cover, toc, image-only pages
    const heading = body.querySelector("h1, h2, h3")?.textContent?.trim() ?? "";
    const title = heading || doc.querySelector("title")?.textContent?.trim() || `Chapter ${chapters.length + 1}`;
    chapters.push({ title: title.replace(/\s+/g, " ").slice(0, 120), text });
  }

  const total = chapters.reduce((n, c) => n + c.text.length, 0);
  if (total > MAX_RENDER_CHARS) throw new BookParseError("too_long");
  if (!chapters.length) throw new BookParseError("unsupported");
  return chapters;
}

/** Block-level text extraction; a taken block is not walked into again. */
function extractBodyText(root: Element): string {
  const out: string[] = [];
  const BLOCK = /^(p|h[1-6]|blockquote|li|dd|dt|pre|figcaption)$/;
  const walk = (el: Element) => {
    for (const child of Array.from(el.children)) {
      const tag = child.tagName.toLowerCase();
      if (tag === "script" || tag === "style" || tag === "head" || tag === "nav") continue;
      const text = (child.textContent ?? "").replace(/\s+/g, " ").trim();
      if (BLOCK.test(tag)) {
        if (text) out.push(text);
      } else if (child.children.length === 0) {
        if (text) out.push(text);
      } else {
        walk(child);
      }
    }
  };
  walk(root);
  return out.join("\n\n");
}

// ---------- PDF ----------

async function parsePdf(buf: Uint8Array): Promise<Chapter[]> {
  let pdfjs: typeof import("pdfjs-dist");
  try {
    pdfjs = await import("pdfjs-dist");
  } catch {
    throw new BookParseError("unsupported");
  }
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
  const task = pdfjs.getDocument({ data: buf.slice() });
  let doc: Awaited<ReturnType<typeof pdfjs.getDocument>["promise"]>;
  try {
    doc = await task.promise;
  } catch (e) {
    if (e && typeof e === "object" && (e as { name?: string }).name === "PasswordException") {
      throw new BookParseError("encrypted");
    }
    throw new BookParseError("unsupported");
  }
  try {
    const lines: string[] = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      let line = "";
      for (const item of content.items) {
        if (!("str" in item)) continue;
        line += item.str;
        if (item.hasEOL) {
          lines.push(line.replace(/\s+/g, " ").trim());
          line = "";
        }
      }
      if (line.trim()) lines.push(line.replace(/\s+/g, " ").trim());
      page.cleanup();
    }
    const text = linesToParas(lines).join("\n\n");
    if (text.replace(/\s/g, "").length < 40) throw new BookParseError("no_text");
    const chapters = chaptersFromText(text);
    if (!chapters.length) throw new BookParseError("unsupported");
    return chapters;
  } finally {
    void task.destroy();
  }
}

/** Visual lines → paragraphs: break at blank lines, headings and long runs. */
function linesToParas(lines: string[]): string[] {
  const paras: string[] = [];
  let buf: string[] = [];
  const flush = () => {
    const t = buf.join(" ").replace(/\s+/g, " ").trim();
    if (t) paras.push(t);
    buf = [];
  };
  for (const line of lines) {
    if (!line) {
      flush();
      continue;
    }
    if (buf.length && isHeading(line)) flush();
    buf.push(line);
    const joined = buf.join(" ");
    if (joined.length > 480 && /[.!?:;»"”'’)\]]$/.test(line)) flush();
    else if (buf.length > 14) flush();
  }
  flush();
  return paras;
}
