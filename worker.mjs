// CSP script-src (CSP_SCRIPT_SRC wrangler var):
//   unset / anything else -> no script-src of either kind (the default). The
//                            enforced header still carries base-uri,
//                            object-src, frame-src, frame-ancestors and
//                            form-action on every response.
//   "enforce"             -> script-src joins the enforced header, by an
//                            explicit per-site decision.
// The default used to be Content-Security-Policy-Report-Only with no report
// endpoint: it enforced nothing, reported nowhere, and every browser logged a
// console error about it on every page, which the QA tester reported as the
// site's defect (Mashup Creator run_0a7bd2d5-2e9-infra-qa, 2026-11-14).
// Enforcing by default is not safe yet: the sites' ad and analytics tags load
// scripts the allowlist cannot foresee, and a blocked script is a broken tool
// or lost revenue that nothing on the page reports.
// The enforce allowlist comes from dist/__shipsite/csp.json (written by the
// postbuild generate-csp-manifest.mjs): per-route sha256 hashes for inline
// scripts plus the sanctioned external script hosts, with 'wasm-unsafe-eval'
// and blob: for the in-browser tools (WebAssembly decoders, blob-URL workers
// and audio worklets). A missing manifest or an unmapped route fails open: no
// script-src is sent for that response, with a console note so the gap is
// observable.
const cspManifestCache = new WeakMap();

// The site's analytics report through its own Content-Security-Policy. A
// feature that reaches another host (sign-in, payments, a model download)
// adds that host to the header's connect-src or script-src; the measurement
// hosts stay beside it, whatever else the header names. Pitch Changer
// (2026-12-10): the build that turned sign-in on wrote `connect-src 'self'`
// plus Google's sign-in hosts, and every GA4 and Plausible hit was refused
// while the page still carried both tags. withMeasurementHosts runs on the
// final header, so the header can grow anywhere above it. A directive the
// header leaves out allows everything already; with default-src only, the
// directive is spelled out from it. Must stay a superset of what
// shared/measurement-csp.ts reads on the live page.
const MEASUREMENT_SCRIPT_HOSTS = [
  "https://www.googletagmanager.com", "https://*.googletagmanager.com",
  "https://www.google-analytics.com", "https://*.google-analytics.com",
  "https://www.clarity.ms", "https://*.clarity.ms",
  "https://static.cloudflareinsights.com",
  "https://plausible.io",
];
const MEASUREMENT_CONNECT_HOSTS = [
  ...MEASUREMENT_SCRIPT_HOSTS,
  "https://*.analytics.google.com", "https://www.google.com",
  "https://cloudflareinsights.com",
];

/** `policy` with the measurement hosts (plus `extraHosts`: the site's own Plausible and ad hosts from csp.json) in its connect-src and script-src. */
export function withMeasurementHosts(policy, extraHosts = []) {
  const parts = String(policy ?? "").split(";").map((part) => part.trim()).filter(Boolean);
  const named = (name) => parts.findIndex((part) => part.split(/\s+/)[0].toLowerCase() === name);
  const fallback = named("default-src");
  for (const [directive, hosts] of [["connect-src", MEASUREMENT_CONNECT_HOSTS], ["script-src", MEASUREMENT_SCRIPT_HOSTS]]) {
    let at = named(directive);
    if (at < 0) {
      if (fallback < 0) continue;
      parts.push(`${directive} ${parts[fallback].split(/\s+/).slice(1).join(" ")}`.trim());
      at = parts.length - 1;
    }
    const [name, ...sources] = parts[at].split(/\s+/);
    const kept = sources.filter((source) => source.toLowerCase() !== "'none'");
    const have = new Set(kept.map((source) => source.toLowerCase()));
    const added = [...hosts, ...extraHosts.filter((host) => /^https:\/\/[a-z0-9*.-]+$/i.test(String(host)))].filter((host) => !have.has(host.toLowerCase()) && have.add(host.toLowerCase()));
    if (!added.length && kept.length === sources.length) continue;
    parts[at] = [name, ...(kept.length || added.length ? [...kept, ...added] : ["'none'"])].join(" ");
  }
  return parts.join("; ");
}

