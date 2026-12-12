// Data server for the election website (the site itself is static, on GitHub Pages).
//
//   POST /api/publish   the "เผยแพร่ขึ้นเว็บ" button in the master Google Sheet
//                       body = JSON { schema_version, tabs: { <tab>: string[][] }, photos: { <name>: base64 } }
//                       X-SO-Timestamp: unix seconds
//                       X-SO-Signature: hex HMAC-SHA256(PUBLISH_SECRET, `${timestamp}.${body}`)
//   GET  /live/manifest.json, /releases/<id>/<tab>.csv, /photos/<file>   read side — see read.mjs
//   GET  /api/health    Docker healthcheck only (answers from inside the container, 404 elsewhere)
//
// Nothing goes live unless every check passes: signature, freshness, no replay, every tab and
// row valid (same rules the website uses), every referenced photo present and a real JPEG/PNG.
// Each publish is written as a new release folder and switched in atomically; old releases are
// kept for rollback (`node receiver.mjs rollback`).
//
// No npm dependencies — node:* modules only.
import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SCHEMA_VERSION, TABS, validateTab, settingsMap } from "../assets/js/schema.js";
import { cleanPhoto } from "./photo.mjs";
import { handleRead, matchRead, parseOrigin, sendJSON } from "./read.mjs";

const OPTIONAL_TABS = new Set(["faculties"]);
const PHOTO_COLS = { members: "photo_file", council: "photo_file", parties: "logo_file" };
const MAX_BODY = 30 * 1024 * 1024;
const MAX_SKEW_S = 300;
const KEEP_RELEASES = 20;
const FAIL_LIMIT = 10;              // refused publish attempts per address …
const FAIL_WINDOW_MS = 10 * 60_000; // … per 10 minutes, then 429 until the window ends

export function config(env = process.env) {
  const secret = env.PUBLISH_SECRET || "";
  if (secret.length < 32) throw new Error("PUBLISH_SECRET must be at least 32 characters");
  return { secret, allowedOrigin: parseOrigin(env.ALLOWED_ORIGIN), dataDir: path.resolve(env.DATA_DIR || "./data-live"), port: Number(env.PORT || 8088),
    seedDir: path.resolve(env.SEED_DIR || fileURLToPath(new URL("../data/sample", import.meta.url))) };
}

/* ───────── signature ───────── */
export function sign(secret, ts, body) {
  return crypto.createHmac("sha256", secret).update(`${ts}.`).update(body).digest("hex");
}
function verify(secret, ts, sig, body, now = Date.now() / 1000) {
  if (!/^\d{9,11}$/.test(ts || "") || !/^[0-9a-f]{64}$/.test(sig || "")) return "missing or malformed signature headers";
  if (Math.abs(now - Number(ts)) > MAX_SKEW_S) return "timestamp too old or in the future";
  const want = Buffer.from(sign(secret, ts, body), "hex");
  const got = Buffer.from(sig, "hex");
  return crypto.timingSafeEqual(want, got) ? "" : "bad signature";
}
const seen = new Map(); // signature → expiry (replay guard)
function replayed(sig) {
  const now = Date.now();
  for (const [k, t] of seen) if (t < now) seen.delete(k);
  if (seen.has(sig)) return true;
  seen.set(sig, now + MAX_SKEW_S * 2 * 1000);
  return false;
}

