// Site's own live-use script. Runs on the deployed preview against a real build.
// Chromium: real fixtures first (32-page PDF, full short story), stop-early for
// a usable result, then the full sample flow, the phone run, contact, pages.
// WebKit: lean core flow (sample build, downloads, play, pages, contact).
import { chromium, webkit } from "playwright";
import { readFileSync } from "node:fs";
import path from "node:path";

const BASE = (process.env.SHIPSITE_URL || "http://localhost:4173").replace(/\/+$/, "");
const BROWSER = process.env.SHIPSITE_BROWSER || "chromium";
const CHROMIUM = BROWSER === "chromium";

const R = { controls: [], downloads: [], overflow: [], consoleErrors: [], failedRequests: [] };
const ctl = (name, ok, detail = "") => R.controls.push({ name, ok: !!ok, detail: String(detail).slice(0, 140) });
const dlc = (name, ok, type, bytes) => R.downloads.push({ name, ok, type, bytes });
let realInput = null;
let phone = null;

let fixtures = null;
try { fixtures = JSON.parse(process.env.SHIPSITE_FIXTURES || "null"); } catch {}
function fixturePath(input) {
  if (!fixtures) return null;
  const a = (fixtures.assignments || []).find((x) => x.tool === "audiobook-maker" && x.input === input);
  if (!a || !fixtures.fixtures?.[a.fixture]) return null;
  return path.join(process.cwd(), fixtures.dir, fixtures.fixtures[a.fixture].file);
}
const fixtureId = (input) =>
  (fixtures?.assignments || []).find((x) => x.tool === "audiobook-maker" && x.input === input)?.fixture || input;

const consoleErrs = [];
const failed = [];
function wire(page) {
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const t = m.text();
    if (t.includes("Report Only") || t.includes("report-only")) return;
    consoleErrs.push(t.slice(0, 160));
  });
  page.on("requestfailed", (r) => {
    if (r.url().startsWith(BASE)) failed.push(`${r.url().slice(BASE.length) || "/"} ${r.failure()?.errorText || "failed"}`);
  });
  page.on("response", (res) => {
    if (res.url().startsWith(BASE) && res.status() >= 400) failed.push(`${res.url().slice(BASE.length) || "/"} ${res.status()}`);
  });
}

const readTool = (page) =>
  page.evaluate(() => {
    const form = document.querySelector('form[data-capability="audiobook-maker"]');
    const st = document.querySelector(".abm-status");
    const txt = st?.textContent || "";
    return {
      state: form?.getAttribute("data-state") || "?",
      error: form?.getAttribute("data-error") || "",
      status: txt.trim().slice(0, 90),
      percent: Number((txt.match(/(\d+)%/) || [])[1] ?? -1),
      rows: document.querySelectorAll(".abm-chapter-row").length,
      done: document.querySelectorAll('.abm-chapter-row[data-status="done"]').length,
      primary: document.querySelector('[data-tool-action="primary"]')?.textContent?.trim().slice(0, 40) || "",
      disabled: document.querySelector('[data-tool-action="primary"]')?.getAttribute("aria-disabled") || "",
      summary: document.querySelector(".abm-summary")?.textContent?.trim().slice(0, 90) || "",
      textarea: document.querySelector("textarea")?.value.slice(0, 40) || "",
    };
  });

async function waitTool(page, pred, timeoutMs) {
  const t0 = Date.now();
  let last = "", lastPct = -9, changed = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const s = await readTool(page);
    if (s.state === "error") return { ok: false, s, reason: `error ${s.error}: ${s.status}` };
    if (pred(s)) return { ok: true, s };
    if (s.state === "working" && s.status === last && s.percent === lastPct) {
      if (Date.now() - changed > 120000) return { ok: false, s, reason: `stuck 2min at "${s.status}"` };
    } else { last = s.status; lastPct = s.percent; changed = Date.now(); }
    await page.waitForTimeout(1500);
  }
  return { ok: false, s: await readTool(page), reason: "timeout" };
}

