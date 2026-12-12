// The data server as a Supabase Edge Function — the same two jobs as receiver.mjs + read.mjs on a
// machine of ours, with Supabase Storage instead of a folder. Web APIs only (Request/Response,
// Web Crypto): runs in Deno on Supabase and in Node for the tests.
//
//   GET  …/data/live/manifest.json       → { id }          only for ALLOWED_ORIGIN, never cached
//   GET  …/data/releases/<id>/<tab>.csv  → one tab         only for ALLOWED_ORIGIN, immutable
//   POST …/data/api/publish              ← the sheet's "เผยแพร่ขึ้นเว็บ" button (HMAC-signed, see release.mjs)
//
// Photos are not served here. They go to a public bucket and browsers load them straight from
// Supabase Storage (content-hashed names, cached for a year): passing them through the function
// would count every photo twice against the free plan's 5 GB egress.
//
// Storage (see supabase-store.mjs):
//   data bucket (private)  live/manifest.json            { id } — written last, so a publish switches in one step
//                          releases/<id>/<tab>.csv, releases/<id>/manifest.json
//                          _seen/<signature>             replay guard, removed after an hour
//   photos bucket (public) <hash>.<jpg|png|webp>
import { TABS } from "../assets/js/schema.js";
import { UserError, checkSignature, newReleaseId, prepareRelease } from "./release.mjs";
import { BASE_HEADERS, IMMUTABLE, RELEASE_ID, TAB_RE, TYPES, parseOrigin } from "./rules.mjs";

const PREFIX = /^(?:\/functions\/v1)?\/data(\/.*)$/; // Supabase passes /data/… (or the full /functions/v1/data/…)
const MAX_BODY = 20 * 1024 * 1024;
const KEEP_RELEASES = 20;
const SEEN_TTL_MS = 60 * 60_000;
const FAIL_LIMIT = 10;              // refused publish attempts per address …
const FAIL_WINDOW_MS = 10 * 60_000; // … per 10 minutes (per function instance — best effort; the HMAC key is the real lock)

const enc = new TextEncoder();
const dec = new TextDecoder();

