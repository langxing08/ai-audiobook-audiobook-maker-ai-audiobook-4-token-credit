// First-screen geometry: on a tool page the tool is the display. Desktop 1440x900
// (tool >= 35% of the first screen, primary action inside the fold) and phone 390x844.
import { chromium } from "playwright";

const BASE = (process.env.SHIPSITE_URL || "http://localhost:4173").replace(/\/+$/, "");
const browser = await chromium.launch();
let okAll = true;

async function probe(width, height, mobile) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    ...(mobile ? { isMobile: true, hasTouch: true } : {}),
  });
  const page = await ctx.newPage();
  await page.goto(BASE + "/", { waitUntil: "load" });
  const m = await page.evaluate(() => {
    const vh = window.innerHeight;
    const card = document.querySelector(".abm-card");
    const head = document.querySelector("header, .site-header");
    const prim = document.querySelector('[data-tool-action="primary"]');
    const cr = card?.getBoundingClientRect();
    const pr = prim?.getBoundingClientRect();
    const hr = head?.getBoundingClientRect();
    return {
      vh,
      headerBottom: hr ? Math.round(hr.bottom) : 0,
      cardTop: cr ? Math.round(cr.top) : -1,
      cardBottom: cr ? Math.round(cr.bottom) : -1,
      cardH: cr ? Math.round(cr.height) : 0,
      primaryBottom: pr ? Math.round(pr.bottom) : -1,
      overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    };
  });
  await ctx.close();
  const visibleBelowHeader = m.cardTop >= m.headerBottom - 2;
  const primaryInFold = m.primaryBottom > 0 && m.primaryBottom <= m.vh;
  const share = m.cardH / m.vh;
  const shareOk = !mobile ? share >= 0.35 : share >= 0.3;
  const line = {
    name: `${mobile ? "phone" : "desktop"} first screen`,
    ok: visibleBelowHeader && primaryInFold && shareOk && !m.overflowX,
    value: Math.round(share * 100),
    unit: "% of viewport",
    detail: `card y=${m.cardTop}..${m.cardBottom} vh=${m.vh} primaryBottom=${m.primaryBottom} header=${m.headerBottom}`,
  };
  console.log("MEASURE " + JSON.stringify(line));
  return line.ok;
}

okAll = (await probe(1440, 900, false)) && (await probe(390, 844, true));
await browser.close();
process.exit(okAll ? 0 : 1);
