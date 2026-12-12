// Column contract with the Google Sheet. Mirrors tools/make_template.py — keep both in sync
// and bump SCHEMA_VERSION together when columns change.
//
// Every value from the sheet is treated as untrusted: it is type-checked here, and the UI
// only ever writes it with textContent / setAttribute on safe attributes.

export const SCHEMA_VERSION = "1";

const MAX_TEXT = 600;
const FILE_RE = /^[a-z0-9][a-z0-9-]{0,60}\.(webp|jpg|jpeg|png)$/;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

// Hosts each kind of link may point to (exact host or a subdomain of it).
export const LINK_HOSTS = {
  Facebook: ["facebook.com", "fb.com", "fb.me"],
  Instagram: ["instagram.com"],
  TikTok: ["tiktok.com"],
  "LINE OpenChat": ["line.me"],
  YouTube: ["youtube.com", "youtu.be"],
  pdf: ["drive.google.com", "docs.google.com", "kmutnb.ac.th"],
  form: ["forms.gle", "docs.google.com"],
};

const LISTS = {
  positions: null, // free list in the sheet; any non-empty text is fine (shown as text only)
  faculties: null,
  platforms: Object.keys(LINK_HOSTS).filter((k) => k !== "pdf" && k !== "form"),
  tracks: ["ทั้งสองแบบ", "คณะกรรมการบริหาร", "สภานักศึกษา"],
  statuses: ["เสร็จแล้ว", "ตอนนี้", "รอประกาศ"],
  categories: ["การรับสมัคร", "รายชื่อผู้สมัคร", "วันเลือกตั้ง", "อื่น ๆ"],
  visibility: ["แสดง", "ซ่อน"],
};

// [key, type, required]
export const TABS = {
  settings: [["key", "text", true], ["value", "text", false]],
  parties: [["party_id", "int:1-20", true], ["number", "int:1-20", true], ["name", "text", true], ["short_name", "text", false],
    ["slogan", "text", false], ["color", "hex", true], ["logo_file", "file", false], ["about", "text", false], ["visible", "list:visibility", true]],
  members: [["party_id", "int:1-20", true], ["order", "int:1-15", true], ["position", "text", true], ["name", "text", true],
    ["faculty", "text", true], ["year", "int:1-8", true], ["photo_file", "file", false], ["intro", "text", false]],
  policies: [["party_id", "int:1-20", true], ["order", "int:1-20", true], ["title", "text", true], ["detail", "text", false]],
  channels: [["party_id", "int:1-20", true], ["platform", "list:platforms", true], ["label", "text", true], ["url", "link:platform", true]],
  council: [["number", "int:1-60", true], ["name", "text", true], ["faculty", "text", true], ["year", "int:1-8", true],
    ["photo_file", "file", false], ["slogan", "text", false], ["intro", "text", false]],
  schedule: [["order", "int:1-30", true], ["track", "list:tracks", true], ["date", "date", false], ["date_text", "text", false],
    ["title", "text", true], ["detail", "text", false], ["status", "list:statuses", true]],
  faculties: [["name", "text", true], ["short_name", "text", false]],
  announcements: [["number", "text", true], ["date", "date", false], ["category", "list:categories", true], ["track", "list:tracks", true],
    ["title", "text", true], ["summary", "text", false], ["pdf_url", "link:pdf", false]],
};

// Settings keys and the link kind each URL setting must match.
export const SETTING_LINKS = {
  exec_form_url: "form",
  council_form_url: "form",
  ect_facebook_url: "Facebook",
  ect_instagram_url: "Instagram",
};

export function cleanText(v) {
  // drop control chars (keeps Thai, emoji, newlines→space), trim, cap length
  return String(v ?? "")
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_TEXT);
}

export function safeLink(raw, kind) {
  const s = cleanText(raw);
  if (!s) return "";
  let u;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password) return null;
  const hosts = LINK_HOSTS[kind];
  if (!hosts) return null;
  const h = u.hostname.toLowerCase();
  if (!hosts.some((d) => h === d || h.endsWith("." + d))) return null;
  return kind === "pdf" ? tidyDrive(u) : u.href;
}