export function createEdgeHandler({ secret, allowedOrigin, store, now = () => Date.now(), log = console }) {
  if (!secret || secret.length < 32) throw new Error("PUBLISH_SECRET must be at least 32 characters");
  parseOrigin(allowedOrigin);
  if (!store) throw new Error("store is required");

  const fails = new Map(); // ip → { n, until }
  const blocked = (ip) => {
    const f = fails.get(ip);
    if (f && f.until < now()) { fails.delete(ip); return false; }
    return Boolean(f && f.n >= FAIL_LIMIT);
  };
  const failed = (ip) => {
    if (fails.size > 5000) for (const [k, f] of fails) if (f.until < now()) fails.delete(k);
    const f = fails.get(ip) || { n: 0, until: now() + FAIL_WINDOW_MS };
    f.n += 1;
    fails.set(ip, f);
  };

  return async function handle(req) {
    try {
      return await route(req);
    } catch (e) {
      log.error("[data] error", e?.stack || e);
      return json(500, { ok: false, problems: ["เซิร์ฟเวอร์ผิดพลาด ข้อมูลบนเว็บยังเป็นชุดเดิม"] });
    }
  };

  async function route(req) {
    const url = new URL(req.url);
    const m = PREFIX.exec(url.pathname);
    if (!m || url.search) return json(404, { ok: false });
    const p = m[1];
    if (p === "/api/publish") return publish(req);
    if (p === "/live/manifest.json") return read(req, null);
    const t = TAB_RE.exec(p);
    if (t) return read(req, `releases/${t[1]}/${t[2]}.csv`);
    return json(404, { ok: false });
  }

  /* ───────── read: our website only (exact Origin — no wildcard, no reflecting, no "null", no credentials) ───────── */
  async function read(req, key) {
    if (req.headers.get("origin") !== allowedOrigin) return json(403, { ok: false, error: "forbidden" });
    const cors = { "access-control-allow-origin": allowedOrigin, vary: "Origin" };
    if (req.method === "OPTIONS") {
      const okMethod = ["GET", "HEAD"].includes(req.headers.get("access-control-request-method"));
      if (!okMethod || req.headers.get("access-control-request-headers")) return json(403, { ok: false, error: "forbidden" });
      return new Response(null, { status: 204, headers: { ...BASE_HEADERS, ...cors, "access-control-allow-methods": "GET, HEAD", "access-control-max-age": "600" } });
    }
    if (req.method !== "GET" && req.method !== "HEAD") return json(405, { ok: false }, { ...cors, allow: "GET, HEAD, OPTIONS" });

    let body, type, cache;
    if (key === null) {
      const raw = await store.get("live/manifest.json");
      if (!raw) return json(503, { ok: false }, cors); // nothing published yet
      let id;
      try { id = JSON.parse(dec.decode(raw)).id; } catch { /* checked below */ }
      if (!RELEASE_ID.test(id || "")) { log.error("[data] live/manifest.json is not { id }"); return json(500, { ok: false }, cors); }
      body = enc.encode(JSON.stringify({ id }));
      type = TYPES.json;
      cache = "no-store";
    } else {
      body = await store.get(key);
      if (!body) return json(404, { ok: false }, cors);
      type = TYPES.csv;
      cache = IMMUTABLE;
    }
    return new Response(req.method === "HEAD" ? null : body, { status: 200, headers: { ...BASE_HEADERS, ...cors, "content-type": type, "cache-control": cache } });
  }

  /* ───────── publish: server-to-server only (Apps Script) ───────── */
  async function publish(req) {
    if (req.method !== "POST") return json(405, { ok: false }, { allow: "POST" });
    // browsers never call this: no CORS headers, and anything carrying browser fetch headers is refused
    if (req.headers.get("origin") || req.headers.get("sec-fetch-site")) return json(403, { ok: false, error: "forbidden" });
    const ip = req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip") || (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "?";
    if (blocked(ip)) { await req.body?.cancel(); return json(429, { ok: false, error: "too many failed attempts" }, { "retry-after": "600" }); }
    if (!/^application\/json\b/i.test(req.headers.get("content-type") || "")) return json(415, { ok: false, error: "json only" });
    if (Number(req.headers.get("content-length") || 0) > MAX_BODY) return json(413, { ok: false, error: "too large" });
    const body = await readCapped(req, MAX_BODY);
    if (!body) return json(413, { ok: false, error: "too large" });

    const ts = req.headers.get("x-so-timestamp"), sig = req.headers.get("x-so-signature");
    const bad = await checkSignature(secret, ts, sig, body, now() / 1000);
    if (bad) { failed(ip); log.warn(`[publish] rejected: ${bad} from ${ip}`); return json(401, { ok: false, error: "unauthorized" }); }
    if (await store.get(`_seen/${sig}`)) return json(409, { ok: false, error: "already received" });
    await store.put(`_seen/${sig}`, enc.encode(ts), "text/plain");

    let payload;
    try { payload = JSON.parse(dec.decode(body)); } catch { return json(400, { ok: false, problems: ["ข้อมูลที่ส่งมาไม่ใช่ JSON"] }); }
    let r;
    try { r = await prepareRelease(payload); } catch (e) {
      if (e instanceof UserError) return json(422, { ok: false, problems: e.problems.slice(0, 50) });
      throw e;
    }

    // photos first (content-addressed: a name that exists already holds the same bytes)
    const have = new Set(await store.listPhotos());
    await inBatches(r.photos.filter((ph) => !have.has(ph.name)), 6, (ph) => store.putPhoto(ph.name, ph.bytes, ph.type));
    // then the release, then the switch
    const id = newReleaseId(new Date(now()));
    await inBatches(r.files, 6, (f) => store.put(`releases/${id}/${f.name}`, enc.encode(f.text), TYPES.csv));
    await store.put(`releases/${id}/manifest.json`, enc.encode(JSON.stringify({ id, at: new Date(now()).toISOString(), counts: r.counts, photos: r.photoCount }, null, 2)), TYPES.json);
    await store.put("live/manifest.json", enc.encode(JSON.stringify({ id })), TYPES.json);
    log.log(`[publish] live → ${id}`, JSON.stringify(r.counts), `photos ${r.photoCount}`);

    try { await prune(); } catch (e) { log.error("[publish] cleanup failed (the new data is live):", e?.message || e); }
    return json(200, { ok: true, id, counts: r.counts, photos: r.photoCount });
  }

  async function prune() {
    const ids = (await store.list("releases")).map((e) => e.name).filter((n) => RELEASE_ID.test(n)).sort();
    const old = ids.slice(0, Math.max(0, ids.length - KEEP_RELEASES));
    const files = [...Object.keys(TABS).map((t) => `${t}.csv`), "manifest.json"];
    const stale = (await store.list("_seen")).filter((e) => !(Date.parse(e.created) > now() - SEEN_TTL_MS)).map((e) => `_seen/${e.name}`);
    const doomed = [...old.flatMap((id) => files.map((f) => `releases/${id}/${f}`)), ...stale];
    if (doomed.length) await store.remove(doomed);
  }
}

function json(code, obj, extra = {}) {
  return new Response(JSON.stringify(obj), { status: code, headers: { ...BASE_HEADERS, "content-type": TYPES.json, "cache-control": "no-store", ...extra } });
}

async function readCapped(req, max) {
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

async function inBatches(items, n, fn) {
  for (let i = 0; i < items.length; i += n) await Promise.all(items.slice(i, i + n).map(fn));
}