function loadCspManifest(env, requestUrl) {
  let cached = cspManifestCache.get(env.ASSETS);
  if (!cached) {
    cached = env.ASSETS.fetch(new URL("/__shipsite/csp.json", requestUrl))
      .then(async (response) => {
        if (!response.ok) throw new Error(`status_${response.status}`);
        const manifest = await response.json();
        if (!manifest || typeof manifest !== "object" || typeof manifest.routes !== "object" || manifest.routes === null) {
          throw new Error("malformed_manifest");
        }
        return manifest;
      })
      .catch((error) => {
        console.warn(`csp-manifest-unavailable: withholding script-src (fail-open): ${error?.message ?? error}`);
        return null;
      });
    cspManifestCache.set(env.ASSETS, cached);
  }
  return cached;
}

// Request pathname -> manifest route key. Must stay behavior-identical to
// routeKeyForDistPath in scripts/generate-csp-manifest.mjs.
export function cspRouteKey(pathname) {
  let path = pathname;
  if (path.endsWith("/index.html")) path = path.slice(0, -"/index.html".length);
  else if (path.endsWith(".html")) path = path.slice(0, -".html".length);
  while (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path === "" ? "/" : path;
}

// huggingface.co answers a model download whose Referer is a *.workers.dev
// page with a 404 and no CORS header, while the same request with no Referer,
// or with a custom-domain or pages.dev Referer, gets its CDN redirect and
// Access-Control-Allow-Origin (measured 2026-11-17). Under
// strict-origin-when-cross-origin every preview's on-device model failed to
// load and the tool fell back silently (Mashup Creator HTDemucs). A page on
// workers.dev (previews, dev Workers, a site with no domain yet) therefore
// sends no Referer off its own origin; a site on its own domain keeps the
// default policy, so ad networks, partners' referral reports and API keys
// restricted by referrer still see where the visitor came from. Must stay
// behavior-identical to referrerPolicyFor in worker.backend.mjs.
export function referrerPolicyFor(requestUrl) {
  let host = "";
  try { host = new URL(requestUrl).hostname.toLowerCase(); } catch { /* unparsable: strictest */ return "same-origin"; }
  return host === "workers.dev" || host.endsWith(".workers.dev") ? "same-origin" : "strict-origin-when-cross-origin";
}

// Search hygiene the asset layer leaves out (claude-seo audit of Beat Maker,
// 2026-11-18). Must stay behavior-identical to the same functions in
// worker.backend.mjs.
// - A visitor or crawler on plain http is sent to https once, permanently.
//   HSTS only works after a first https visit, and http answered 200, so
//   every page also existed at a second, insecure URL. Local hosts
//   (wrangler dev, the local stack) keep http.
export function httpsRedirectFor(requestUrl) {
  let url;
  try { url = new URL(requestUrl); } catch { return null; }
  if (url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || /^[\d.]+$/.test(host) || host.startsWith("[")) return null;
  url.protocol = "https:";
  return url.toString();
}

// - A page or crawler request is moved with 301. Any other method (a
//   webhook or form POST sent to http) gets 308, because a 301 lets the
//   client resend it as a GET without its body.
export function httpsRedirectStatus(method) {
  return method === "GET" || method === "HEAD" ? 301 : 308;
}

// - The asset layer's trailing-slash redirect (/pricing -> /pricing/) is a
//   307, which says "temporary"; the slash URL is the canonical one for
//   good, so the redirect says so (308 keeps the method like 307 does).
export function permanentRedirectStatus(status) {
  return status === 307 ? 308 : status;
}

// - Next's hashed build output (/_next/static/), and the platform files
//   emit-static-assets.mjs names by their hash (/__shipsite/static/), never
//   change under their name, yet they were served max-age=0, so every page
//   view re-checked every script and stylesheet. Hashed files are cached for
//   a year, on a 304 too, since a revalidation answer replaces the cached
//   headers.
export function cacheControlFor(pathname, status) {
  return (status === 200 || status === 304) && (pathname.startsWith("/_next/static/") || pathname.startsWith("/__shipsite/static/")) ? "public, max-age=31536000, immutable" : null;
}

export function publicHostRedirect(request, env) {
  if (env.SHIPSITE_ENVIRONMENT !== "production" || !["GET", "HEAD"].includes(request.method)) return null;
  const url = new URL(request.url);
  let site;
  try { site = new URL(env.NEXT_PUBLIC_SITE_URL); } catch { return null; }
  if (site.protocol !== "https:" || site.port || site.pathname !== "/" || url.port || url.protocol !== "https:" ||
      !site.hostname.includes(".") || /(?:^|\.)(?:workers\.dev|pages\.dev|localhost)$/.test(site.hostname)) return null;
  const twin = site.hostname.startsWith("www.") ? site.hostname.slice(4) : "www." + site.hostname;
  if (url.hostname !== twin || !/^\/(?:[a-z0-9-]+\/)*[a-z0-9-]*$|^\/(?:robots\.txt|sitemap\.xml)$/i.test(url.pathname) ||
      /\/(?:api|auth|oauth|callback|login|logout|sign-?in|sign-?up|account|billing|checkout|pay|payment|webhook|admin)(?:\/|$)/i.test(url.pathname) ||
      /(?:^|[?&])(?:code|token|state|session_id)=/i.test(url.search)) return null;
  url.hostname = site.hostname;
  return url.href;
}

// Keep only public content-addressed styles at the edge. Never substitute a
// different version for a replay, or cache the HTML of a missing asset.
async function retainedStyle(request, response, env, ctx) {
  const url = new URL(request.url);
  if (env.SHIPSITE_ENVIRONMENT !== "production" || request.method !== "GET" || url.search ||
      request.headers.has("Authorization") || request.headers.has("Range") ||
      !/^\/(?:_next\/static\/(?:chunks|css)|__shipsite\/static)\/(?:recipe\.)?[a-z0-9_-]{8,}\.css$/i.test(url.pathname)) return response;
  try {
    const cache = globalThis.caches?.default;
    if (!cache) return response;
    if (response.status === 404) {
      const old = await cache.match(url.href);
      if (old?.status === 200 && old.headers.get("X-Shipsite-Style") === "1" && /^text\/css\b/i.test(old.headers.get("Content-Type"))) return old;
    }
    if (ctx?.waitUntil && response.status === 200 && /^text\/css\b/i.test(response.headers.get("Content-Type")) &&
        !response.headers.has("Set-Cookie") && !/private|no-store/i.test(response.headers.get("Cache-Control"))) {
      const copy = new Response(response.clone().body, { headers: {
        "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=2592000, immutable", "X-Shipsite-Style": "1",
      } });
      ctx.waitUntil(cache.put(url.href, copy).catch(() => {}));
    }
  } catch { /* Cache availability never blocks asset delivery. */ }
  return response;
}

import { handleShipsiteAuth } from "./lib/shipsite-auth.mjs";

export default {
  async fetch(request, env, ctx) {
    // preview_noindex: anything served on a host that is not the production
    // site's own host — every preview, every workers.dev twin — is noindex,
    // nofollow on pages and redirects; production's own host is never marked.
    let publicHost = "";
    if (env.SHIPSITE_ENVIRONMENT === "production") {
      try { publicHost = new URL(env.NEXT_PUBLIC_SITE_URL).hostname; } catch { /* stays unset */ }
    }
    const offPublicHost = new URL(request.url).hostname !== publicHost;
    const noindexHeaders = offPublicHost ? { "X-Robots-Tag": "noindex, nofollow" } : {};
    const secureUrl = httpsRedirectFor(request.url);
    if (secureUrl) return new Response(null, { status: httpsRedirectStatus(request.method), headers: { Location: secureUrl, "Cache-Control": "public, max-age=3600", ...noindexHeaders } });
    const canonical = publicHostRedirect(request, env);
    if (canonical) return new Response(null, { status: 308, headers: { Location: canonical, ...noindexHeaders } });
    // The site's own /api routes answer before the asset layer; an API
    // response is never an asset lookup, and /api/ paths are exempt from the
    // trailing-slash redirect by contract.
    // Sign-in first: the platform's unified Google broker kit answers /api/auth/*
    // when its bridge secrets are bound. Unbound it returns null, and the site's
    // own fallbacks below give AccountArea an honest signed-out state — never
    // a 404 that reads as a serving bug on every page.
    const broker = await handleShipsiteAuth(request, env, {});
    // The unbound broker answers /api/auth/* with a bare 404 — "not handled",
    // not the site's answer. Fall through to the honest fallbacks below so
    // AccountArea always gets a real signed-out state, never a serving bug.
    const brokerHandled = Boolean(broker)
      && !(broker.status === 404 && new URL(request.url).pathname.startsWith("/api/auth/"));
    const upstream = brokerHandled
      ? broker
      : new URL(request.url).pathname.startsWith("/api/")
        ? await handleApiRequest(request, env, ctx)
        : await env.ASSETS.fetch(request);
    const response = await retainedStyle(request, upstream, env, ctx);
    const headers = new Headers(response.headers);
    const cacheControl = cacheControlFor(new URL(request.url).pathname, response.status);
    if (cacheControl) headers.set("Cache-Control", cacheControl);
    // The assets layer answers a miss (404) with no Content-Type header at
    // all. Paired with the nosniff header this worker always sets, firefox
    // reports any such script/style miss as `blocked due to MIME type ("")
    // mismatch` — which reads like a serving bug and buried a propagation
    // 404 behind a MIME mystery (run_2873ca24-9c0-infra, 2026-08-12). A body
    // without a declared type is served as plain text, so the block message
    // names an honest type and the 404 stays diagnosable as a 404.
    if (!headers.has("Content-Type")) headers.set("Content-Type", "text/plain; charset=utf-8");
    const preview = env.SHIPSITE_ENVIRONMENT === "preview";
    headers.set("Content-Security-Policy", `base-uri 'self'; object-src 'none'; frame-src 'self' https://www.youtube-nocookie.com; frame-ancestors ${preview ? "https://shipsite.ai https://www.shipsite.ai" : "'none'"}; form-action 'self' https://accounts.google.com https://connect.stripe.com`);
    headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
    headers.set("X-Content-Type-Options", "nosniff");
    if (!preview) headers.set("X-Frame-Options", "DENY");
    else headers.delete("X-Frame-Options");
    headers.set("Referrer-Policy", referrerPolicyFor(request.url));
    if (offPublicHost) {
      const isRedirect = [301, 302, 303, 307, 308].includes(response.status);
      const isHtml = (headers.get("Content-Type") ?? "").toLowerCase().includes("text/html");
      if (isRedirect || isHtml) headers.set("X-Robots-Tag", "noindex, nofollow");
    }
    headers.set("Permissions-Policy", "camera=(), microphone=(self), geolocation=()");
    if (env.CF_VERSION_METADATA?.id) headers.set("X-Shipsite-Worker-Version", env.CF_VERSION_METADATA.id);
    const enforceScriptSrc = String(env.CSP_SCRIPT_SRC ?? "").toLowerCase() === "enforce";
    if (enforceScriptSrc && (headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")) {
      const manifest = await loadCspManifest(env, request.url);
      // Unknown paths serve the exported 404 page, so its hashes are the
      // right ones for every 404 response regardless of the requested path.
      const routeKey = response.status === 404 ? "/404" : cspRouteKey(new URL(request.url).pathname);
      const hashes = manifest?.routes?.[routeKey];
      if (Array.isArray(hashes)) {
        const hosts = Array.isArray(manifest.hosts) ? manifest.hosts : [];
        const scriptSrc = ["script-src 'self' 'wasm-unsafe-eval' blob:", ...hosts, ...hashes.map((hash) => `'${hash}'`)].join(" ");
        headers.set("Content-Security-Policy", `${headers.get("Content-Security-Policy")}; ${scriptSrc}; worker-src 'self' blob:`);
      } else if (manifest) {
        console.warn(`csp-route-unmapped:${routeKey} — withholding script-src (fail-open)`);
      }
    }
    const policy = headers.get("Content-Security-Policy") ?? "";
    if (/(^|;)\s*(connect-src|script-src|default-src)\s/i.test(policy) && (headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")) {
      const manifest = await loadCspManifest(env, request.url);
      headers.set("Content-Security-Policy", withMeasurementHosts(policy, Array.isArray(manifest?.hosts) ? manifest.hosts : []));
    }
    const status = permanentRedirectStatus(response.status);
    return new Response(response.body, { status, statusText: status === response.status ? response.statusText : "Permanent Redirect", headers });
  },
};

// ---------------------------------------------------------------------------
// The site's API (the backend contract's routes). The launch is free-first:
// the browser tool runs entirely on the visitor's device, sign-in and
// payments are not live yet, and every route answers the contract's honest
// state for that instead of pretending work happened.
// ---------------------------------------------------------------------------

function apiJson(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

// Session lookup for the signed-in-only routes. The launch has no sign-in
// flow, so no cookie ever matches and these routes answer 401 auth_required.
async function readSession(request, env) {
  const cookie = request.headers.get("Cookie") ?? "";
  const match = cookie.match(/(?:^|;\s*)abm_session=([A-Za-z0-9_-]{16,})/);
  if (!match || !env.DB) return null;
  try {
    const now = new Date().toISOString();
    return (await env.DB
      .prepare("SELECT user_id, expires_at FROM sessions WHERE token = ? AND expires_at > ?")
      .bind(match[1], now)
      .first()) ?? null;
  } catch {
    return null;
  }
}

async function handleApiRequest(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/api";
  const method = request.method.toUpperCase();

  // GET /api/pay/plan — public tier limits, probe-safe.
  if (path === "/api/pay/plan" && method === "GET") {
    return apiJson({ tier: "free", monthly_credits: 0, single_book_limit_chars: 300000 });
  }

  // Cloud rendering and usage sit behind sign-in, and the cloud voice engine
  // itself is not connected yet.
  if (path === "/api/render" || path === "/api/render/status" || path === "/api/usage") {
    if (method !== "GET" && method !== "POST") return apiJson({ error: "bad_request" }, 405);
    const session = await readSession(request, env);
    if (!session) return apiJson({ error: "auth_required" }, 401);
    return apiJson({ error: "tts_cloud_not_connected" }, 503);
  }

  // GET /api/pay/status — what checkout would charge with (owner-accounts.md):
  // the project var, the payment keys actually bound, and the product ids per
  // tier (none while sales are closed and no payment account is connected).
  if (path === "/api/pay/status" && method === "GET") {
    const live = Boolean(env.PAYMENT_MERCHANT_ID && env.PAYMENT_PRIVATE_KEY);
    const test = Boolean(env.PAYMENT_TEST_MERCHANT_ID && env.PAYMENT_TEST_PRIVATE_KEY);
    return apiJson({
      ready: false,
      keysBound: live || test,
      mode: live ? "live" : test ? "test" : "setup",
      project: env.SHIPSITE_PROJECT_ID ?? null,
      products: {},
    });
  }

  // AccountArea's honest state while the sign-in bridge secrets are not
  // bound: no control pretends to be live, and no route answers 404.
  if (path === "/api/auth/config" && method === "GET") {
    return apiJson({ sign_in_ready: false, email_link_ready: false });
  }
  if (path === "/api/auth/me" && method === "GET") {
    return apiJson({ signedIn: false }, 401);
  }
  if (path === "/api/auth/logout" && (method === "POST" || method === "GET")) {
    return apiJson({ ok: true });
  }

  // POST /api/_site/contact — the contact form's store (D1), rate limited to
  // five messages per visitor per hour.
  if (path === "/api/_site/contact" && method === "POST") {
    let body;
    try { body = await request.json(); } catch { return apiJson({ error: "bad_request" }, 400); }
    const message = typeof body?.message === "string" ? body.message.trim() : "";
    const email = typeof body?.email === "string" ? body.email.trim() : "";
    const name = typeof body?.name === "string" ? body.name.trim().slice(0, 200) : "";
    if (!message || message.length > 10000) return apiJson({ error: "bad_request" }, 400);
    if (!email || email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return apiJson({ error: "bad_request" }, 400);
    if (!env.DB) return apiJson({ error: "storage_unavailable" }, 503);
    try {
      const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
      const cutoff = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const recent = await env.DB
        .prepare("SELECT COUNT(*) AS n FROM shipsite_contact_messages WHERE visitor_ip = ? AND created_at > ?")
        .bind(ip, cutoff)
        .first();
      if ((recent?.n ?? 0) >= 5) return apiJson({ error: "rate_limited" }, 429);
      await env.DB
        .prepare("INSERT INTO shipsite_contact_messages (name, email, message, visitor_ip, created_at) VALUES (?, ?, ?, ?, ?)")
        .bind(name || null, email, message, ip, new Date().toISOString())
        .run();
      return apiJson({ ok: true });
    } catch (error) {
      console.warn("contact-store-failed:", error?.message ?? error);
      return apiJson({ error: "storage_unavailable" }, 500);
    }
  }

  // Payments: sales are closed at launch, and no payment account is bound.
  // Checkout and portal refuse honestly; the webhook verifies signatures
  // first and never writes on an unverifiable event.
  if (path === "/api/pay/checkout" || path === "/api/pay/return" || path === "/api/pay/portal") {
    return apiJson({ error: "payment_not_connected" }, 503);
  }
  if (path === "/api/pay/webhook" && method === "POST") {
    const key = env.PAYMENT_PRIVATE_KEY ?? env.PAYMENT_TEST_PRIVATE_KEY;
    const signature = request.headers.get("X-Signature") ?? request.headers.get("Stripe-Signature") ?? "";
    try {
      if (!key || !signature) return apiJson({ error: "invalid_signature" }, 400);
      const payload = await request.text();
      const { createHmac, timingSafeEqual } = await import("node:crypto");
      const digest = createHmac("sha256", key).update(payload).digest("hex");
      const given = signature
        .split(",")
        .map((part) => part.trim().replace(/^v1=/, ""))
        .find((part) => part.length >= 32) ?? "";
      const a = Buffer.from(digest);
      const b = Buffer.from(given);
      if (a.length !== b.length || !timingSafeEqual(a, b)) return apiJson({ error: "invalid_signature" }, 400);
      // A validly signed event is acknowledged; no purchasable state exists yet.
      return apiJson({ received: true });
    } catch {
      return apiJson({ error: "invalid_signature" }, 400);
    }
  }

  // POST /api/_site/events — the layout kit's event ingestion. Accepts the
  // kit's single {name, path, props, sid} (an array works too), even with an
  // empty sid: aggregate mode, which must retain no identifiers. trial_task
  // is recorded server-side only and is rejected here.
  if (path === "/api/_site/events" && method === "POST") {
    let body;
    try { body = await request.json(); } catch { return apiJson({ error: "bad_request" }, 400); }
    const events = Array.isArray(body) ? body : [body];
    if (!env.DB) return apiJson({ ok: true, stored: 0 });
    let stored = 0;
    for (const e of events) {
      if (!e || typeof e.name !== "string" || !e.name || e.name.length > 80) continue;
      if (e.name === "trial_task") continue;
      const name = e.name.slice(0, 80);
      const evPath = typeof e.path === "string" ? e.path.slice(0, 300) : "";
      const raw = e.props && typeof e.props === "object" && !Array.isArray(e.props) ? e.props : {};
      const sid = typeof e.sid === "string" && e.sid ? e.sid.slice(0, 64) : null;
      let props = raw;
      if (!sid) {
        // Aggregate mode: no identifiers ever reach storage.
        props = {};
        for (const [k, v] of Object.entries(raw)) {
          if (/attempt|checkout|session|contact|email|user|^sid$/i.test(k)) continue;
          props[k] = v;
        }
      }
      const version = typeof props.site_version_id === "string" ? props.site_version_id.slice(0, 64) : null;
      await env.DB.prepare(
        "INSERT INTO shipsite_events (name, path, props, sid, site_version_id) VALUES (?, ?, ?, ?, ?)"
      ).bind(name, evPath, JSON.stringify(props), sid, version).run();
      stored++;
    }
    return apiJson({ ok: true, stored });
  }

  return apiJson({ error: "not_found" }, 404);
}
