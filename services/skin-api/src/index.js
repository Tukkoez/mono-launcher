/**
 * Mono skin API — a tiny CustomSkinAPI-compatible server for Cloudflare Workers.
 *
 * Routes (a path prefix is allowed, e.g. /mono):
 *   PUT    /api/skins/:name/skin.png
 *   PUT    /api/skins/:name/cape.png
 *   GET    /api/skins/:name/skin.png
 *   GET    /api/skins/:name/cape.png
 *   DELETE /api/skins/:name/skin.png
 *   DELETE /api/skins/:name/cape.png
 *   GET    /:name.json            CustomSkinAPI manifest used by CustomSkinLoader
 *   GET    /                      health text
 *
 * Writes require `x-mono-key` when the MONO_KEY secret is set. Reads are public.
 * Textures are stored in the SKINS KV namespace.
 */

const MAX_BYTES = 8 * 1024 * 1024;
const NAME_RE = /^[A-Za-z0-9_]{1,16}$/;
const FILES = new Set(["skin.png", "cape.png"]);

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

function cors(env) {
  return {
    "access-control-allow-origin": env.ALLOWED_ORIGIN || "*",
    "access-control-allow-methods": "GET, PUT, DELETE, OPTIONS",
    "access-control-allow-headers": "content-type, x-mono-key",
    "access-control-max-age": "86400",
  };
}

function json(body, status, env) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...cors(env) },
  });
}

function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i += 1) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

function authorized(request, env) {
  if (!env.MONO_KEY) return true; // open server; set MONO_KEY before sharing the URL
  return timingSafeEqual(request.headers.get("x-mono-key") || "", env.MONO_KEY);
}

/** Returns { width, height } for a PNG, or null when the bytes are not a PNG. */
function pngSize(bytes) {
  if (bytes.byteLength < 24) return null;
  const view = new DataView(bytes);
  for (let i = 0; i < PNG_SIGNATURE.length; i += 1) {
    if (view.getUint8(i) !== PNG_SIGNATURE[i]) return null;
  }
  // IHDR must be the first chunk.
  if (view.getUint32(8) !== 13) return null;
  if (view.getUint32(12) !== 0x49484452) return null; // "IHDR"
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  if (!width || !height) return null;
  return { width, height };
}

function validTexture(bytes) {
  const size = pngSize(bytes);
  if (!size) return "That file is not a valid PNG.";
  const { width, height } = size;
  if (width < 32 || height < 32 || width > 4096 || height > 4096) {
    return "Textures must be between 32 and 4096 pixels.";
  }
  if (width !== height && width !== height * 2) {
    return "Textures must be square or 2:1 (64×64, 64×32, 128×128…).";
  }
  return null;
}

function route(pathname) {
  const apiAt = pathname.indexOf("/api/skins/");
  if (apiAt !== -1) {
    const rest = pathname.slice(apiAt + "/api/skins/".length).split("/").filter(Boolean);
    if (rest.length !== 2) return { kind: "invalid" };
    return {
      kind: "texture",
      prefix: pathname.slice(0, apiAt).replace(/\/$/, ""),
      name: decodeURIComponent(rest[0]),
      file: decodeURIComponent(rest[1]),
    };
  }
  if (pathname.endsWith(".json")) {
    const segment = pathname.split("/").pop();
    const name = decodeURIComponent(segment.slice(0, -".json".length));
    return {
      kind: "manifest",
      prefix: pathname.slice(0, -segment.length).replace(/\/$/, ""),
      name,
    };
  }
  return { kind: "health" };
}

async function putTexture(request, env, name, file) {
  if (!authorized(request, env)) return json({ error: "Invalid upload key." }, 401, env);
  if (!NAME_RE.test(name)) return json({ error: "Player names are 1-16 letters, digits or underscores." }, 400, env);
  if (!FILES.has(file)) return json({ error: "Unknown texture file." }, 404, env);

  const type = request.headers.get("content-type") || "";
  if (!type.toLowerCase().startsWith("image/png")) {
    return json({ error: "Send the texture as image/png." }, 415, env);
  }
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > MAX_BYTES) return json({ error: "Textures are limited to 8 MB." }, 413, env);

  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > MAX_BYTES) return json({ error: "Textures are limited to 8 MB." }, 413, env);
  const problem = validTexture(bytes);
  if (problem) return json({ error: problem }, 400, env);

  await env.SKINS.put(`${name}/${file}`, bytes, {
    metadata: { updated: new Date().toISOString() },
  });
  return json({ ok: true, name, file, bytes: bytes.byteLength }, 200, env);
}

async function getTexture(env, name, file) {
  const bytes = await env.SKINS.get(`${name}/${file}`, "arrayBuffer");
  if (!bytes) return new Response("Not found", { status: 404, headers: cors(env) });
  return new Response(bytes, {
    headers: {
      "content-type": "image/png",
      "cache-control": "public, max-age=300",
      ...cors(env),
    },
  });
}

async function deleteTexture(request, env, name, file) {
  if (!authorized(request, env)) return json({ error: "Invalid upload key." }, 401, env);
  if (!NAME_RE.test(name) || !FILES.has(file)) return json({ error: "Not found." }, 404, env);
  await env.SKINS.delete(`${name}/${file}`);
  return json({ ok: true }, 200, env);
}

async function manifest(env, origin, prefix, name) {
  if (!NAME_RE.test(name)) return json({ error: "Unknown player." }, 404, env);
  const [skin, cape] = await Promise.all([
    env.SKINS.get(`${name}/skin.png`),
    env.SKINS.get(`${name}/cape.png`),
  ]);
  if (!skin && !cape) return json({ error: "This player has not shared a skin." }, 404, env);

  const base = `${origin}${prefix}/api/skins/${name}`;
  const body = { username: name, skins: {}, capes: {} };
  if (skin) body.skins.default = `${base}/skin.png`;
  if (cape) body.capes.cape = `${base}/cape.png`;

  return new Response(JSON.stringify(body), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=60",
      ...cors(env),
    },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors(env) });
    }

    const match = route(url.pathname);

    if (match.kind === "health") {
      return new Response(
        "Mono skin API is running.\n\n" +
          "GET /<player>.json returns a CustomSkinAPI manifest.\n" +
          "PUT /api/skins/<player>/skin.png with x-mono-key to publish.\n",
        { headers: { "content-type": "text/plain; charset=utf-8", ...cors(env) } },
      );
    }

    if (match.kind === "invalid") return json({ error: "Not found." }, 404, env);

    if (match.kind === "manifest") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return json({ error: "Method not allowed." }, 405, env);
      }
      return manifest(env, url.origin, match.prefix, match.name);
    }

    if (!NAME_RE.test(match.name) || !FILES.has(match.file)) {
      return json({ error: "Not found." }, 404, env);
    }

    switch (request.method) {
      case "GET":
      case "HEAD":
        return getTexture(env, match.name, match.file);
      case "PUT":
        return putTexture(request, env, match.name, match.file);
      case "DELETE":
        return deleteTexture(request, env, match.name, match.file);
      default:
        return json({ error: "Method not allowed." }, 405, env);
    }
  },
};