/* ───────── CSV out (only schema columns, in schema order) ───────── */
const cell = (v) => {
  const s = String(v ?? "");
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
function toCSV(tab, rows) {
  const keys = TABS[tab].map(([k]) => k);
  return [keys.join(","), ...rows.map((r) => keys.map((k) => cell(r[k])).join(","))].join("\n") + "\n";
}

/* ───────── build a release from a payload (pure checks, then files) ───────── */
export async function buildRelease(payload, dataDir) {
  const problems = [];
  if (!payload || typeof payload !== "object" || typeof payload.tabs !== "object") throw new UserError(["รูปแบบข้อมูลไม่ถูกต้อง"]);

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
  const cleaned = new Map(); // sheet name → { name, bytes }
  for (const [tab, col] of Object.entries(PHOTO_COLS)) {
    for (const row of out[tab] || []) {
      const name = row[col];
      if (!name || cleaned.has(name)) continue;
      const b64 = sent[name];
      if (typeof b64 !== "string") { problems.push(`${tab}: ไม่พบรูป ${name} ในโฟลเดอร์ Drive`); continue; }
      try {
        const { bytes, ext } = cleanPhoto(Buffer.from(b64, "base64"));
        const hash = crypto.createHash("sha256").update(bytes).digest("hex").slice(0, 20);
        cleaned.set(name, { name: `${hash}.${ext}`, bytes });
      } catch (e) { problems.push(`รูป ${name}: ${e.message}`); }
    }
  }
  if (problems.length) throw new UserError(problems);

  for (const [tab, col] of Object.entries(PHOTO_COLS)) {
    for (const row of out[tab]) if (row[col]) row[col] = cleaned.get(row[col]).name;
  }

  // write photos (content-addressed, immutable), then the release, then switch
  const photoDir = path.join(dataDir, "photos");
  const relRoot = path.join(dataDir, "releases");
  await fs.mkdir(photoDir, { recursive: true });
  await fs.mkdir(relRoot, { recursive: true });
  for (const { name, bytes } of cleaned.values()) {
    const dest = path.join(photoDir, name);
    try { await fs.access(dest); } catch { await writeAtomic(dest, bytes); }
  }
  const id = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "") + "-" + crypto.randomBytes(3).toString("hex");
  const dir = path.join(relRoot, id);
  await fs.mkdir(dir);
  for (const tab of Object.keys(TABS)) await fs.writeFile(path.join(dir, `${tab}.csv`), toCSV(tab, out[tab]));
  const counts = Object.fromEntries(Object.keys(TABS).map((t) => [t, out[t].length]));
  await fs.writeFile(path.join(dir, "manifest.json"), JSON.stringify({ id, at: new Date().toISOString(), counts, photos: cleaned.size }, null, 2));
  await switchLive(dataDir, id);
  await prune(relRoot);
  return { id, counts, photos: cleaned.size };
}

export class UserError extends Error {
  constructor(problems) { super(problems.join("\n")); this.problems = problems; }
}

async function writeAtomic(file, bytes) {
  const tmp = `${file}.tmp-${process.pid}-${crypto.randomBytes(4).toString("hex")}`;
  await fs.writeFile(tmp, bytes);
  await fs.rename(tmp, file);
}

// data/live → releases/<id>. On Linux the symlink swap is atomic (rename over the old link).
async function switchLive(dataDir, id) {
  const live = path.join(dataDir, "live");
  const target = path.join("releases", id);
  if (process.platform === "win32") { // dev only: junctions need an absolute target and can't be renamed over
    await fs.rm(live, { force: true, recursive: false }).catch(() => {});
    await fs.symlink(path.resolve(dataDir, target), live, "junction");
    return;
  }
  const tmp = `${live}.tmp-${crypto.randomBytes(4).toString("hex")}`;
  await fs.symlink(target, tmp);
  await fs.rename(tmp, live);
}

async function prune(relRoot) {
  const all = (await fs.readdir(relRoot)).sort();
  for (const old of all.slice(0, Math.max(0, all.length - KEEP_RELEASES))) await fs.rm(path.join(relRoot, old), { recursive: true, force: true });
}

// First start: show the "not announced yet" state until the first publish arrives.
export async function ensureInitial(dataDir, seedDir) {
  try { await fs.access(path.join(dataDir, "live")); return false; } catch {}
  const id = "00000000T000000-initial";
  const dir = path.join(dataDir, "releases", id);
  await fs.mkdir(dir, { recursive: true });
  for (const tab of Object.keys(TABS)) await fs.copyFile(path.join(seedDir, `${tab}.csv`), path.join(dir, `${tab}.csv`));
  await switchLive(dataDir, id);
  return true;
}

export async function rollback(dataDir) {
  const relRoot = path.join(dataDir, "releases");
  const all = (await fs.readdir(relRoot)).sort();
  const cur = path.basename(await fs.realpath(path.join(dataDir, "live")));
  const i = all.indexOf(cur);
  if (i < 1) throw new Error("no earlier release to roll back to");
  await switchLive(dataDir, all[i - 1]);
  return all[i - 1];
}

/* ───────── http ───────── */
const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
// Behind Cloudflare Tunnel the real client address is CF-Connecting-IP (set by Cloudflare, which
// overwrites any value the client sends). The port is bound to 127.0.0.1, so only the tunnel reaches us.
const clientIp = (req) => String(req.headers["cf-connecting-ip"] || req.socket.remoteAddress || "?");

