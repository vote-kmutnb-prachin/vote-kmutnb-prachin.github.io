import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseCSV } from "../assets/js/csv.js";
import { TABS } from "../assets/js/schema.js";
import { createServer, ensureInitial, sign, rollback } from "../server/receiver.mjs";
import { cleanPhoto } from "../server/photo.mjs";

const SECRET = "test-secret-made-up-0123456789abcdef";
const fx = (f) => fs.readFileSync(new URL(`fixtures/${f}`, import.meta.url));
const root = new URL("..", import.meta.url);
let dir, server, base;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "so-pub-"));
  await ensureInitial(dir, new URL("data/sample", root).pathname.replace(/^\/(\w:)/, "$1"));
  server = createServer({ secret: SECRET, dataDir: dir, allowedOrigin: "https://so.example.test" });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

// demo data as the sheet would send it, with one photo
function payload(edit = (p) => p) {
  const tabs = {};
  for (const t of Object.keys(TABS)) tabs[t] = parseCSV(fs.readFileSync(new URL(`data/sample-demo/${t}.csv`, root), "utf8"));
  const m = tabs.members; m[1][m[0].indexOf("photo_file")] = "p1-01.jpg";
  return edit({ schema_version: "1", tabs, photos: { "p1-01.jpg": fx("photo-exif.jpg").toString("base64") } });
}
async function post(obj, { secret = SECRET, ts = Math.floor(Date.now() / 1000), body } = {}) {
  body ??= JSON.stringify(obj);
  const res = await fetch(`${base}/api/publish`, { method: "POST", body,
    headers: { "content-type": "application/json", "x-so-timestamp": String(ts), "x-so-signature": sign(secret, String(ts), body) } });
  return { status: res.status, json: await res.json() };
}
const live = (f) => fs.readFileSync(path.join(dir, "live", f), "utf8");

test("first start serves the empty state", () => {
  assert.equal(parseCSV(live("parties.csv")).length, 1);
});

test("wrong key, stale time and replay are refused", async () => {
  assert.equal((await post(payload(), { secret: "x".repeat(40) })).status, 401);
  assert.equal((await post(payload(), { ts: Math.floor(Date.now() / 1000) - 3600 })).status, 401);
  const body = JSON.stringify({ tabs: {} });
  const ts = Math.floor(Date.now() / 1000);
  await post(null, { body, ts });
  assert.equal((await post(null, { body, ts })).status, 409);
});

test("valid publish goes live; photo renamed by hash and metadata stripped", async () => {
  const r = await post(payload());
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.counts.parties, 3);
  const members = parseCSV(live("members.csv"));
  const file = members[1][members[0].indexOf("photo_file")];
  assert.match(file, /^[0-9a-f]{20}\.jpg$/);
  const bytes = fs.readFileSync(path.join(dir, "photos", file));
  assert.equal(bytes.includes("Exif"), false);
  assert.equal(bytes.includes("MadeUpCam"), false);
  assert.equal(bytes.includes("secret-comment"), false);
  // only schema columns are written, even if the sheet sends more
  assert.deepEqual(parseCSV(live("settings.csv"))[0], ["key", "value"]);
});

test("a bad row rejects the whole publish and keeps the previous data", async () => {
  const before = live("parties.csv");
  const r = await post(payload((p) => { p.tabs.parties[1][p.tabs.parties[0].indexOf("color")] = "red"; return p; }));
  assert.equal(r.status, 422);
  assert.match(r.json.problems.join(), /parties แถว 2/);
  assert.equal(live("parties.csv"), before);
});

test("missing photo and fake image are refused", async () => {
  let r = await post(payload((p) => { p.photos = {}; return p; }));
  assert.equal(r.status, 422);
  assert.match(r.json.problems.join(), /p1-01\.jpg/);
  r = await post(payload((p) => { p.photos["p1-01.jpg"] = fx("not-image.jpg").toString("base64"); return p; }));
  assert.equal(r.status, 422);
});

test("png text and webp exif are stripped", () => {
  const p = cleanPhoto(fx("photo-text.png"));
  assert.equal(p.ext, "png"); assert.equal(p.bytes.includes("made-up-author"), false);
  const w = cleanPhoto(fx("photo.webp"));
  assert.equal(w.ext, "webp"); assert.equal(w.bytes.includes("MadeUpCam"), false);
  assert.equal(w.bytes.readUInt32LE(4), w.bytes.length - 8);
});

test("a relative data folder still links live to the right release", async () => {
  const rel = path.relative(process.cwd(), fs.mkdtempSync(path.join(os.tmpdir(), "so-rel-")));
  await ensureInitial(rel, new URL("data/sample", root).pathname.replace(/^\/(\w:)/, "$1"));
  assert.equal(parseCSV(fs.readFileSync(path.join(rel, "live", "settings.csv"), "utf8"))[0][0], "key");
  fs.rmSync(rel, { recursive: true, force: true });
});

test("rollback returns to the previous release", async () => {
  await rollback(dir);
  assert.equal(parseCSV(live("parties.csv")).length, 1); // back to the empty state
});

test("Apps Script sends exactly the schema columns", () => {
  const code = fs.readFileSync(new URL("apps-script/Code.gs", root), "utf8");
  const block = code.slice(code.indexOf("var PUBLIC = {"), code.indexOf("};", code.indexOf("var PUBLIC = {")));
  for (const [tab, cols] of Object.entries(TABS)) {
    const m = new RegExp(`${tab}: \\[([^\\]]*)\\]`).exec(block);
    assert.ok(m, `Code.gs missing ${tab}`);
    assert.deepEqual(m[1].split(",").map((s) => s.trim().replace(/"/g, "")), cols.map(([k]) => k), tab);
  }
});
