// Renders the tool's own sample in the deployed page, downloads the MP3 it
// produced, decodes it in a real AudioContext and measures peak/RMS/duration.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";

const BASE = (process.env.SHIPSITE_URL || "http://localhost:4173").replace(/\/+$/, "");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
let okAll = true;
try {
  await page.goto(BASE + "/", { waitUntil: "load" });
  await page.locator('[data-tool-action="primary"]').click();
  const t0 = Date.now();
  let done = false;
  while (Date.now() - t0 < 480000) {
    const s = await page.evaluate(() => ({
      state: document.querySelector('form[data-capability="audiobook-maker"]')?.getAttribute("data-state"),
      status: document.querySelector(".abm-status")?.textContent?.trim().slice(0, 80) || "",
      summary: document.querySelector(".abm-summary")?.textContent?.trim().slice(0, 80) || "",
    }));
    if (s.state === "error") throw new Error("tool errored: " + s.status);
    if ((s.state === "success" || s.state === "result") && s.summary) { done = true; break; }
    await page.waitForTimeout(2000);
  }
  if (!done) throw new Error("sample render never finished");
  const summary = await page.locator(".abm-summary").textContent();
  const m = summary.match(/(\d+):(\d{1,2})(?::(\d{2}))?/);
  const uiDur = m ? (m[3] !== undefined ? +m[1] * 3600 + +m[2] * 60 + +m[3] : +m[1] * 60 + +m[2]) : 0;

  const [d] = await Promise.all([
    page.waitForEvent("download", { timeout: 25000 }),
    page.locator('.abm-download[href^="blob"]').first().click(),
  ]);
  const p = await d.path();
  const b64 = readFileSync(p).toString("base64");
  const stats = await page.evaluate(async (b64) => {
    const bin = atob(b64);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 22050 });
    const buf = await ctx.decodeAudioData(u8.buffer);
    const ch = buf.getChannelData(0);
    let peak = 0, sum = 0;
    for (let i = 0; i < ch.length; i++) { const a = Math.abs(ch[i]); if (a > peak) peak = a; sum += ch[i] * ch[i]; }
    ctx.close();
    return { seconds: buf.duration, peak, rms: Math.sqrt(sum / ch.length), channels: buf.numberOfChannels, rate: buf.sampleRate };
  }, b64);
  const peakDb = 20 * Math.log10(Math.max(stats.peak, 1e-9));
  const rmsDb = 20 * Math.log10(Math.max(stats.rms, 1e-9));
  const peakOk = peakDb <= -0.1 && peakDb >= -40;
  const rmsOk = rmsDb <= -5 && rmsDb >= -42;
  const durOk = uiDur > 0 && Math.abs(stats.seconds - uiDur) < Math.max(4, uiDur * 0.25);
  const rateOk = stats.rate === 22050 && stats.channels === 1;
  console.log(`MEASURE {"name":"sample mp3 peak","ok":${peakOk},"value":${peakDb.toFixed(1)},"unit":"dBFS","detail":"bounds -40..-0.1"}`);
  console.log(`MEASURE {"name":"sample mp3 rms","ok":${rmsOk},"value":${rmsDb.toFixed(1)},"unit":"dBFS","detail":"bounds -42..-5"}`);
  console.log(`MEASURE {"name":"sample mp3 duration vs UI","ok":${durOk},"value":${stats.seconds.toFixed(1)},"unit":"s","detail":"UI shows ${uiDur}s, 22050Hz mono=${rateOk}"}`);
  okAll = peakOk && rmsOk && durOk && rateOk;
} catch (e) {
  console.log(`MEASURE {"name":"audio quality","ok":false,"value":0,"unit":"","detail":"${String(e).slice(0, 90)}"}`);
  okAll = false;
}
await browser.close();
process.exit(okAll ? 0 : 1);
