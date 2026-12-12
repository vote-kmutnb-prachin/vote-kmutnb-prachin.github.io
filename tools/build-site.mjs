// Build the folder that GitHub Pages serves (_site/). Run by .github/workflows/pages.yml.
//
//   DATA_BASE=https://data.example.com node tools/build-site.mjs   → live: data from our data server
//   DATA_BASE=sample node tools/build-site.mjs                     → no server yet: "not announced" page
//
// Only an allowlist of files is copied (templates, tools, tests, demo data and sources never go
// online). config.js gets the data server address, and each page's Content-Security-Policy is
// widened by exactly that one origin for fetch() and <img> — nothing else.
import fs from "node:fs";
import path from "node:path";

const OUT = "_site";
const raw = (process.env.DATA_BASE || "").trim();
if (!raw) fail("DATA_BASE is not set. GitHub → Settings → Secrets and variables → Actions → Variables → DATA_BASE (https://data.<your domain> or sample).");

let origin = "";
if (raw !== "sample") {
  let u;
  try { u = new URL(raw); } catch { fail(`DATA_BASE is not a URL: ${raw}`); }
  const local = ["localhost", "127.0.0.1"].includes(u.hostname);
  if (u.protocol !== "https:" && !(local && u.protocol === "http:")) fail("DATA_BASE must start with https://");
  if (u.origin !== raw.replace(/\/+$/, "")) fail(`DATA_BASE must be only the address, without a path — e.g. ${u.origin}`);
  origin = u.origin;
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT);
const pages = fs.readdirSync(".").filter((f) => f.endsWith(".html"));
for (const f of [...pages, ".nojekyll"]) fs.copyFileSync(f, path.join(OUT, f));
fs.cpSync("assets", path.join(OUT, "assets"), { recursive: true });
if (!origin) fs.cpSync("data/sample", path.join(OUT, "data/sample"), { recursive: true });

// config.js: the data server address (sample mode keeps the repo's empty value)
const cfgFile = path.join(OUT, "assets/js/config.js");
const cfg = fs.readFileSync(cfgFile, "utf8");
const cfgOut = cfg.replace(/dataBase: "[^"]*"/, `dataBase: ${JSON.stringify(origin)}`);
if (cfgOut === cfg && origin) fail("could not set dataBase in config.js");
fs.writeFileSync(cfgFile, cfgOut);

// CSP: allow that one origin for data (connect-src) and photos (img-src)
if (origin) {
  for (const f of pages) {
    const file = path.join(OUT, f);
    const html = fs.readFileSync(file, "utf8");
    const out = html.replace("connect-src 'self';", `connect-src 'self' ${origin};`).replace("img-src 'self' data:;", `img-src 'self' data: ${origin};`);
    if ((out.match(new RegExp(origin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")) || []).length !== 2) fail(`${f}: CSP not in the expected form`);
    fs.writeFileSync(file, out);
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
console.log(`site → ${OUT}/ (${files.length} files), data: ${origin || "sample (not announced yet)"}`);

function fail(msg) { console.error(`build-site: ${msg}`); process.exit(1); }
