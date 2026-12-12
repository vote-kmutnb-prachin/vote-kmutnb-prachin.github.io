// Build the folder that GitHub Pages serves (_site/). Run by .github/workflows/pages.yml.
//
//   DATA_BASE=https://<ref>.supabase.co/functions/v1/data node tools/build-site.mjs   → live: Supabase
//   DATA_BASE=https://data.example.com node tools/build-site.mjs                      → live: our own machine
//   DATA_BASE=sample node tools/build-site.mjs                                        → "not announced" page
//   PHOTO_BASE (optional) overrides where photos load from. Default: Supabase → its public "photos"
//   bucket; anything else → <DATA_BASE>/photos.
//
// Only an allowlist of files is copied (templates, tools, tests, demo data and sources never go
// online). config.js gets the two addresses, and each page's Content-Security-Policy is widened by
// exactly those origins — the data one for fetch(), the photo one for <img> — nothing else.
import fs from "node:fs";
import path from "node:path";

const OUT = "_site";
const raw = (process.env.DATA_BASE || "").trim();
if (!raw) fail("DATA_BASE is not set. GitHub → Settings → Secrets and variables → Actions → Variables → DATA_BASE (https://<ref>.supabase.co/functions/v1/data or sample).");

let dataBase = "", photoBase = "";
if (raw !== "sample") {
  dataBase = address(raw, "DATA_BASE");
  const sb = /^https:\/\/([a-z0-9]+)\.supabase\.co\/functions\/v1\/[\w-]+$/.exec(dataBase);
  const photoRaw = (process.env.PHOTO_BASE || "").trim();
  photoBase = photoRaw ? address(photoRaw, "PHOTO_BASE") : sb ? `https://${sb[1]}.supabase.co/storage/v1/object/public/photos` : "";
}
const origin = dataBase && new URL(dataBase).origin;
const photoOrigin = dataBase && new URL(photoBase || dataBase).origin;

// https (http only for a server on this machine), no login / query / #, no trailing slash
function address(value, name) {
  let u;
  try { u = new URL(value); } catch { fail(`${name} is not a URL: ${value}`); }
  const local = ["localhost", "127.0.0.1"].includes(u.hostname);
  if (u.protocol !== "https:" && !(local && u.protocol === "http:")) fail(`${name} must start with https://`);
  if (u.username || u.password || u.search || u.hash) fail(`${name} must be a plain address (no login, ? or #): ${value}`);
  return (u.origin + u.pathname).replace(/\/+$/, "");
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT);
const pages = fs.readdirSync(".").filter((f) => f.endsWith(".html"));
for (const f of [...pages, ".nojekyll"]) fs.copyFileSync(f, path.join(OUT, f));
fs.cpSync("assets", path.join(OUT, "assets"), { recursive: true });
if (!dataBase) fs.cpSync("data/sample", path.join(OUT, "data/sample"), { recursive: true });

// config.js: the two addresses (sample mode keeps the repo's empty values)
const cfgFile = path.join(OUT, "assets/js/config.js");
const cfg = fs.readFileSync(cfgFile, "utf8");
const cfgOut = cfg.replace(/dataBase: "[^"]*"/, `dataBase: ${JSON.stringify(dataBase)}`).replace(/photoBase: "[^"]*"/, `photoBase: ${JSON.stringify(photoBase)}`);
if (dataBase && !(cfgOut.includes(`dataBase: ${JSON.stringify(dataBase)}`) && cfgOut.includes(`photoBase: ${JSON.stringify(photoBase)}`))) fail("could not set the addresses in config.js");
fs.writeFileSync(cfgFile, cfgOut);

// CSP: the data origin for fetch() (connect-src), the photo origin for <img> (img-src)
if (dataBase) {
  for (const f of pages) {
    const file = path.join(OUT, f);
    const html = fs.readFileSync(file, "utf8");
    if (!html.includes("connect-src 'self';") || !html.includes("img-src 'self' data:;")) fail(`${f}: CSP not in the expected form`);
    fs.writeFileSync(file, html.replace("connect-src 'self';", `connect-src 'self' ${origin};`).replace("img-src 'self' data:;", `img-src 'self' data: ${photoOrigin};`));
  }
}

// nothing that shouldn't be public
const banned = /(^|\/)(\.env.*|.*\.xlsx|.*\.map|.*\.mjs)$/;
const files = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (banned.test(p.replaceAll("\\", "/"))) fail(`refusing to publish ${p}`);
    else files.push(p);
  }
})(OUT);
console.log(`site → ${OUT}/ (${files.length} files), data: ${dataBase || "sample (not announced yet)"}${dataBase ? `, photos: ${photoBase || `${dataBase}/photos`}` : ""}`);

function fail(msg) { console.error(`build-site: ${msg}`); process.exit(1); }
