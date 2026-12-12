// Loads the published data set, validates it, and keeps a last-good copy in localStorage
// so an outage of the data server never shows a broken page to returning visitors.
//
// live   (CONFIG.dataBase set — the data server: a Supabase Edge Function, or our own machine):
//          <dataBase>/live/manifest.json      → { id }   tiny, re-checked every visit
//          <dataBase>/releases/<id>/<tab>.csv            never changes → kept by the browser
//          <photoBase>/<hash>.jpg                         never changes → kept by the browser
//        Every tab of one page comes from the same release, so a publish can't mix old and new data.
// sample (CONFIG.dataBase empty): data/<set>/<tab>.csv from this repo. Default set = nothing announced
//        yet; ?sample=demo (3 made-up parties) / ?sample=many (7) work on localhost only.
import { CONFIG } from "./config.js";
import { parseCSV } from "./csv.js";
import { SCHEMA_VERSION, settingsMap, validateTab } from "./schema.js";

const MAX_BYTES = 1_000_000;
// Time budget for one page load — manifest and every tab together, not per request.
// With a saved copy we'd rather show it quickly (marked "may be out of date") than keep people
// on a loading page while the server is slow; on a first visit there is nothing to fall back to, so wait longer.
const BUDGET_MS = 8_000;
const BUDGET_FIRST_MS = 15_000;
const ID_RE = /^\d{8}T\d{6}-[a-z0-9]{3,12}$/;
const OPTIONAL = new Set(["faculties"]); // nice-to-have: the page still works without it

const LOCAL = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
const LIVE = Boolean(CONFIG.dataBase);
const SAMPLE = LIVE ? "" : (LOCAL && { demo: "sample-demo", many: "sample-many" }[new URLSearchParams(location.search).get("sample")]) || "sample";
const STORE = `so-election:v${SCHEMA_VERSION}:${LIVE ? "live" : SAMPLE}`;

// https only (plain http allowed for a server on this machine while testing); no login, query or #.
function checked(value) {
  const u = new URL(value);
  const ok = u.protocol === "https:" || (LOCAL && u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname));
  if (!ok || u.username || u.password || u.search || u.hash) throw new Error("CONFIG.dataBase / photoBase ต้องเป็นลิงก์ https://");
  return u.href.replace(/\/+$/, "");
}
// the data server (Supabase: https://<ref>.supabase.co/functions/v1/data · our own machine: https://data.example.com)
const base = () => checked(CONFIG.dataBase);

// photos: Supabase serves them from a public bucket (photoBase); our own server under <dataBase>/photos
export function photoURL(file) {
  if (!LIVE) return `assets/img/candidates/${file}`;
  return `${CONFIG.photoBase ? checked(CONFIG.photoBase) : `${base()}/photos`}/${file}`;
}

async function get(url, signal, { fresh = false } = {}) {
  const res = await fetch(url, { signal, credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
    cache: fresh ? "no-store" : "default" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text(); // the signal also stops a body that trickles in
  if (text.length > MAX_BYTES) throw new Error("ไฟล์ใหญ่เกินไป");
  return text;
}

async function currentRelease(signal) {
  const m = JSON.parse(await get(`${base()}/live/manifest.json`, signal, { fresh: true }));
  if (!m || !ID_RE.test(m.id)) throw new Error("manifest ไม่ถูกต้อง");
  return m.id;
}

async function fetchTab(id, tab, signal) {
  const url = LIVE ? `${base()}/releases/${id}/${tab}.csv` : new URL(`data/${SAMPLE}/${tab}.csv`, document.baseURI).href;
  const text = await get(url, signal, { fresh: !LIVE });
  if (/^\s*</.test(text)) throw new Error(`แท็บ ${tab} ไม่ใช่ CSV`);
  const { rows, problems } = validateTab(tab, parseCSV(text));
  if (problems.length) console.warn("[ข้อมูล]", ...problems);
  return rows;
}

function readStore() {
  try { return JSON.parse(localStorage.getItem(STORE) || "null"); } catch { return null; }
}
function writeStore(store) {
  try { localStorage.setItem(STORE, JSON.stringify(store)); } catch { /* storage full or blocked: fine */ }
}
const complete = (store, want) => store && want.every((t) => store.tabs?.[t] || OPTIONAL.has(t));

function build(tabs, want, stale) {
  const data = { settings: settingsMap(tabs.settings), stale };
  for (const t of want.slice(1)) data[t] = tabs[t] || [];
  return data;
}

/**
 * Load the tabs a page needs (settings is always included).
 * Resolves to { settings, <tab>: rows[], stale } — stale = showing the last good copy.
 */
export async function loadData(tabs) {
  const want = ["settings", ...tabs.filter((t) => t !== "settings")];
  const store = readStore();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error("เซิร์ฟเวอร์ตอบช้าเกินไป")), complete(store, want) ? BUDGET_MS : BUDGET_FIRST_MS);
  try {
    return await load(want, store, ctrl.signal);
  } finally {
    clearTimeout(timer);
  }
}

async function load(want, store, signal) {
  const lastGood = () => {
    if (!complete(store, want)) return null;
    console.warn("[ข้อมูล] ใช้ข้อมูลชุดล่าสุดที่เก็บไว้ในเครื่อง");
    return build(store.tabs, want, true);
  };

  let id;
  try {
    // re-check the release at most every recheckSeconds while browsing between pages
    const recent = LIVE && store?.id && Date.now() - (store.checked || 0) < (CONFIG.recheckSeconds ?? 20) * 1000;
    id = LIVE ? (recent ? store.id : await currentRelease(signal)) : SAMPLE;
  } catch (err) {
    console.warn("[ข้อมูล] เชื่อมต่อเซิร์ฟเวอร์ข้อมูลไม่ได้:", err.message);
    const old = lastGood();
    if (old) return old;
    throw new Error("เชื่อมต่อเซิร์ฟเวอร์ข้อมูลไม่ได้");
  }

  const got = store?.id === id && LIVE ? { ...store.tabs } : {};
  try {
    await Promise.all(want.filter((t) => !got[t]).map(async (t) => {
      try { got[t] = await fetchTab(id, t, signal); }
      catch (err) { if (OPTIONAL.has(t)) got[t] = []; else throw new Error(`โหลดแท็บ ${t} ไม่ได้ (${err.message})`); }
    }));
  } catch (err) {
    console.warn("[ข้อมูล]", err.message);
    const old = lastGood();
    if (old) return old;
    throw err;
  }

  // Whole-dataset guard: a schema mismatch means the sheet and the site are different versions — never mix.
  if (settingsMap(got.settings).schema_version !== SCHEMA_VERSION) {
    console.warn(`[ข้อมูล] schema_version ไม่ตรง (เว็บต้องการ ${SCHEMA_VERSION})`);
    const old = store?.id !== id ? lastGood() : null;
    if (old) return old;
    throw new Error(`โครงสร้างข้อมูลไม่ตรงกับเว็บ (schema_version ต้องเป็น ${SCHEMA_VERSION})`);
  }
  writeStore({ id, checked: Date.now(), tabs: got });
  return build(got, want, false);
}
