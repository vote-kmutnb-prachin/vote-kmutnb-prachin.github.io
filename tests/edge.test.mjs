// The Supabase Edge Function (server/edge.mjs) against an in-memory stand-in for Supabase Storage,
// plus the request shapes server/supabase-store.mjs sends to the real Storage REST API.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseCSV } from "../assets/js/csv.js";
import { TABS } from "../assets/js/schema.js";
import { createEdgeHandler } from "../server/edge.mjs";
import { supabaseStore } from "../server/supabase-store.mjs";
import { sign } from "../server/receiver.mjs";

const SECRET = "test-secret-made-up-0123456789abcdef";
const SITE = "https://so.example.test";
const FN = "https://made-up-ref.supabase.co/functions/v1/data";
const root = new URL("..", import.meta.url);
const fx = (f) => fs.readFileSync(new URL(`fixtures/${f}`, import.meta.url));
const quiet = { log() {}, warn() {}, error() {} };

function memoryStore(clock) {
  const data = new Map(), photos = new Map();
  return {
    data, photos,
    async get(k) { return data.get(k)?.bytes ?? null; },
    async put(k, bytes, type) { data.set(k, { bytes, type, created: new Date(clock()).toISOString() }); },
    async list(folder) {
      const out = new Map();
      for (const [k, v] of data) {
        if (!k.startsWith(`${folder}/`)) continue;
        const rest = k.slice(folder.length + 1), i = rest.indexOf("/");
        out.set(i < 0 ? rest : rest.slice(0, i), { name: i < 0 ? rest : rest.slice(0, i), created: i < 0 ? v.created : "" });
      }
      return [...out.values()];
    },
    async remove(keys) { for (const k of keys) data.delete(k); },
    async listPhotos() { return [...photos.keys()]; },
    async putPhoto(name, bytes, type) { photos.set(name, { bytes, type }); },
  };
}

function setup() {
  let clock = Date.UTC(2026, 11, 12, 6, 0, 0);
  const t = { now: () => clock, tick: (ms) => { clock += ms; } };
  t.store = memoryStore(t.now);
  t.handle = createEdgeHandler({ secret: SECRET, allowedOrigin: SITE, store: t.store, now: t.now, log: quiet });
  t.get = (path, headers = { origin: SITE }, method = "GET") => t.handle(new Request(`${FN}${path}`, { method, headers }));
  t.publish = async (obj, { secret = SECRET, ts = Math.floor(clock / 1000), body, headers = {} } = {}) => {
    body ??= JSON.stringify(obj);
    const res = await t.handle(new Request(`${FN}/api/publish`, { method: "POST", body,
      headers: { "content-type": "application/json", "x-so-timestamp": String(ts), "x-so-signature": sign(secret, String(ts), body), ...headers } }));
    return { status: res.status, json: await res.json() };
  };
  return t;
}

// demo data as the sheet would send it, with one photo (has EXIF incl. GPS)
function payload(edit = (p) => p) {
  const tabs = {};
  for (const t of Object.keys(TABS)) tabs[t] = parseCSV(fs.readFileSync(new URL(`data/sample-demo/${t}.csv`, root), "utf8"));
  const m = tabs.members; m[1][m[0].indexOf("photo_file")] = "p1-01.jpg";
  return edit({ schema_version: "1", tabs, photos: { "p1-01.jpg": fx("photo-exif.jpg").toString("base64") } });
}

test("before the first publish: 503 for our site, 403 for anyone else", async () => {
  const t = setup();
  assert.equal((await t.get("/live/manifest.json")).status, 503);
  assert.equal((await t.get("/live/manifest.json", {})).status, 403);
});

