// Postbuild: pins Audiobook Maker's browser TTS runtime into dist/kokoro/.
//
// The engine (kokoro-js) hard-codes huggingface.co URLs for the model, the
// tokenizer and the voice bins. The site mirrors those files at its own origin
// (the page's fetch shim redirects the engine there) so a visitor never
// depends on a third-party host while their audiobook renders. The big model
// is split into parts because a Cloudflare static asset must stay under 25 MB.
//
// Every file is verified against the sha256 recorded when the pin was made;
// any mismatch fails the build instead of shipping a silently different model.

import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const COMMIT = "1939ad2a8e416c0acfeecc08a694d14ef25f2231";
const HF = `https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/${COMMIT}`;
const DIST = "dist/kokoro";
// Dev convenience only: a copy fetched once this run. Never committed; on a
// clean checkout the script simply downloads from the pinned URLs.
const CACHE = ".cache/kokoro-mirror";
const PART_BYTES = 20 * 1024 * 1024; // keep each Cloudflare asset under 25 MB

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

const FILES = [
  { url: `${HF}/config.json`, out: "hub/main/config.json", bytes: 44, sha256: "df34b4f930b23447cd4dc410fabfb42eb3f24e803e6c3f97d618fb359380a36f" },
  { url: `${HF}/tokenizer.json`, out: "hub/main/tokenizer.json", bytes: 3497, sha256: "77a02c8e164413299b4b4c403b14f8e0e1c1b727db4d46a09d6327b861060a34" },
  { url: `${HF}/tokenizer_config.json`, out: "hub/main/tokenizer_config.json", bytes: 113, sha256: "be1cb066d6ef6b074b3f15e6a6dd21ac88ff3cdaedf325f0aaed686c70f75d20" },
  { url: `${HF}/onnx/model_quantized.onnx`, out: "hub/main/onnx/model_quantized.onnx", bytes: 92361116, sha256: "fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478", split: true },
  { url: `${HF}/voices/af_heart.bin`, out: "hub/main/voices/af_heart.bin", bytes: 522240, sha256: "d583ccff3cdca2f7fae535cb998ac07e9fcb90f09737b9a41fa2734ec44a8f0b" },
  { url: `${HF}/voices/af_bella.bin`, out: "hub/main/voices/af_bella.bin", bytes: 522240, sha256: "f69d836209b78eb8c66e75e3cda491e26ea838a3674257e9d4e5703cbaf55c8b" },
  { url: `${HF}/voices/am_michael.bin`, out: "hub/main/voices/am_michael.bin", bytes: 522240, sha256: "1d1f21dd8da39c30705cd4c75d039d265e9bc4a2a93ed09bc9e1b1225eb95ba1" },
  { url: `${HF}/voices/bm_george.bin`, out: "hub/main/voices/bm_george.bin", bytes: 522240, sha256: "c4b235a4c1f2cd3b939fed08b899ce9385638b763f7b73a59616c4fc9bd6c9bc" },
  { from: "node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.mjs", out: "ort/ort-wasm-simd-threaded.jsep.mjs", bytes: 44484, sha256: "08fb86ec433c78bfb032c5d84a68b8e8e5a8d81268fa39e24314179a5767a5b9" },
  { from: "node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm", out: "ort/ort-wasm-simd-threaded.jsep.wasm", bytes: 21596019, sha256: "c46655e8a94afc45338d4cb2b840475f88e5012d524509916e505079c00bfa39" },
];

async function loadBuffer(entry) {
  // 1. an earlier build of this run may have cached the file already
  const cachePath = join(CACHE, entry.out);
  if (existsSync(cachePath)) {
    const buf = readFileSync(cachePath);
    if (buf.length === entry.bytes && sha256(buf) === entry.sha256) return buf;
  }
  // 2. a previous run of this build already wrote it into dist/
  const distPath = join(DIST, entry.out);
  if (existsSync(distPath) && !entry.split) {
    const buf = readFileSync(distPath);
    if (buf.length === entry.bytes && sha256(buf) === entry.sha256) return buf;
  }
  // 3. a WASM engine file ships in the installed onnxruntime-web package
  if (entry.from) {
    const buf = readFileSync(entry.from);
    if (buf.length !== entry.bytes || sha256(buf) !== entry.sha256) {
      throw new Error(`checksum mismatch for ${entry.from}: got ${buf.length}B ${sha256(buf)}`);
    }
    mkdirSync(join(CACHE, entry.out, ".."), { recursive: true });
    writeFileSync(cachePath, buf);
    return buf;
  }
  // 4. download from the pinned URL
  const res = await fetch(entry.url, { redirect: "follow" });
  if (!res.ok) throw new Error(`download failed ${res.status} for ${entry.url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length !== entry.bytes || sha256(buf) !== entry.sha256) {
    throw new Error(`checksum mismatch for ${entry.url}: got ${buf.length}B ${sha256(buf)}`);
  }
  mkdirSync(join(CACHE, entry.out, ".."), { recursive: true });
  writeFileSync(cachePath, buf);
  return buf;
}

const manifest = [];

for (const entry of FILES) {
  const buf = await loadBuffer(entry);
  const outPath = join(DIST, entry.out);
  mkdirSync(join(outPath, ".."), { recursive: true });
  if (entry.split) {
    const parts = [];
    for (let offset = 0, i = 0; offset < buf.length; offset += PART_BYTES, i++) {
      const slice = buf.subarray(offset, Math.min(offset + PART_BYTES, buf.length));
      const name = `${entry.out}.part${i}`;
      writeFileSync(join(DIST, name), slice);
      parts.push({ path: `model_quantized.onnx.part${i}`, bytes: slice.length, sha256: sha256(slice) });
    }
    const partsManifest = { version: 1, file: "onnx/model_quantized.onnx", bytes: buf.length, sha256: entry.sha256, parts };
    writeFileSync(join(DIST, "hub/main/onnx/model_quantized.onnx.parts.json"), JSON.stringify(partsManifest));
    manifest.push({ url: entry.url, out: `${entry.out} → ${parts.length} parts`, bytes: buf.length, sha256: entry.sha256 });
    console.log(`pinned ${entry.out} (${buf.length}B in ${parts.length} parts, sha256 ${entry.sha256.slice(0, 12)}…)`);
  } else {
    writeFileSync(outPath, buf);
    manifest.push({ url: entry.url ?? entry.from, out: entry.out, bytes: buf.length, sha256: entry.sha256 });
    console.log(`pinned ${entry.out} (${buf.length}B, sha256 ${entry.sha256.slice(0, 12)}…)`);
  }
}

writeFileSync(join(DIST, "MANIFEST.json"), JSON.stringify({ version: 1, commit: COMMIT, files: manifest }, null, 2));
console.log(`kokoro runtime pinned into ${DIST}/ (${FILES.length} files)`);
