// Read side of the data server — only what the website needs, and only for the website.
//
//   GET /live/manifest.json            → { "id": "<current release>" }   never cached
//   GET /releases/<id>/<tab>.csv       → one tab of one release           immutable (cached by Cloudflare)
//   GET /photos/<hash>.<jpg|png|webp>  → a cleaned photo                  immutable (cached by Cloudflare)
//
// Who may read: a browser that says it is on ALLOWED_ORIGIN. Browsers send the Origin header on
// every CORS request (the site uses fetch() for data and crossorigin="anonymous" for photos) and
// scripts on a page cannot change it. Anything else gets 403 — other websites, hotlinked photos,
// typing the URL in the address bar. A non-browser client can still fake the header; that is
// acceptable because everything here is public anyway, and changing data needs the HMAC key.
// Cloudflare serves cached copies without asking us, so the same rule must also run at the
// edge (SETUP.md → Cloudflare WAF rule).
//
// Paths are matched on the raw URL with exact patterns: no decoding, no query strings, no
// directory listing, no way to name a file outside these three shapes.
import fs from "node:fs/promises";
import path from "node:path";
import { TABS } from "../assets/js/schema.js";

export const RELEASE_ID = /^\d{8}T\d{6}-[a-z0-9]{3,12}$/;
const TAB_RE = new RegExp(`^/releases/(\\d{8}T\\d{6}-[a-z0-9]{3,12})/(${Object.keys(TABS).join("|")})\\.csv$`);
const PHOTO_RE = /^\/photos\/([0-9a-f]{20})\.(jpg|png|webp)$/;
const TYPES = { csv: "text/csv; charset=utf-8", jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
const IMMUTABLE = "public, max-age=31536000, immutable";

// On every response (OWASP HTTP Security Response Headers, for a data-only API).
export const BASE_HEADERS = {
  "x-content-type-options": "nosniff",
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'; sandbox",
  "cross-origin-resource-policy": "same-origin", // no-cors embedding by other sites is refused by the browser too
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
  "strict-transport-security": "max-age=31536000",
};

export function sendJSON(res, code, obj, extra = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { ...BASE_HEADERS, "content-type": "application/json; charset=utf-8", "cache-control": "no-store",
    "content-length": Buffer.byteLength(body), ...extra });
  res.end(body);
}

/** Which read route (if any) a raw request URL is. */
export function matchRead(rawUrl) {
  if (rawUrl === "/live/manifest.json") return { kind: "manifest" };
  let m = TAB_RE.exec(rawUrl);
  if (m) return { kind: "file", rel: path.join("releases", m[1], `${m[2]}.csv`), type: TYPES.csv };
  m = PHOTO_RE.exec(rawUrl);
  if (m) return { kind: "file", rel: path.join("photos", `${m[1]}.${m[2]}`), type: TYPES[m[2]] };
  return null;
}

/** ALLOWED_ORIGIN must be exactly scheme://host[:port]; https except for a dev server on this machine. */
export function parseOrigin(value) {
  let u;
  try { u = new URL(value); } catch { throw new Error("ALLOWED_ORIGIN is missing or not a URL (e.g. https://so.example.com)"); }
  if (u.origin !== value) throw new Error(`ALLOWED_ORIGIN must be only scheme://host, without a path or slash — e.g. ${u.origin}`);
  if (u.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(u.hostname)) throw new Error("ALLOWED_ORIGIN must be https://");
  return value;
}

export async function currentRelease(dataDir) {
  const id = path.basename(await fs.readlink(path.join(dataDir, "live")));
  if (!RELEASE_ID.test(id)) throw new Error(`live points at an unexpected folder: ${id}`);
  return id;
}

export async function handleRead(req, res, route, cfg) {
  // 1. only our website (exact match — no wildcard, no reflecting, no "null", no credentials)
  if (req.headers.origin !== cfg.allowedOrigin) return sendJSON(res, 403, { ok: false, error: "forbidden" });
  const cors = { "access-control-allow-origin": cfg.allowedOrigin, vary: "Origin" };

  // 2. only reading
  if (req.method === "OPTIONS") {
    const okMethod = ["GET", "HEAD"].includes(req.headers["access-control-request-method"]);
    if (!okMethod || req.headers["access-control-request-headers"]) return sendJSON(res, 403, { ok: false, error: "forbidden" });
    res.writeHead(204, { ...BASE_HEADERS, ...cors, "access-control-allow-methods": "GET, HEAD", "access-control-max-age": "600" });
    return res.end();
  }
  if (req.method !== "GET" && req.method !== "HEAD") return sendJSON(res, 405, { ok: false }, { ...cors, allow: "GET, HEAD, OPTIONS" });

  // 3. the file
  let body, type, cache;
  try {
    if (route.kind === "manifest") {
      body = Buffer.from(JSON.stringify({ id: await currentRelease(cfg.dataDir) }));
      type = "application/json; charset=utf-8";
      cache = "no-store";
    } else {
      body = await fs.readFile(path.join(cfg.dataDir, route.rel));
      type = route.type;
      cache = IMMUTABLE;
    }
  } catch (e) {
    if (e.code === "ENOENT") return sendJSON(res, route.kind === "manifest" ? 503 : 404, { ok: false }, cors);
    console.error("[read]", e.message);
    return sendJSON(res, 500, { ok: false }, cors);
  }
  res.writeHead(200, { ...BASE_HEADERS, ...cors, "content-type": type, "content-length": body.length, "cache-control": cache });
  res.end(req.method === "HEAD" ? undefined : body);
}