async function runJob(page, { stopMs = 0, timeoutMs = 480000 } = {}) {
  await page.locator('[data-tool-action="primary"]').click();
  const started = await waitTool(page, (s) => s.rows > 0 && s.percent >= 0, timeoutMs);
  if (!started.ok) return started;
  if (stopMs > 0) {
    await page.waitForTimeout(stopMs);
    await page.locator('[data-tool-action="primary"]').click(); // the button is Stop now
    return waitTool(page, (s) => s.state === "result" || s.state === "success", 120000);
  }
  return waitTool(page, (s) => s.state === "success" || s.state === "result", timeoutMs);
}

function mp3Magic(head) {
  return (head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0);
}
async function grab(page, selector, name, okFn, label) {
  try {
    const loc = page.locator(selector).first();
    await loc.waitFor({ state: "visible", timeout: 10000 });
    const [d] = await Promise.all([page.waitForEvent("download", { timeout: 25000 }), loc.click()]);
    const p = await d.path();
    const buf = readFileSync(p);
    const head = buf.subarray(0, 4);
    const ok = okFn(head, buf.length);
    dlc(name, ok, label, buf.length);
    return { ok, bytes: buf.length };
  } catch (e) {
    dlc(name, false, label + " (" + String(e).slice(0, 60) + ")", 0);
    return { ok: false, bytes: 0 };
  }
}
const isMp3 = (head) => mp3Magic(head);
const isZip = (head) => head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04;

function parseDur(s) {
  const m = s.match(/(\d+):(\d{1,2})(?::(\d{2}))?/);
  if (!m) return 0;
  if (m[3] !== undefined) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  return Number(m[1]) * 60 + Number(m[2]);
}

async function checkOverflow(page, label) {
  const o = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const sw = document.documentElement.scrollWidth;
    const bad = [];
    document.querySelectorAll("body *").forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && (r.right > vw + 0.5 || r.left < -0.5))
        bad.push(el.tagName.toLowerCase() + "." + String(el.className).split(" ").slice(0, 2).join(".") + " w" + Math.round(r.width));
    });
    return { vw, sw, bad: bad.slice(0, 6) };
  });
  if (o.sw > o.vw + 1 || o.bad.length) R.overflow.push(`${label} sw=${o.sw}/${o.vw} ${o.bad.join("; ")}`);
  return o;
}

async function playPauseCheck(page) {
  const main = () => page.evaluate(() => {
    const a = document.querySelectorAll("audio")[0];
    return { paused: a?.paused, t: a?.currentTime || 0, dur: a?.duration || 0 };
  });
  await page.locator(".abm-play").click();
  await page.waitForTimeout(1200);
  const on = await main();
  const pressed = await page.locator(".abm-play").getAttribute("aria-pressed");
  await page.locator(".abm-play").click();
  await page.waitForTimeout(300);
  const off = await main();
  const ok = on.paused === false && on.t > 0 && pressed === "true" && off.paused === true;
  return { ok, detail: `playing t=${on.t.toFixed(1)}s pressed=${pressed} pausedAfter=${off.paused}` };
}

async function seekCheck(page) {
  const r = await page.evaluate(() => {
    const seek = document.querySelector(".abm-seek");
    const a = document.querySelectorAll("audio")[0];
    if (!seek || !a || !(a.duration > 4)) return { ok: false, why: "no media" };
    const target = Math.round(a.duration * 0.6 * 10) / 10;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    setter.call(seek, target);
    seek.dispatchEvent(new Event("input", { bubbles: true }));
    seek.dispatchEvent(new Event("change", { bubbles: true }));
    return { ok: true, target, at: a.currentTime };
  });
  if (!r.ok) return { ok: false, detail: r.why };
  await page.waitForTimeout(400);
  const now = await page.evaluate(() => document.querySelectorAll("audio")[0].currentTime);
  const ok = Math.abs(now - r.target) < 2.5;
  return { ok, detail: `seek→${r.target}s audio=${now.toFixed(1)}s` };
}

