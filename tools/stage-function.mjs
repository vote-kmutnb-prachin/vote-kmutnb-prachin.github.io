// Copy the data function's modules into supabase/functions/data/, keeping their repo layout,
// so `supabase functions deploy data` bundles exactly the code the tests ran. Run by
// .github/workflows/functions.yml just before deploying; the copies are git-ignored.
//
// Starts from the modules index.ts imports and follows every relative import, so a new
// helper module can't be forgotten. Only .mjs/.js files inside server/ and assets/js/ qualify.
import fs from "node:fs";
import path from "node:path";

const FN = "supabase/functions/data";
const ENTRY = ["server/edge.mjs", "server/supabase-store.mjs"];
const ALLOWED = /^(server\/[\w-]+\.mjs|assets\/js\/[\w-]+\.js)$/;

const seen = new Set();
const queue = [...ENTRY];
while (queue.length) {
  const rel = queue.shift();
  if (seen.has(rel)) continue;
  if (!ALLOWED.test(rel)) throw new Error(`refusing to ship ${rel} (outside server/ and assets/js/)`);
  seen.add(rel);
  const src = fs.readFileSync(rel, "utf8");
  for (const [, spec] of src.matchAll(/\bfrom\s+["'](\.{1,2}\/[^"']+)["']/g)) {
    queue.push(path.posix.normalize(path.posix.join(path.posix.dirname(rel), spec)));
  }
}

for (const dir of ["server", "assets"]) fs.rmSync(path.join(FN, dir), { recursive: true, force: true });
for (const rel of seen) {
  fs.mkdirSync(path.join(FN, path.dirname(rel)), { recursive: true });
  fs.copyFileSync(rel, path.join(FN, rel));
}
console.log(`staged into ${FN}: ${[...seen].sort().join(", ")}`);
