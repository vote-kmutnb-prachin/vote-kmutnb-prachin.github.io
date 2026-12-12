// Local static server that resolves URLs the way GitHub Pages does:
//   /            → index.html
//   /party?id=1  → party.html   (clean URLs — the site links without ".html")
//   /party.html  → party.html   (old links keep working)
//   anything else that isn't a file → 404
// Dev only, bound to 127.0.0.1.  Usage: node tools/dev-server.mjs [folder] [port]
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";

const root = path.resolve(process.argv[2] || ".");
const port = Number(process.argv[3] || 5190);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".csv": "text/csv; charset=utf-8", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp",
  ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ico": "image/x-icon" };

async function file(p) {
  try { return (await fs.stat(p)).isFile() ? p : null; } catch { return null; }
}

http.createServer(async (req, res) => {
  let rel;
  try { rel = decodeURIComponent(new URL(req.url, "http://x").pathname); } catch { res.writeHead(400).end(); return; }
  const target = path.resolve(root, "." + rel);
  if (target !== root && !target.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
  const hit = rel.endsWith("/") ? await file(path.join(target, "index.html")) : (await file(target)) || (await file(target + ".html"));
  if (!hit) { res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("404"); return; }
  res.writeHead(200, { "content-type": TYPES[path.extname(hit)] || "application/octet-stream", "cache-control": "no-store" });
  res.end(await fs.readFile(hit));
}).listen(port, "127.0.0.1", () => console.log(`dev: http://localhost:${port}/  (${root})`));