async function sampleFlow(page, tag) {
  // A clean load restores the sample text's pre-filled state (Chromium arrives
  // warm from the real-input run; WebKit re-navigates the same page).
  await page.goto(BASE + "/", { waitUntil: "load", timeout: 60000 });
  // Ready at load: the sample text ships pre-filled, so the primary is armed
  // with the action as its verb.
  const s0 = await readTool(page);
  ctl(`${tag} ready-at-load`, s0.disabled === "" && s0.primary.length > 0, `aria-disabled=${s0.disabled} label="${s0.primary}"`);
  // Not-ready state: empty the input, press primary -> it answers by focusing
  // the textarea and keeps aria-disabled until there is text again.
  await page.fill("textarea", "");
  await page.waitForTimeout(250);
  const s0b = await readTool(page);
  ctl(`${tag} not-ready-state`, s0b.disabled === "true", `aria-disabled=${s0b.disabled} label="${s0b.primary}"`);
  await page.locator('[data-tool-action="primary"]').click();
  await page.waitForTimeout(300);
  const focused = await page.evaluate(() => document.activeElement?.tagName === "TEXTAREA");
  ctl(`${tag} not-ready-press`, focused, "press focuses the empty text field");
  // Sample control (P51: present and enabled, restarts the flow)
  await page.locator('p[data-shipsite-sample] button').click();
  const s1 = await readTool(page);
  ctl(`${tag} try-sample`, s1.textarea.includes("lighthouse"), `textarea="${s1.textarea}"`);
  // Voice select
  await page.locator('[data-tool-input="voice"]').selectOption("bm_george");
  const v = await page.locator('[data-tool-input="voice"]').inputValue();
  ctl(`${tag} voice-select`, v === "bm_george", `value=${v}`);
  // More options -> speed slider with visible value
  await page.locator(".abm-more").first().evaluate((d) => d.setAttribute("open", ""));
  await page.locator('input[type="range"].abm-speed, .abm-speed input[type="range"]').first().focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
  const speedOut = await page.locator(".abm-more output").textContent();
  ctl(`${tag} speed-slider`, /1\.[3-9]/.test(speedOut || ""), `output=${speedOut}`);
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowLeft");
  // Build the sample (engine already warm in this page)
  const t0 = Date.now();
  const job = await runJob(page, { timeoutMs: 480000 });
  const secs = Math.round((Date.now() - t0) / 1000);
  ctl(`${tag} build`, job.ok && job.s.state === "success" && job.s.done >= 2,
    job.ok ? `${job.s.done}/${job.s.rows} chapters in ${secs}s — ${job.s.summary}` : job.reason);
  if (!job.ok) return false;
  // Chapter select
  const btns = page.locator(".abm-chapter");
  await btns.nth(1).click();
  const pressed = await page.evaluate(() =>
    [...document.querySelectorAll(".abm-chapter")].map((b) => b.getAttribute("aria-pressed")));
  ctl(`${tag} chapter-select`, pressed[1] === "true" && pressed[0] === "false", pressed.join(","));
  // Downloads: one chapter, full MP3, ZIP; duration sanity against the summary
  const uiDur = parseDur(job.s.summary);
  const ch = await grab(page, ".abm-chapter-dl", `${tag}-chapter-mp3`, isMp3, "MP3");
  const full = await grab(page, '.abm-download[href^="blob"]', `${tag}-mp3`, isMp3, "MP3");
  const zip = await grab(page, '.abm-download[href*="zip"], a[download$=".zip"]', `${tag}-zip`, isZip, "ZIP");
  const durOk = full.bytes > 0 && uiDur > 0 && Math.abs(full.bytes / 8000 - uiDur) < Math.max(4, uiDur * 0.25);
  ctl(`${tag} duration-vs-file`, durOk, `ui=${uiDur}s file≈${Math.round(full.bytes / 8000)}s (64kbps)`);
  // Player: play/pause twice, seek
  const pp = await playPauseCheck(page);
  ctl(`${tag} play-pause`, pp.ok, pp.detail);
  const sk = await seekCheck(page);
  ctl(`${tag} seek`, sk.ok, sk.detail);
  // Preview: play then pause
  const pvOk = await (async () => {
    await page.locator("button.ss-secondary").first().click();
    const t0 = Date.now();
    while (Date.now() - t0 < 60000) {
      const st = await page.evaluate(() => {
        const a = document.querySelectorAll("audio")[1];
        const b = document.querySelector("button.ss-secondary");
        return { paused: a ? a.paused : null, t: a?.currentTime || 0, label: b?.textContent?.trim() };
      });
      if (st.paused === false && st.t > 0) {
        await page.locator("button.ss-secondary").first().click();
        await page.waitForTimeout(300);
        const off = await page.evaluate(() => document.querySelectorAll("audio")[1].paused);
        return { ok: off === true, detail: `preview played ${st.t.toFixed(1)}s then paused=${off}` };
      }
      await page.waitForTimeout(1500);
    }
    return { ok: false, detail: "preview never played" };
  })();
  ctl(`${tag} preview-play-pause`, pvOk.ok, pvOk.detail);
  // First screen at desktop: inputs, primary, result, downloads inside the fold
  if (tag === "sample") {
    const f = await page.evaluate(() => {
      const vh = window.innerHeight;
      const q = { textarea: "textarea", primary: '[data-tool-action="primary"]', result: ".abm-output", settings: ".abm-controls-row", download: ".abm-download" };
      const parts = [];
      let ok = true;
      for (const [k, sel] of Object.entries(q)) {
        const el = document.querySelector(sel);
        const b = el ? Math.round(el.getBoundingClientRect().bottom) : -1;
        if (b < 0 || b > vh) ok = false;
        parts.push(`${k}:${b}`);
      }
      return { vh, ok, parts: parts.join(" ") };
    });
    ctl("first-screen-1440", f.ok, `vh=${f.vh} bottoms ${f.parts}`);
  }
  // Sample stays usable after a run (P51)
  await page.locator('p[data-shipsite-sample] button').click();
  const s2 = await readTool(page);
  ctl(`${tag} sample-after-run`, s2.textarea.includes("lighthouse"), `textarea="${s2.textarea}"`);
  return true;
}