test("publish → files in storage, photo cleaned into the public bucket, live switched last", async () => {
  const t = setup();
  const r = await t.publish(payload());
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.ok, true);
  assert.equal(r.json.photos, 1);
  assert.equal(r.json.counts.parties, 3);

  const live = JSON.parse(new TextDecoder().decode(await t.store.get("live/manifest.json")));
  assert.deepEqual(Object.keys(live), ["id"]);
  assert.equal(live.id, r.json.id);
  for (const tab of Object.keys(TABS)) assert.ok(await t.store.get(`releases/${live.id}/${tab}.csv`), tab);

  const [name] = t.store.photos.keys();
  assert.match(name, /^[0-9a-f]{20}\.jpg$/);
  const photo = Buffer.from(t.store.photos.get(name).bytes);
  assert.equal(photo.indexOf("Exif"), -1, "EXIF/GPS removed");
  assert.equal(t.store.photos.get(name).type, "image/jpeg");
  const members = new TextDecoder().decode(await t.store.get(`releases/${live.id}/members.csv`));
  assert.ok(members.includes(name), "rows point at the hashed file name");
  assert.ok(!members.includes("p1-01.jpg"));
});

test("reads: exact origin, security headers, caching, HEAD, both path forms", async () => {
  const t = setup();
  const { json: { id } } = await t.publish(payload());

  const m = await t.get("/live/manifest.json");
  assert.equal(m.status, 200);
  assert.deepEqual(await m.json(), { id });
  assert.equal(m.headers.get("cache-control"), "no-store");
  assert.equal(m.headers.get("access-control-allow-origin"), SITE);
  assert.equal(m.headers.get("vary"), "Origin");
  assert.equal(m.headers.get("access-control-allow-credentials"), null);

  const c = await t.get(`/releases/${id}/parties.csv`);
  assert.equal(c.status, 200);
  assert.match(c.headers.get("content-type"), /^text\/csv/);
  assert.equal(c.headers.get("cache-control"), "public, max-age=31536000, immutable");
  assert.equal(c.headers.get("x-content-type-options"), "nosniff");
  assert.match(c.headers.get("content-security-policy"), /sandbox/);
  assert.match(await c.text(), /^party_id,/);

  const h = await t.get(`/releases/${id}/parties.csv`, { origin: SITE }, "HEAD");
  assert.equal(h.status, 200);
  assert.equal(await h.text(), "");

  // Supabase may pass the path with or without /functions/v1
  const short = await t.handle(new Request(`https://made-up-ref.supabase.co/data/live/manifest.json`, { headers: { origin: SITE } }));
  assert.equal(short.status, 200);
});

test("reads: everyone but our site gets 403, never a wildcard", async () => {
  const t = setup();
  await t.publish(payload());
  for (const origin of [undefined, "https://evil.example", "null", "https://so.example.test.evil.example", "http://so.example.test",
    "https://so.example.test:8443", "https://so.example.test/", "HTTPS://SO.EXAMPLE.TEST"]) {
    const res = await t.get("/live/manifest.json", origin === undefined ? {} : { origin });
    assert.equal(res.status, 403, String(origin));
    assert.equal(res.headers.get("access-control-allow-origin"), null);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff", "headers on errors too");
  }
});

test("reads: preflight only for GET/HEAD without extra headers; other methods 405", async () => {
  const t = setup();
  const pre = (h) => t.get("/live/manifest.json", { origin: SITE, ...h }, "OPTIONS");
  const ok = await pre({ "access-control-request-method": "GET" });
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get("access-control-allow-methods"), "GET, HEAD");
  assert.equal((await pre({ "access-control-request-method": "POST" })).status, 403);
  assert.equal((await pre({ "access-control-request-method": "GET", "access-control-request-headers": "authorization" })).status, 403);
  assert.equal((await t.get("/live/manifest.json", { origin: SITE }, "DELETE")).status, 405);
});

test("only the exact shapes exist: queries, other paths, photos, other functions → 404", async () => {
  const t = setup();
  const { json: { id } } = await t.publish(payload());
  for (const p of ["/live/manifest.json?x=1", `/releases/${id}/parties.csv?v=2`, `/releases/${id}/secrets.csv`, `/releases/${id}/../${id}/x.csv`,
    `/releases/${id}/manifest.json`, "/releases/", "/photos/0123456789abcdef0123.jpg", "/_seen/x", "/.env", "/", "/api/health"]) {
    assert.equal((await t.get(p)).status, 404, p);
  }
  const other = await t.handle(new Request("https://made-up-ref.supabase.co/functions/v1/other/live/manifest.json", { headers: { origin: SITE } }));
  assert.equal(other.status, 404);
});

