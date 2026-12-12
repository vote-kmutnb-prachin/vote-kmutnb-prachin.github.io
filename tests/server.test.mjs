// Read side + access rules of the data server (OWASP: CORS, headers, methods, paths, limits).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { createServer, ensureInitial, sign, config } from "../server/receiver.mjs";
import { parseOrigin } from "../server/read.mjs";

const SITE = "https://so.example.test";
const SECRET = "test-secret-0123456789-abcdefghijklmnop";
const root = new URL("..", import.meta.url);
let dir, server, port, id;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "so-read-"));
  await ensureInitial(dir, new URL("data/sample", root).pathname.replace(/^\/(\w:)/, "$1"));
  id = "00000000T000000-initial";
  fs.mkdirSync(path.join(dir, "photos"));
  fs.writeFileSync(path.join(dir, "photos", "0123456789abcdef0123.jpg"), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  fs.writeFileSync(path.join(dir, "secret.txt"), "do not serve");
  server = createServer({ secret: SECRET, dataDir: dir, allowedOrigin: SITE });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  port = server.address().port;
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

// raw http so we control every header (and the path is sent exactly as written)
function req(method, p, headers = {}, body) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: "127.0.0.1", port, method, path: p, headers }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString("utf8") }));
    });
    r.on("error", reject);
    r.end(body);
  });
}
const site = { origin: SITE };

test("our website reads the manifest, a tab and a photo", async () => {
  const m = await req("GET", "/live/manifest.json", site);
  assert.equal(m.status, 200);
  assert.deepEqual(JSON.parse(m.body), { id });
  assert.equal(m.headers["cache-control"], "no-store");
  assert.equal(m.headers["access-control-allow-origin"], SITE);
  assert.equal(m.headers.vary, "Origin");

  const t = await req("GET", `/releases/${id}/settings.csv`, site);
  assert.equal(t.status, 200);
  assert.match(t.headers["content-type"], /^text\/csv; charset=utf-8/);
  assert.match(t.headers["cache-control"], /immutable/);
  assert.match(t.body, /^key,value/);

  const p = await req("GET", "/photos/0123456789abcdef0123.jpg", site);
  assert.equal(p.status, 200);
  assert.equal(p.headers["content-type"], "image/jpeg");
  const head = await req("HEAD", `/releases/${id}/parties.csv`, site);
  assert.equal(head.status, 200);
  assert.equal(head.body, "");
});

test("anyone else is refused: no Origin, other site, null, look-alike", async () => {
  for (const origin of [undefined, "https://evil.example", "null", "https://so.example.test.evil.example", "http://so.example.test",
    "https://so.example.test:8443", "https://SO.example.test/"]) {
    const r = await req("GET", "/live/manifest.json", origin ? { origin } : {});
    assert.equal(r.status, 403, `origin ${origin}`);
    assert.equal(r.headers["access-control-allow-origin"], undefined);
  }
  const photo = await req("GET", "/photos/0123456789abcdef0123.jpg", { referer: `${SITE}/` }); // hotlink / address bar
  assert.equal(photo.status, 403);
});

test("never allows credentials or a wildcard", async () => {
  for (const p of ["/live/manifest.json", `/releases/${id}/settings.csv`, "/nope"]) {
    const r = await req("GET", p, site);
    assert.equal(r.headers["access-control-allow-credentials"], undefined);
    assert.notEqual(r.headers["access-control-allow-origin"], "*");
  }
});

test("security headers on every response, errors included", async () => {
  for (const [m, p, h] of [["GET", "/live/manifest.json", site], ["GET", "/nope", {}], ["GET", "/live/manifest.json", {}], ["PUT", "/api/publish", {}]]) {
    const r = await req(m, p, h);
    assert.equal(r.headers["x-content-type-options"], "nosniff", p);
    assert.equal(r.headers["content-security-policy"], "default-src 'none'; frame-ancestors 'none'; sandbox", p);
    assert.equal(r.headers["cross-origin-resource-policy"], "same-origin", p);
    assert.equal(r.headers["referrer-policy"], "no-referrer", p);
    assert.equal(r.headers["x-frame-options"], "DENY", p);
    assert.equal(r.headers["x-powered-by"], undefined, p);
    assert.equal(r.headers.server, undefined, p);
  }
});

