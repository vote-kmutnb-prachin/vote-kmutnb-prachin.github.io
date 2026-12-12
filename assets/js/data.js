// Loads tabs from the PUBLISH copy of the sheet (CSV), validates them, and keeps a
// last-good copy in localStorage so a broken edit or an outage never shows bad data.
import { CONFIG } from "./config.js";
import { parseCSV } from "./csv.js";
import { SCHEMA_VERSION, settingsMap, validateTab } from "./schema.js";

const MAX_BYTES = 1_000_000;
const TIMEOUT_MS = 10_000;
// sample mode only. Default = nothing announced yet (safe to put online before the sheet is linked).
// ?sample=demo → made-up 3 parties · ?sample=many → made-up 7 parties
// The demo sets exist only on a dev machine; online the switch is ignored (and the files aren't deployed).
const LOCAL = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
const SAMPLE = CONFIG.mode === "sheet" ? ""
  : (LOCAL && { demo: "sample-demo", many: "sample-many" }[new URLSearchParams(location.search).get("sample")]) || "sample";
const KEY = (tab) => `so-election:v${SCHEMA_VERSION}:${CONFIG.mode}${SAMPLE ? `:${SAMPLE}` : ""}:${tab}`;

function sourceURL(tab) {
  if (CONFIG.mode !== "sheet") return new URL(`data/${SAMPLE}/${tab}.csv`, document.baseURI).href;
  const id = CONFIG.publishId;
  const gid = CONFIG.gids[tab];
  if (!/^2PACX-[A-Za-z0-9_-]{20,}$/.test(id) || !/^\d{1,12}$/.test(String(gid))) {
    throw new Error(`ยังไม่ได้ตั้งค่า publishId / gid ของแท็บ ${tab} ใน assets/js/config.js`);
  }
  return `https://docs.google.com/spreadsheets/d/e/${id}/pub?gid=${gid}&single=true&output=csv`;
}

async function fetchTab(tab) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(sourceURL(tab), {
      signal: ctrl.signal, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", redirect: "follow",
    });
    if (!res.ok) throw new Error(`โหลดแท็บ ${tab} ไม่ได้ (HTTP ${res.status})`);
    const text = await res.text();
    if (text.length > MAX_BYTES) throw new Error(`แท็บ ${tab} ใหญ่เกินไป`);
    if (/^\s*</.test(text)) throw new Error(`แท็บ ${tab} ไม่ใช่ CSV — ตรวจว่าเผยแพร่เป็น CSV แล้ว`);
    const { rows, problems } = validateTab(tab, parseCSV(text));
    if (problems.length) console.warn("[ข้อมูล]", ...problems);
    return rows;
  } finally {
    clearTimeout(timer);
  }
}

function readCache(tab) {
  try { return JSON.parse(localStorage.getItem(KEY(tab)) || "null"); } catch { return null; }
}
function writeCache(tab, rows) {
  try { localStorage.setItem(KEY(tab), JSON.stringify({ t: Date.now(), rows })); } catch { /* storage full/blocked: fine */ }
}

// Nice-to-have tabs: if one can't load, the page still works without it.
const OPTIONAL = new Set(["faculties"]);

async function loadTab(tab) {
  const cached = readCache(tab);
  const fresh = cached && Date.now() - cached.t < CONFIG.cacheMinutes * 60_000;
  if (fresh && CONFIG.mode === "sheet") return { rows: cached.rows, stale: false };
  try {
    const rows = await fetchTab(tab);
    return { rows, stale: false, fresh: true };
  } catch (err) {
    console.warn("[ข้อมูล]", err.message);
    if (cached) return { rows: cached.rows, stale: true };
    if (OPTIONAL.has(tab)) return { rows: [], stale: false };
    throw err;
  }
}

/**
 * Load the tabs a page needs (settings is always included).
 * Resolves to { settings, <tab>: rows[], stale } — stale = showing the last good copy.
 */
export async function loadData(tabs) {
  const want = ["settings", ...tabs.filter((t) => t !== "settings")];
  const results = await Promise.all(want.map(loadTab));
  const byTab = Object.fromEntries(want.map((t, i) => [t, results[i]]));

  // Whole-dataset guard: a schema mismatch means the sheet structure changed — never mix.
  const settings = settingsMap(byTab.settings.rows);
  if (settings.schema_version !== SCHEMA_VERSION) {
    const old = want.map(readCache);
    if (old.every(Boolean)) {
      console.warn("[ข้อมูล] schema_version ไม่ตรง — ใช้ข้อมูลชุดล่าสุดที่ถูกต้อง");
      const data = { settings: settingsMap(old[0].rows), stale: true };
      want.slice(1).forEach((t, i) => (data[t] = old[i + 1].rows));
      return data;
    }
    throw new Error(`โครงสร้างข้อมูลไม่ตรงกับเว็บ (schema_version ต้องเป็น ${SCHEMA_VERSION})`);
  }
  for (const t of want) if (byTab[t].fresh) writeCache(t, byTab[t].rows);

  const data = { settings, stale: results.some((r) => r.stale) };
  for (const t of want.slice(1)) data[t] = byTab[t].rows;
  return data;
}