// Any Drive share link (…/file/d/ID/view?usp=sharing, open?id=ID, uc?id=ID&export=download)
// becomes the plain viewer link, so it opens the file in the browser instead of downloading.
function tidyDrive(u) {
  if (u.hostname.toLowerCase() !== "drive.google.com") return u.href;
  const id = (u.pathname.match(/^\/file\/d\/([\w-]{10,})/) || [])[1] || u.searchParams.get("id");
  return id && /^[\w-]{10,}$/.test(id) ? `https://drive.google.com/file/d/${id}/view` : u.href;
}

// Accepts 2026-12-11, 11/12/2026 (day first, as Thai-locale Sheets shows it) and Buddhist years (2569).
export function parseDate(raw) {
  const s = cleanText(raw);
  if (!s) return "";
  let y, m, d;
  let r = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (r) [y, m, d] = [+r[1], +r[2], +r[3]];
  else if ((r = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s))) [d, m, y] = [+r[1], +r[2], +r[3]];
  else return null;
  if (y > 2400) y -= 543;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d || y < 2020 || y > 2045) return null;
  return dt.toISOString().slice(0, 10);
}

function check(type, raw, row) {
  if (type === "text") return cleanText(raw);
  if (type === "hex") { const s = cleanText(raw); return s === "" ? "" : HEX_RE.test(s) ? s.toLowerCase() : null; }
  if (type === "file") { const s = cleanText(raw).toLowerCase(); return s === "" ? "" : FILE_RE.test(s) ? s : null; }
  if (type === "date") return parseDate(raw);
  if (type.startsWith("int:")) {
    const s = cleanText(raw);
    if (s === "") return "";
    const [a, b] = type.slice(4).split("-").map(Number);
    const n = Number(s);
    return Number.isInteger(n) && n >= a && n <= b ? n : null;
  }
  if (type.startsWith("list:")) {
    const s = cleanText(raw);
    if (s === "") return "";
    const allowed = LISTS[type.slice(5)];
    return !allowed || allowed.includes(s) ? s : null;
  }
  if (type.startsWith("link:")) {
    const kind = type.slice(5);
    return safeLink(raw, kind === "platform" ? row.platform : kind);
  }
  return null;
}

// rows: string[][] incl. header. Returns { rows, problems } or throws on a bad header.
export function validateTab(tab, table) {
  const cols = TABS[tab];
  const header = (table[0] || []).map((h) => cleanText(h));
  const index = {};
  for (const [key] of cols) {
    const i = header.indexOf(key);
    if (i < 0) throw new Error(`แท็บ ${tab}: ไม่พบคอลัมน์ "${key}"`);
    index[key] = i;
  }
  const out = [];
  const problems = [];
  table.slice(1).forEach((cells, n) => {
    if (cells.every((c) => cleanText(c) === "")) return; // blank row
    const row = {};
    const bad = new Set();
    for (const [key, type] of cols) {
      const v = check(type, cells[index[key]], row);
      if (v === null) { problems.push(`${tab} แถว ${n + 2}: ค่าใน ${key} ไม่ถูกต้อง`); bad.add(key); row[key] = ""; continue; }
      row[key] = v;
    }
    // a wrong value is reported once, not again as missing; a row without a required value is left out
    const missing = cols.filter(([k, , req]) => req && row[k] === "" && !bad.has(k)).map(([k]) => k);
    if (missing.length) { problems.push(`${tab} แถว ${n + 2}: ขาด ${missing.join(", ")} — ข้ามแถวนี้`); return; }
    if (cols.some(([k, , req]) => req && bad.has(k))) return;
    out.push(row);
  });
  return { rows: out, problems };
}

export function settingsMap(rows) {
  const s = {};
  for (const { key, value } of rows) s[key] = value;
  for (const [k, kind] of Object.entries(SETTING_LINKS)) {
    const v = safeLink(s[k], kind);
    s[k] = v || "";
  }
  for (const k of ["election_date", "debate_date", "apply_open", "apply_close"]) s[k] = parseDate(s[k]) || "";
  return s;
}