test("only the three file shapes exist — traversal, encoding, queries and listings are 404", async () => {
  for (const p of [
    "/secret.txt", "/live/settings.csv", "/live/", "/releases/", `/releases/${id}/`, `/releases/${id}/manifest.json`,
    `/releases/${id}/secret.csv`, `/releases/../secret.txt`, `/releases/${id}/..%2f..%2fsecret.txt`, "/photos/../secret.txt",
    "/photos/%2e%2e/secret.txt", "/photos/0123456789ABCDEF0123.jpg", "/photos/0123456789abcdef0123.svg", "/photos/0123456789abcdef0123.jpg/",
    "/live/manifest.json?x=1", `/releases/${id}/settings.csv?v=2`, "//live/manifest.json", "/LIVE/manifest.json",
    `/releases/20991231T000000-abc123/settings.csv`, "/.env", "/server/receiver.mjs",
  ]) {
    const r = await req("GET", p, site);
    assert.equal(r.status, 404, p);
    assert.doesNotMatch(r.body, /do not serve|key,value/, p);
  }
});

test("read routes only read; preflight only for GET/HEAD without extra headers", async () => {
  for (const m of ["POST", "PUT", "DELETE", "PATCH"]) {
    const r = await req(m, "/live/manifest.json", site);
    assert.equal(r.status, 405, m);
    assert.equal(r.headers.allow, "GET, HEAD, OPTIONS");
  }
  const ok = await req("OPTIONS", "/live/manifest.json", { ...site, "access-control-request-method": "GET" });
  assert.equal(ok.status, 204);
  assert.equal(ok.headers["access-control-allow-methods"], "GET, HEAD");
  assert.equal((await req("OPTIONS", "/live/manifest.json", { ...site, "access-control-request-method": "DELETE" })).status, 403);
  assert.equal((await req("OPTIONS", "/live/manifest.json", { ...site, "access-control-request-method": "GET", "access-control-request-headers": "authorization" })).status, 403);
  assert.equal((await req("OPTIONS", "/live/manifest.json", { origin: "https://evil.example", "access-control-request-method": "GET" })).status, 403);
});

test("publish refuses browsers, never sends CORS headers, and slows down guessing", async () => {
  const fromBrowser = await req("POST", "/api/publish", { ...site, "content-type": "application/json" }, "{}");
  assert.equal(fromBrowser.status, 403);
  assert.equal(fromBrowser.headers["access-control-allow-origin"], undefined);
  assert.equal((await req("POST", "/api/publish", { "sec-fetch-site": "cross-site", "content-type": "application/json" }, "{}")).status, 403);
  assert.equal((await req("GET", "/api/publish", site)).status, 405);

  const guess = { "content-type": "application/json", "cf-connecting-ip": "203.0.113.9", "x-so-timestamp": String(Math.floor(Date.now() / 1000)), "x-so-signature": "0".repeat(64) };
  for (let i = 0; i < 10; i++) assert.equal((await req("POST", "/api/publish", guess, "{}")).status, 401);
  const after = await req("POST", "/api/publish", guess, "{}");
  assert.equal(after.status, 429);
  assert.equal(after.headers["retry-after"], "600");
  // another address is not affected, and a correctly signed request from it still gets through
  const ts = String(Math.floor(Date.now() / 1000));
  const body = JSON.stringify({ tabs: {} });
  const other = await req("POST", "/api/publish", { "content-type": "application/json", "cf-connecting-ip": "198.51.100.7", "x-so-timestamp": ts, "x-so-signature": sign(SECRET, ts, body) }, body);
  assert.equal(other.status, 422); // signature accepted; the empty payload is then rejected as invalid data
});

test("health answers only inside the container, never through the tunnel", async () => {
  assert.equal((await req("GET", "/api/health")).status, 200);
  assert.equal((await req("GET", "/api/health", { "cf-connecting-ip": "203.0.113.9" })).status, 404);
});

test("ALLOWED_ORIGIN must be an exact https origin", () => {
  assert.equal(parseOrigin("https://so.example.test"), "https://so.example.test");
  assert.equal(parseOrigin("http://localhost:5191"), "http://localhost:5191");
  for (const bad of [undefined, "", "*", "so.example.test", "https://so.example.test/", "https://so.example.test/path", "http://so.example.test", "null"]) {
    assert.throws(() => parseOrigin(bad), undefined, String(bad));
  }
  assert.throws(() => config({ PUBLISH_SECRET: SECRET }), /ALLOWED_ORIGIN/);
  assert.throws(() => config({ ALLOWED_ORIGIN: SITE, PUBLISH_SECRET: "short" }), /PUBLISH_SECRET/);
});
