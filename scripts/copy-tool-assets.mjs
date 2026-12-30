// Prebuild: copies the pdf.js worker the tool loads at runtime (workerSrc)
// into public/pdfjs/. The library's cmaps, standard fonts and wasm are copied
// by the platform's copy-pdf-assets.mjs once a source file imports pdfjs-dist.

import { copyFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";

const candidates = [
  "node_modules/pdfjs-dist/build/pdf.worker.min.mjs",
  "node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs",
];

const src = candidates.find((p) => existsSync(p));
if (!src) {
  console.error(`pdf.js worker not found; looked in: ${readdirSync("node_modules/pdfjs-dist/build").join(", ")}`);
  process.exit(1);
}

mkdirSync("public/pdfjs", { recursive: true });
copyFileSync(src, "public/pdfjs/pdf.worker.min.mjs");
console.log(`copied ${src} → public/pdfjs/pdf.worker.min.mjs`);