test("publish refuses browsers, wrong type, bad or old signatures, replays", async () => {
  const t = setup();
  const p = payload();
  assert.equal((await t.publish(p, { headers: { origin: SITE } })).status, 403);
  assert.equal((await t.publish(p, { headers: { "sec-fetch-site": "cross-site" } })).status, 403);
  assert.equal((await t.publish(p, { headers: { "content-type": "text/plain" } })).status, 415);
  assert.equal((await t.publish(p, { secret: "x".repeat(40) })).status, 401);
  assert.equal((await t.publish(p, { ts: Math.floor(t.now() / 1000) - 400 })).status, 401);
  assert.equal((await t.get("/live/manifest.json")).status, 503, "nothing went live");

  const body = JSON.stringify(p);
  assert.equal((await t.publish(null, { body })).status, 200);
  assert.equal((await t.publish(null, { body })).status, 409, "same signed request twice");
});

test("publish: 10 bad signatures from one address → 429 for it, others still fine", async () => {
  const t = setup();
  const h = { "cf-connecting-ip": "203.0.113.9" };
  for (let i = 0; i < 10; i++) assert.equal((await t.publish({}, { secret: "y".repeat(40), headers: h })).status, 401);
  assert.equal((await t.publish(payload(), { headers: h })).status, 429);
  assert.equal((await t.publish(payload(), { headers: { "cf-connecting-ip": "203.0.113.10" } })).status, 200);
  t.tick(11 * 60_000);
  assert.equal((await t.publish(payload(), { headers: h })).status, 200, "window over");
});

test("publish: bad data → 422 with the problems, the site keeps the old data", async () => {
  const t = setup();
  const first = await t.publish(payload());
  t.tick(1000);
  const bad = await t.publish(payload((p) => { p.tabs.settings = p.tabs.settings.map((r) => r[0] === "schema_version" ? ["schema_version", "9", r[2]] : r); return p; }));
  assert.equal(bad.status, 422);
  assert.ok(bad.json.problems.some((x) => /schema_version/.test(x)));
  t.tick(1000);
  const noPhoto = await t.publish(payload((p) => { p.photos = {}; return p; }));
  assert.equal(noPhoto.status, 422);
  assert.ok(noPhoto.json.problems.some((x) => /p1-01\.jpg/.test(x)));
  t.tick(1000);
  const notJson = await t.publish(null, { body: "{oops" });
  assert.equal(notJson.status, 400);
  const live = JSON.parse(new TextDecoder().decode(await t.store.get("live/manifest.json")));
  assert.equal(live.id, first.json.id);
});

test("publish: a body over 20 MB is refused before anything else", async () => {
  const t = setup();
  const big = "x".repeat(20 * 1024 * 1024 + 1);
  assert.equal((await t.publish(null, { body: big })).status, 413);
});

test("cleanup keeps the newest 20 releases and forgets signatures after an hour", async () => {
  const t = setup();
  for (let i = 0; i < 22; i++) { assert.equal((await t.publish(payload())).status, 200); t.tick(2000); }
  const ids = (await t.store.list("releases")).map((e) => e.name);
  assert.equal(ids.length, 20);
  const live = JSON.parse(new TextDecoder().decode(await t.store.get("live/manifest.json")));
  assert.ok(ids.includes(live.id));
  assert.ok((await t.store.list("_seen")).length >= 20);
  t.tick(2 * 60 * 60_000);
  assert.equal((await t.publish(payload())).status, 200);
  assert.equal((await t.store.list("_seen")).length, 1, "only the newest signature is still remembered");
  assert.equal(t.store.photos.size, 1, "same photo every time → stored once");
});

