// Supabase Storage over its REST API, for edge.mjs. Plain fetch, no supabase-js: one less
// dependency to trust and pin. The key is the project's service-role / secret key, which the
// Edge Function gets from Supabase itself — it never leaves the function.
//
//   data bucket   private: only the function reads and writes it
//   photos bucket public:  browsers load photos from <url>/storage/v1/object/public/photos/<file>
export function supabaseStore({ url, key, dataBucket = "data", photoBucket = "photos", fetchImpl = (...a) => fetch(...a) }) {
  if (!/^https?:\/\/[^/]+$/.test((url || "").replace(/\/+$/, ""))) throw new Error("SUPABASE_URL is missing");
  if (!key) throw new Error("the Supabase service-role / secret key is missing");
  const base = `${url.replace(/\/+$/, "")}/storage/v1`;
  // legacy service_role keys are JWTs (send as Bearer too); new sb_secret_… keys go in apikey only
  const auth = key.split(".").length === 3 ? { apikey: key, authorization: `Bearer ${key}` } : { apikey: key };
  const path = (k) => k.split("/").map(encodeURIComponent).join("/");

  async function call(method, p, { body, headers = {} } = {}) {
    return fetchImpl(`${base}${p}`, { method, body, headers: { ...auth, ...headers } });
  }
  async function fail(what, res) {
    throw new Error(`storage ${what}: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
  }
  async function put(bucket, k, bytes, type, cache) {
    const res = await call("POST", `/object/${bucket}/${path(k)}`, { body: bytes,
      headers: { "content-type": type, "cache-control": cache, "x-upsert": "true" } });
    if (!res.ok) await fail(`put ${bucket}/${k}`, res);
    await res.body?.cancel();
  }
  async function list(bucket, prefix) {
    const all = [];
    for (let offset = 0; ; offset += 1000) {
      const res = await call("POST", `/object/list/${bucket}`, { headers: { "content-type": "application/json" },
        body: JSON.stringify({ prefix, limit: 1000, offset, sortBy: { column: "name", order: "asc" } }) });
      if (!res.ok) await fail(`list ${bucket}/${prefix}`, res);
      const page = await res.json();
      all.push(...page);
      if (page.length < 1000) return all;
    }
  }

  return {
    /** file bytes, or null when there is no such file */
    async get(k) {
      const res = await call("GET", `/object/${dataBucket}/${path(k)}`);
      if (res.ok) return new Uint8Array(await res.arrayBuffer());
      const text = await res.text();
      if (res.status === 404 || (res.status === 400 && /not[_ ]?found/i.test(text))) return null; // older Storage answers 400 + "not_found"
      throw new Error(`storage get ${k}: HTTP ${res.status} ${text.slice(0, 200)}`);
    },
    put: (k, bytes, type) => put(dataBucket, k, bytes, type, "no-store"),
    /** entries directly inside a folder: [{ name, created }] (sub-folders too, with created = "") */
    async list(folder) {
      return (await list(dataBucket, folder)).map((e) => ({ name: e.name, created: e.created_at || "" }));
    },
    async remove(keys) {
      for (let i = 0; i < keys.length; i += 500) {
        const res = await call("DELETE", `/object/${dataBucket}`, { headers: { "content-type": "application/json" },
          body: JSON.stringify({ prefixes: keys.slice(i, i + 500) }) });
        if (!res.ok) await fail("remove", res);
        await res.body?.cancel();
      }
    },
    async listPhotos() {
      return (await list(photoBucket, "")).filter((e) => e.id).map((e) => e.name);
    },
    putPhoto: (name, bytes, type) => put(photoBucket, name, bytes, type, "public, max-age=31536000, immutable"),
  };
}
