// Supabase Edge Function "data" — the election data server. All the logic is in server/edge.mjs
// (tested in tests/edge.test.mjs); tools/stage-function.mjs copies it next to this file before
// each deploy, keeping the repo layout, so these imports resolve.
//
// Secrets (Supabase → Edge Functions → Secrets): PUBLISH_SECRET, ALLOWED_ORIGIN.
// SUPABASE_URL and the service-role key are provided by Supabase itself.
import { createEdgeHandler } from "./server/edge.mjs";
import { supabaseStore } from "./server/supabase-store.mjs";

const env = (k: string) => (Deno.env.get(k) ?? "").trim();

const handler = createEdgeHandler({
  secret: env("PUBLISH_SECRET"),
  allowedOrigin: env("ALLOWED_ORIGIN"),
  store: supabaseStore({
    url: env("SUPABASE_URL"),
    key: env("SUPABASE_SERVICE_ROLE_KEY") || env("SUPABASE_SECRET_KEY"),
  }),
});

Deno.serve(handler);