test("setup mistakes fail loudly", () => {
  const store = memoryStore(Date.now);
  assert.throws(() => createEdgeHandler({ secret: "short", allowedOrigin: SITE, store }), /PUBLISH_SECRET/);
  assert.throws(() => createEdgeHandler({ secret: SECRET, allowedOrigin: `${SITE}/`, store }), /ALLOWED_ORIGIN/);
  assert.throws(() => createEdgeHandler({ secret: SECRET, allowedOrigin: SITE }), /store/);
  assert.throws(() => supabaseStore({ url: "", key: "k" }), /SUPABASE_URL/);
  assert.throws(() => supabaseStore({ url: "https://x.supabase.co", key: "" }), /key/);
});

test("Storage REST calls: paths, auth headers, not-found, paging, batches", async () => {
  const calls = [];
  const reply = [];
  const fetchImpl = async (url, init) => { calls.push({ url, ...init }); return reply.shift() ?? new Response("{}"); };
  const jwt = "aaa.bbb.ccc";
  const s = supabaseStore({ url: "https://ref.supabase.co/", key: jwt, fetchImpl });

  reply.push(new Response("hello"));
  assert.equal(new TextDecoder().decode(await s.get("live/manifest.json")), "hello");
  assert.equal(calls[0].url, "https://ref.supabase.co/storage/v1/object/data/live/manifest.json");
  assert.equal(calls[0].method, "GET");
  assert.equal(calls[0].headers.apikey, jwt);
  assert.equal(calls[0].headers.authorization, `Bearer ${jwt}`);

  reply.push(new Response("{}", { status: 404 }), new Response('{"statusCode":"404","error":"not_found"}', { status: 400 }));
  assert.equal(await s.get("nope"), null);
  assert.equal(await s.get("nope"), null);
  reply.push(new Response("denied", { status: 403 }));
  await assert.rejects(s.get("x"), /HTTP 403/);

  calls.length = 0;
  await s.put("releases/20260101T000000-abc123/parties.csv", new Uint8Array([1]), "text/csv; charset=utf-8");
  assert.equal(calls[0].url, "https://ref.supabase.co/storage/v1/object/data/releases/20260101T000000-abc123/parties.csv");
  assert.equal(calls[0].method, "POST");
  assert.equal(calls[0].headers["x-upsert"], "true");
  await s.putPhoto("0123456789abcdef0123.jpg", new Uint8Array([1]), "image/jpeg");
  assert.equal(calls[1].url, "https://ref.supabase.co/storage/v1/object/photos/0123456789abcdef0123.jpg");
  assert.equal(calls[1].headers["cache-control"], "public, max-age=31536000, immutable");
  assert.equal(calls[1].headers["content-type"], "image/jpeg");

  calls.length = 0;
  reply.push(Response.json(Array.from({ length: 1000 }, (_, i) => ({ name: `p${i}.jpg`, id: String(i) }))),
    Response.json([{ name: "folder", id: null }, { name: "last.jpg", id: "x" }]));
  const photos = await s.listPhotos();
  assert.equal(photos.length, 1001, "two pages, folders skipped");
  assert.equal(calls[0].url, "https://ref.supabase.co/storage/v1/object/list/photos");
  assert.deepEqual(JSON.parse(calls[1].body), { prefix: "", limit: 1000, offset: 1000, sortBy: { column: "name", order: "asc" } });

  calls.length = 0;
  await s.remove(Array.from({ length: 501 }, (_, i) => `k${i}`));
  assert.equal(calls.length, 2, "deletes in batches of 500");
  assert.equal(calls[0].method, "DELETE");
  assert.equal(calls[0].url, "https://ref.supabase.co/storage/v1/object/data");

  // new-style secret keys are not JWTs: apikey header only
  calls.length = 0;
  const s2 = supabaseStore({ url: "https://ref.supabase.co", key: "sb_secret_madeup", fetchImpl });
  await s2.get("x");
  assert.equal(calls[0].headers.apikey, "sb_secret_madeup");
  assert.equal(calls[0].headers.authorization, undefined);
});