export function createServer(cfg) {
  if (!cfg.allowedOrigin) throw new Error("allowedOrigin is required");
  let busy = false;
  const fails = new Map(); // ip → { n, until }
  const blocked = (ip) => {
    const f = fails.get(ip);
    if (f && f.until < Date.now()) { fails.delete(ip); return false; }
    return Boolean(f && f.n >= FAIL_LIMIT);
  };
  const failed = (ip) => {
    if (fails.size > 5000) for (const [k, f] of fails) if (f.until < Date.now()) fails.delete(k);
    const f = fails.get(ip) || { n: 0, until: Date.now() + FAIL_WINDOW_MS };
    f.n += 1;
    fails.set(ip, f);
  };
  const send = sendJSON;

  const server = http.createServer(async (req, res) => {
    const url = req.url || "";

    // Docker healthcheck: only from inside the container, never through the tunnel.
    if (url === "/api/health") {
      const inside = req.method === "GET" && LOOPBACK.has(req.socket.remoteAddress) && !req.headers["cf-connecting-ip"];
      return inside ? send(res, 200, { ok: true }) : send(res, 404, { ok: false });
    }

    const route = matchRead(url);
    if (route) return handleRead(req, res, route, cfg);
    if (url !== "/api/publish") return send(res, 404, { ok: false });

    // ── publish: server-to-server only (Apps Script). Browsers never call this, so no CORS headers,
    //    and any request that carries browser fetch headers is refused outright.
    if (req.method !== "POST") return send(res, 405, { ok: false }, { allow: "POST" });
    if (req.headers.origin || req.headers["sec-fetch-site"]) return send(res, 403, { ok: false, error: "forbidden" });
    const ip = clientIp(req);
    if (blocked(ip)) { req.resume(); return send(res, 429, { ok: false, error: "too many failed attempts" }, { "retry-after": "600" }); }
    if (!/^application\/json\b/i.test(req.headers["content-type"] || "")) return send(res, 415, { ok: false, error: "json only" });
    if (Number(req.headers["content-length"] || 0) > MAX_BODY) { req.resume(); return send(res, 413, { ok: false, error: "too large" }); }

    const chunks = [];
    let size = 0;
    try {
      for await (const c of req) {
        size += c.length;
        if (size > MAX_BODY) { send(res, 413, { ok: false, error: "too large" }); req.destroy(); return; }
        chunks.push(c);
      }
    } catch { return; }
    const body = Buffer.concat(chunks);

    const ts = req.headers["x-so-timestamp"], sig = req.headers["x-so-signature"];
    const bad = verify(cfg.secret, ts, sig, body);
    if (bad) { failed(ip); console.warn(`[publish] rejected: ${bad} from ${ip}`); return send(res, 401, { ok: false, error: "unauthorized" }); }
    if (replayed(sig)) return send(res, 409, { ok: false, error: "already received" });
    if (busy) return send(res, 429, { ok: false, error: "กำลังเผยแพร่อีกรอบอยู่ ลองใหม่อีกสักครู่" });

    busy = true;
    try {
      const payload = JSON.parse(body.toString("utf8"));
      const r = await buildRelease(payload, cfg.dataDir);
      console.log(`[publish] live → ${r.id}`, JSON.stringify(r.counts), `photos ${r.photos}`);
      send(res, 200, { ok: true, ...r });
    } catch (e) {
      if (e instanceof UserError) return send(res, 422, { ok: false, problems: e.problems.slice(0, 50) });
      if (e instanceof SyntaxError) return send(res, 400, { ok: false, problems: ["ข้อมูลที่ส่งมาไม่ใช่ JSON"] });
      console.error("[publish] error", e);
      send(res, 500, { ok: false, problems: ["เซิร์ฟเวอร์ผิดพลาด ข้อมูลบนเว็บยังเป็นชุดเดิม"] });
    } finally { busy = false; }
  });
  // slow-client limits (OWASP: unrestricted resource consumption)
  server.headersTimeout = 15_000;
  server.requestTimeout = 120_000;
  server.keepAliveTimeout = 5_000;
  server.maxRequestsPerSocket = 1000;
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const cfg = config();
  if (process.argv[2] === "rollback") {
    rollback(cfg.dataDir).then((id) => console.log("live →", id), (e) => { console.error(e.message); process.exit(1); });
  } else {
    ensureInitial(cfg.dataDir, cfg.seedDir)
      .then((made) => { if (made) console.log("[publish] no data yet — showing the empty state"); })
      .then(() => createServer(cfg).listen(cfg.port, () =>
        console.log(`[data] listening on :${cfg.port}, data ${cfg.dataDir}, website ${cfg.allowedOrigin}`)));
  }
}
