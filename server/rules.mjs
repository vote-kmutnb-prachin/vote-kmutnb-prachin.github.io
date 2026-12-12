// HTTP rules shared by both data servers — the Node one on a machine of ours (receiver.mjs +
// read.mjs) and the Supabase Edge Function (edge.mjs). No node:* imports: runs in Node and Deno.
import { TABS } from "../assets/js/schema.js";

export const RELEASE_ID = /^\d{8}T\d{6}-[a-z0-9]{3,12}$/;
export const TAB_RE = new RegExp(`^/releases/(\\d{8}T\\d{6}-[a-z0-9]{3,12})/(${Object.keys(TABS).join("|")})\\.csv$`);
export const PHOTO_RE = /^\/photos\/([0-9a-f]{20})\.(jpg|png|webp)$/;
export const TYPES = { csv: "text/csv; charset=utf-8", json: "application/json; charset=utf-8", jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
export const IMMUTABLE = "public, max-age=31536000, immutable";

// On every response (OWASP HTTP Security Response Headers, for a data-only API).
export const BASE_HEADERS = {
  "x-content-type-options": "nosniff",
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'; sandbox",
  "cross-origin-resource-policy": "same-origin", // no-cors embedding by other sites is refused by the browser too
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
  "strict-transport-security": "max-age=31536000",
};

/** ALLOWED_ORIGIN must be exactly scheme://host[:port]; https except for a dev server on this machine. */
export function parseOrigin(value) {
  let u;
  try { u = new URL(value); } catch { throw new Error("ALLOWED_ORIGIN is missing or not a URL (e.g. https://so.example.com)"); }
  if (u.origin !== value) throw new Error(`ALLOWED_ORIGIN must be only scheme://host, without a path or slash — e.g. ${u.origin}`);
  if (u.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(u.hostname)) throw new Error("ALLOWED_ORIGIN must be https://");
  return value;
}