async function contactCheck(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  wire(page);
  await page.goto(BASE + "/contact/", { waitUntil: "load" });
  const before = await page.locator('[data-shipsite-status]').textContent();
  await page.fill('input[name="email"]', "verify-live@example.com");
  await page.fill('textarea[name="message"]', "Automated live check: please ignore this message.");
  await page.locator('button[type="submit"]').click();
  let after = "";
  const t0 = Date.now();
  while (Date.now() - t0 < 20000) {
    await page.waitForTimeout(1200);
    after = (await page.locator('[data-shipsite-status]').textContent()) || "";
    if (after.trim() && after !== before) break;
  }
  const ok = after.trim().length > 3 && after !== before && !/fail|error|could not/i.test(after);
  ctl("contact-form", ok, `status="${after.trim().slice(0, 60)}"`);
  await checkOverflow(page, "contact 1280");
  await page.close();
}

async function pagesCheck(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  wire(page);
  for (const route of ["/", "/pricing/", "/contact/", "/privacy/", "/terms/", "/cookies/", "/refund/"]) {
    const res = await page.goto(BASE + route, { waitUntil: "load", timeout: 45000 });
    const ok = !!res && res.status() < 400;
    const h1 = await page.locator("h1").first().textContent().catch(() => "");
    ctl(`page ${route}`, ok && !!h1?.trim(), `${res ? res.status() : "no-res"} h1="${(h1 || "").trim().slice(0, 40)}"`);
    await checkOverflow(page, route + " 1280");
  }
  await page.close();
}

const browser = CHROMIUM ? await chromium.launch() : await webkit.launch();

