// From a publish request of the sheet to the files of a release — shared by both data servers
// (receiver.mjs on our own machine, edge.mjs on Supabase). Checks and bytes in, files out;
// storing them is the caller's job. Web Crypto only (no node:crypto): runs in Node and Deno.
//
// Nothing goes live unless every check passes: signature, freshness, every tab and row valid
// (same rules the website uses), every referenced photo present and a real JPEG/PNG/WebP.
import { Buffer } from "node:buffer";
import { SCHEMA_VERSION, TABS, validateTab, settingsMap } from "../assets/js/schema.js";
import { cleanPhoto } from "./photo.mjs";
import { TYPES } from "./rules.mjs";

export const OPTIONAL_TABS = new Set(["faculties"]);
export const PHOTO_COLS = { members: "photo_file", council: "photo_file", parties: "logo_file" };
export const MAX_SKEW_S = 300;

export class UserError extends Error {
  constructor(problems) { super(problems.join("\n")); this.problems = problems; }
}

const enc = new TextEncoder();
const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
const unhex = (s) => Uint8Array.from(s.match(/../g), (h) => parseInt(h, 16));

/**
 * "" when the body was signed by the sheet: hex HMAC-SHA256(secret, `${ts}.${body}`), ts within
 * 5 minutes. Otherwise the reason (for the log only — the caller answers a plain 401).
 * crypto.subtle.verify compares in constant time.
 */
export async function checkSignature(secret, ts, sig, body, now = Date.now() / 1000) {
  if (!/^\d{9,11}$/.test(ts || "") || !/^[0-9a-f]{64}$/.test(sig || "")) return "missing or malformed signature headers";
  if (Math.abs(now - Number(ts)) > MAX_SKEW_S) return "timestamp too old or in the future";
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const head = enc.encode(`${ts}.`);
  const data = new Uint8Array(head.length + body.length);
  data.set(head);
  data.set(body, head.length);
  return (await crypto.subtle.verify("HMAC", key, unhex(sig), data)) ? "" : "bad signature";
}

/** 20260101T120000-a1b2c3 — sorts by time, unique enough for one publisher. */
export function newReleaseId(date = new Date()) {
  const rnd = hex(crypto.getRandomValues(new Uint8Array(3)));
  return date.toISOString().replace(/[-:]/g, "").replace(/\..+/, "") + "-" + rnd;
}

/* CSV out: only schema columns, in schema order */
const cell = (v) => {
  const s = String(v ?? "");
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function toCSV(tab, rows) {
  const keys = TABS[tab].map(([k]) => k);
  return [keys.join(","), ...rows.map((r) => keys.map((k) => cell(r[k])).join(","))].join("\n") + "\n";
}

/**
 * Validate a payload and turn it into release files.
 * → { files: [{ name: "<tab>.csv", text }], photos: [{ name: "<hash>.<ext>", bytes, type }], counts, photoCount }
 * Throws UserError (a list of Thai problems for the sheet) when anything is wrong.
 */
export async function prepareRelease(payload) {
  const problems = [];
  if (!payload || typeof payload !== "object" || typeof payload.tabs !== "object" || !payload.tabs) throw new UserError(["รูปแบบข้อมูลไม่ถูกต้อง"]);

  const out = {};
  for (const tab of Object.keys(TABS)) {
    const table = payload.tabs[tab];
    if (table === undefined && OPTIONAL_TABS.has(tab)) { out[tab] = []; continue; }
    if (!Array.isArray(table) || !table.every((r) => Array.isArray(r) && r.every((c) => typeof c === "string"))) {
      problems.push(`ไม่พบแท็บ ${tab} หรือรูปแบบไม่ถูกต้อง`); continue;
    }
    if (table.length > 2000) { problems.push(`แท็บ ${tab} มีแถวมากเกินไป`); continue; }
    try {
      const { rows, problems: p } = validateTab(tab, table);
      problems.push(...p);
      out[tab] = rows;
    } catch (e) { problems.push(e.message); }
  }
  if (out.settings && settingsMap(out.settings).schema_version !== SCHEMA_VERSION) {
    problems.push(`settings: schema_version ต้องเป็น ${SCHEMA_VERSION} (เทมเพลตกับเว็บคนละรุ่น)`);
  }

  // photos: every name used in a row must be sent, and must be a real image
  const sent = payload.photos && typeof payload.photos === "object" ? payload.photos : {};
  const cleaned = new Map(); // sheet name → { name, bytes, type }
  for (const [tab, col] of Object.entries(PHOTO_COLS)) {
    for (const row of out[tab] || []) {
      const name = row[col];
      if (!name || cleaned.has(name)) continue;
      const b64 = sent[name];
      if (typeof b64 !== "string") { problems.push(`${tab}: ไม่พบรูป ${name} ในโฟลเดอร์ Drive`); continue; }
      try {
        const { bytes, ext } = cleanPhoto(Buffer.from(b64, "base64"));
        const hash = hex(await crypto.subtle.digest("SHA-256", bytes)).slice(0, 20);
        cleaned.set(name, { name: `${hash}.${ext}`, bytes, type: TYPES[ext] });
      } catch (e) { problems.push(`รูป ${name}: ${e.message}`); }
    }
  }
  if (problems.length) throw new UserError(problems);

  for (const [tab, col] of Object.entries(PHOTO_COLS)) {
    for (const row of out[tab]) if (row[col]) row[col] = cleaned.get(row[col]).name;
  }
  const photos = [...new Map([...cleaned.values()].map((p) => [p.name, p])).values()]; // same bytes → one file
  return {
    files: Object.keys(TABS).map((tab) => ({ name: `${tab}.csv`, text: toCSV(tab, out[tab]) })),
    photos,
    counts: Object.fromEntries(Object.keys(TABS).map((t) => [t, out[t].length])),
    photoCount: cleaned.size,
  };
}