if (CHROMIUM) {
  // ---- Real fixtures first ----
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  wire(page);
  const t0 = Date.now();
  const pdfPath = fixturePath("source");
  const txtPath = fixturePath("text");
  let ok = true;
  const notes = [];
  try {
    if (pdfPath) {
      await page.goto(BASE + "/", { waitUntil: "load" });
      await page.setInputFiles('input[data-tool-input="source"]', pdfPath);
      await page.waitForTimeout(500);
      const chip = await page.locator('.abm-filechip[data-present="true"]').count();
      ctl("file-pick", chip === 1, "chip shows the PDF name");
      const job = await runJob(page, { stopMs: 90000, timeoutMs: 480000 });
      const good = job.ok && job.s.done >= 1 && (job.s.state === "result" || job.s.state === "success");
      ctl("pdf-stop-early", good, job.ok ? `${job.s.done}/${job.s.rows} done, state=${job.s.state}` : job.reason);
      ok = ok && good;
      if (good) {
        const full = await grab(page, '.abm-download[href^="blob"]', "pdf-run-mp3", isMp3, "MP3");
        const zip = await grab(page, 'a[download$=".zip"]', "pdf-run-zip", isZip, "ZIP");
        ok = ok && full.ok && zip.ok;
        notes.push(`pdf ${job.s.done}/${job.s.rows} ch, mp3 ${Math.round(full.bytes / 1024)}KB`);
      }
      await page.locator(".abm-resetrow button").click();
      await page.waitForTimeout(400);
    }
    if (txtPath) {
      const story = readFileSync(txtPath, "utf8");
      await page.fill("textarea", story);
      const job2 = await runJob(page, { stopMs: 30000, timeoutMs: 480000 });
      const good2 = job2.ok && job2.s.done >= 1;
      ctl("text-story-run", good2, job2.ok ? `${job2.s.done}/${job2.s.rows} done, ${job2.s.summary}` : job2.reason);
      ok = ok && good2;
      if (good2) notes.push(`story ${job2.s.done}/${job2.s.rows} ch`);
    }
  } catch (e) {
    ok = false;
    notes.push("threw " + String(e).slice(0, 80));
  }
  realInput = {
    tool: "audiobook-maker",
    fixtures: [fixtureId("source"), fixtureId("text")],
    ok,
    finished: true,
    seconds: Math.round((Date.now() - t0) / 1000),
    detail: notes.join("; ") || "no fixtures on this run",
  };
  // ---- Sample core flow on the same warm page ----
  await sampleFlow(page, "sample");
  await checkOverflow(page, "home 1440 after run");
  await page.close();

  // ---- Phone run: no WebGPU, touch, real input's first 30s ----
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const mp = await ctx.newPage();
  wire(mp);
  await mp.addInitScript(() => { delete Navigator.prototype.gpu; });
  try {
    await mp.goto(BASE + "/", { waitUntil: "load" });
    await checkOverflow(mp, "home 390 initial");
    const txtPath2 = fixturePath("text");
    const short = txtPath2 ? readFileSync(txtPath2, "utf8").slice(0, 600) :
      "Chapter One\nThe old lighthouse keeper rose before dawn and counted the boats returning to the harbour.\n\nChapter Two\nThe storm arrived on a Tuesday and kept everyone indoors until Friday.";
    await mp.fill("textarea", short);
    await mp.locator('[data-tool-action="primary"]').scrollIntoViewIfNeeded();
    const prim = await mp.locator('[data-tool-action="primary"]').boundingBox();
    const inFold = prim && prim.y + prim.height < 844;
    const job = await runJob(mp, { timeoutMs: 480000 });
    const resTop = await mp.evaluate(() => {
      const el = document.querySelector(".abm-output");
      return el ? Math.round(el.getBoundingClientRect().top) : -1;
    });
    const pok = job.ok && job.s.done >= 2 && inFold && resTop > 0 && resTop < 844;
    phone = { ok: pok, detail: job.ok ? `done=${job.s.done} primary@${Math.round(prim.y + prim.height)} result@${resTop}` : job.reason };
    if (job.ok) {
      const pp = await playPauseCheck(mp);
      ctl("phone-play", pp.ok, pp.detail);
    }
    await checkOverflow(mp, "home 390 after run");
  } catch (e) {
    phone = { ok: false, detail: "threw " + String(e).slice(0, 80) };
  }
  await ctx.close();

  await contactCheck(browser);
  await pagesCheck(browser);
} else {
  // WebKit: lean core flow + pages + contact
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  wire(page);
  await page.goto(BASE + "/", { waitUntil: "load" });
  const flow = await sampleFlow(page, "wk-sample");
  await checkOverflow(page, "home 1440 webkit");
  await page.close();
  if (!flow) ctl("webkit-core-flow", false, "sample build failed");
  await contactCheck(browser);
  await pagesCheck(browser);
}

await browser.close();
R.consoleErrors = consoleErrs.slice(0, 10);
R.failedRequests = failed.slice(0, 10);
const line = { controls: R.controls, downloads: R.downloads, overflow: R.overflow, consoleErrors: R.consoleErrors, failedRequests: R.failedRequests };
if (realInput) line.realInput = [realInput];
if (phone) line.phone = phone;
console.log("VERIFY_LIVE " + JSON.stringify(line));
const allOk =
  R.controls.every((c) => c.ok) &&
  R.downloads.every((d) => d.ok) &&
  R.overflow.length === 0 &&
  R.consoleErrors.length === 0 &&
  R.failedRequests.length === 0 &&
  (!realInput || realInput.ok) &&
  (!phone || phone.ok);
process.exit(allOk ? 0 : 1);
