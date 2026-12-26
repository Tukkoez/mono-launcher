import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import worker, {
  deriveUsername,
  md5Bytes,
  normalizeUsername,
  offlineUuid,
  validHostAddress,
} from "./src/index.js";

function hex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function skinPng(width = 64, height = 64) {
  const bytes = new Uint8Array(33);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  bytes.set([73, 72, 68, 82], 12);
  view.setUint32(16, width);
  view.setUint32(20, height);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

assert.equal(hex(md5Bytes("")), "d41d8cd98f00b204e9800998ecf8427e");
assert.equal(hex(md5Bytes("abc")), "900150983cd24fb0d6963f7d28e17f72");
assert.equal(hex(md5Bytes("OfflinePlayer:Notch")), "b50ad385829da141a2167e7d7539ba7f");
assert.equal(offlineUuid("Notch"), "b50ad385-829d-3141-a216-7e7d7539ba7f");

assert.equal(normalizeUsername(" Tuk4Tuk "), "Tuk4Tuk");
assert.equal(normalizeUsername("ab"), null);
assert.equal(normalizeUsername("bad name"), null);
assert.equal(normalizeUsername("a_very_long_username"), null);

                                                                                 
assert.equal(deriveUsername("alice@example.com"), "alice");
assert.equal(deriveUsername("a@example.com"), "player_a");
assert.equal(deriveUsername("some.name+tag@example.com"), "somenametag");
assert.equal(deriveUsername("a.very.long.local.part@example.com"), "averylonglocalpa");
assert.equal(deriveUsername("nobody@example.com"), "nobody");
assert.equal(deriveUsername(""), "player");

assert.equal(validHostAddress("play.example.com:25565"), true);
assert.equal(validHostAddress("192.168.1.20"), true);
assert.equal(validHostAddress("not a host"), false);
assert.equal(validHostAddress("https://example.com"), false);

                                                                
for (const path of ["/register", "/login", "/password"]) {
  const response = await worker.fetch(
    new Request(`https://backend.test${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "alice", password: "secret1" }),
    }),
    {},
  );
  assert.equal(response.status, 410);
  const data = await response.json();
  assert.equal(data.code, "password_disabled");
}

                                                                              
const configResponse = await worker.fetch(new Request("https://backend.test/config"), {});
assert.equal(configResponse.status, 200);
assert.deepEqual(await configResponse.json(), { googleClientId: "", googleEnabled: false });

const exchangeResponse = await worker.fetch(
  new Request("https://backend.test/auth/google/exchange", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code: "x", redirectUri: "http://127.0.0.1:1234/callback" }),
  }),
  {},
);
assert.equal(exchangeResponse.status, 503);
assert.equal((await exchangeResponse.json()).code, "google_not_configured");

                                                                           
function makeDb() {
  const accounts = new Map();
  const bySub = new Map();
  const byName = new Map();
  const sessions = new Map();
  const friendships = new Map();
  const prepare = (sql) => {
    const q = sql.replace(/\s+/g, " ").trim();
    let args = [];
    const statement = {
      bind(...values) {
        args = values;
        return statement;
      },
      async first() {
        if (q.startsWith("SELECT id, username, username_lower, minecraft_name, created_at, auth_provider") && q.includes("FROM accounts WHERE google_sub = ?")) {
          return bySub.get(args[0]) || null;
        }
        if (q.startsWith("SELECT id FROM accounts WHERE username_lower = ?1 OR minecraft_name_lower = ?1 LIMIT 1")) {
          const acc = [...accounts.values()].find(
            (a) => a.username_lower === args[0] || a.minecraft_name_lower === args[0],
          );
          return acc ? { id: acc.id } : null;
        }
        if (q.startsWith("SELECT id FROM accounts WHERE id <> ?1 AND (username_lower = ?2 OR minecraft_name_lower = ?2) LIMIT 1")) {
          const acc = [...accounts.values()].find(
            (a) =>
              a.id !== args[0] &&
              (a.username_lower === args[1] || a.minecraft_name_lower === args[1]),
          );
          return acc ? { id: acc.id } : null;
        }
        if (q.startsWith("SELECT s.token_hash, s.expires_at, a.id")) {
          const session = sessions.get(args[0]);
          const acc = session && accounts.get(session.account_id);
          if (!acc) return null;
          return {
            token_hash: session.token_hash,
            expires_at: session.expires_at,
            id: acc.id,
            username: acc.username,
            username_lower: acc.username_lower,
            created_at: acc.created_at,
            updated_at: acc.updated_at,
            last_seen: acc.last_seen,
            world: acc.world,
            auth_provider: acc.auth_provider,
            email: acc.email,
            minecraft_name: acc.minecraft_name,
            skin_model: acc.skin_model,
            skin_updated_at: acc.skin_updated_at,
            cape_updated_at: acc.cape_updated_at,
          };
        }
        if (q.startsWith("SELECT username, minecraft_name, email, auth_provider, last_seen, world")) {
          const acc = accounts.get(args[0]);
          return acc
            ? {
                username: acc.username,
                minecraft_name: acc.minecraft_name,
                email: acc.email,
                auth_provider: acc.auth_provider,
                last_seen: acc.last_seen,
                world: acc.world,
                skin_model: acc.skin_model,
                skin_updated_at: acc.skin_updated_at,
                has_skin: acc.skin_png !== null,
                cape_updated_at: acc.cape_updated_at,
                has_cape: acc.cape_png !== null,
              }
            : null;
        }
        if (q.startsWith("SELECT id, username, username_lower, last_seen, world FROM accounts WHERE username_lower = ?")) {
          const acc = [...accounts.values()].find((a) => a.username_lower === args[0]);
          return acc ? { id: acc.id, username: acc.username, username_lower: acc.username_lower, last_seen: acc.last_seen, world: acc.world } : null;
        }
        if (q.startsWith("SELECT a, b, status, requested_by FROM friends WHERE a = ? AND b = ?")) {
          const rel = friendships.get(`${args[0]}:${args[1]}`);
          return rel ? { a: rel.a, b: rel.b, status: rel.status, requested_by: rel.requested_by } : null;
        }
        if (q.startsWith("SELECT status FROM friends WHERE a = ? AND b = ? AND status = 'accepted'")) {
          const rel = friendships.get(`${args[0]}:${args[1]}`);
          return rel && rel.status === "accepted" ? { status: rel.status } : null;
        }
        if (q.startsWith("SELECT username, minecraft_name, skin_png, skin_model, skin_updated_at FROM accounts")) {
          const acc = [...accounts.values()].find(
            (a) => a.username_lower === args[0] || a.minecraft_name_lower === args[0],
          );
          return acc
            ? {
                username: acc.username,
                minecraft_name: acc.minecraft_name,
                skin_png: acc.skin_png,
                skin_model: acc.skin_model,
                skin_updated_at: acc.skin_updated_at,
              }
            : null;
        }
        if (q.startsWith("SELECT username, minecraft_name, cape_png, cape_updated_at FROM accounts")) {
          const acc = [...accounts.values()].find(
            (a) => a.username_lower === args[0] || a.minecraft_name_lower === args[0],
          );
          return acc
            ? {
                username: acc.username,
                minecraft_name: acc.minecraft_name,
                cape_png: acc.cape_png,
                cape_updated_at: acc.cape_updated_at,
              }
            : null;
        }
        throw new Error(`Unhandled first() SQL: ${q}`);
      },
      async all() {
        if (q.startsWith("SELECT f.status, f.requested_by, o.id, o.username, o.minecraft_name")) {
          const meId = args[0];
          const results = [];
          for (const [key, rel] of friendships.entries()) {
            if (rel.a !== meId && rel.b !== meId) continue;
            const otherId = rel.a === meId ? rel.b : rel.a;
            const other = accounts.get(otherId);
            if (!other) continue;
            results.push({
              status: rel.status,
              requested_by: rel.requested_by,
              id: other.id,
              username: other.username,
              minecraft_name: other.minecraft_name,
              last_seen: other.last_seen,
              world: other.world,
              skin_model: other.skin_model,
              skin_updated_at: other.skin_updated_at,
              cape_updated_at: other.cape_updated_at,
            });
          }
          return { results };
        }
        throw new Error(`Unhandled all() SQL: ${q}`);
      },
      async run() {
        if (q.startsWith("INSERT INTO accounts")) {
          const [id, username, username_lower, created_at, updated_at, last_seen, google_sub, email, minecraft_name, minecraft_name_lower] = args;
          if (byName.has(username_lower)) throw new Error("UNIQUE constraint failed: accounts.username_lower");
          if ([...accounts.values()].some((a) => a.minecraft_name_lower === minecraft_name_lower)) {
            throw new Error("UNIQUE constraint failed: accounts.minecraft_name_lower");
          }
          if (bySub.has(google_sub)) throw new Error("UNIQUE constraint failed: accounts.google_sub");
          const acc = {
            id,
            username,
            username_lower,
            minecraft_name,
            minecraft_name_lower,
            created_at,
            updated_at,
            last_seen,
            google_sub,
            email,
            world: null,
            auth_provider: "google",
            skin_png: null,
            skin_model: "classic",
            skin_updated_at: 0,
            cape_png: null,
            cape_updated_at: 0,
          };
          accounts.set(id, acc);
          byName.set(username_lower, acc);
          bySub.set(google_sub, acc);
          return { success: true, meta: { changes: 1 } };
        }
        if (q.startsWith("UPDATE accounts SET minecraft_name = ?, minecraft_name_lower = ?, updated_at = ? WHERE id = ?")) {
          const [name, lower, updated_at, id] = args;
          if ([...accounts.values()].some((a) => a.id !== id && a.minecraft_name_lower === lower)) {
            throw new Error("UNIQUE constraint failed: accounts.minecraft_name_lower");
          }
          const acc = accounts.get(id);
          if (acc) {
            acc.minecraft_name = name;
            acc.minecraft_name_lower = lower;
            acc.updated_at = updated_at;
          }
          return { success: true, meta: { changes: acc ? 1 : 0 } };
        }
        if (q.startsWith("UPDATE accounts SET skin_png = ?, skin_model = ?, skin_updated_at = ?, updated_at = ? WHERE id = ?")) {
          const [skin_png, skin_model, skin_updated_at, updated_at, id] = args;
          const acc = accounts.get(id);
          if (acc) {
            acc.skin_png = skin_png;
            acc.skin_model = skin_model;
            acc.skin_updated_at = skin_updated_at;
            acc.updated_at = updated_at;
          }
          return { success: true, meta: { changes: acc ? 1 : 0 } };
        }
        if (q.startsWith("UPDATE accounts SET skin_png = NULL, skin_model = 'classic', skin_updated_at = 0, updated_at = ? WHERE id = ?")) {
          const [updated_at, id] = args;
          const acc = accounts.get(id);
          if (acc) {
            acc.skin_png = null;
            acc.skin_model = "classic";
            acc.skin_updated_at = 0;
            acc.updated_at = updated_at;
          }
          return { success: true, meta: { changes: acc ? 1 : 0 } };
        }
        if (q.startsWith("UPDATE accounts SET cape_png = ?, cape_updated_at = ?, updated_at = ? WHERE id = ?")) {
          const [cape_png, cape_updated_at, updated_at, id] = args;
          const acc = accounts.get(id);
          if (acc) {
            acc.cape_png = cape_png;
            acc.cape_updated_at = cape_updated_at;
            acc.updated_at = updated_at;
          }
          return { success: true, meta: { changes: acc ? 1 : 0 } };
        }
        if (q.startsWith("UPDATE accounts SET cape_png = NULL, cape_updated_at = 0, updated_at = ? WHERE id = ?")) {
          const [updated_at, id] = args;
          const acc = accounts.get(id);
          if (acc) {
            acc.cape_png = null;
            acc.cape_updated_at = 0;
            acc.updated_at = updated_at;
          }
          return { success: true, meta: { changes: acc ? 1 : 0 } };
        }
        if (q.startsWith("UPDATE accounts SET world = ?, last_seen = ? WHERE id = ?")) {
          const [world, last_seen, id] = args;
          const acc = accounts.get(id);
          if (acc) {
            acc.world = world;
            acc.last_seen = last_seen;
          }
          return { success: true };
        }
        if (q.startsWith("INSERT INTO friends (a, b, status, requested_by, created_at) VALUES (?, ?, 'pending', ?, ?)")) {
          const [a, b, requested_by, created_at] = args;
          friendships.set(`${a}:${b}`, { a, b, status: "pending", requested_by, created_at });
          return { success: true };
        }
        if (q.startsWith("UPDATE friends SET status = 'accepted', accepted_at = ? WHERE a = ? AND b = ?")) {
          const rel = friendships.get(`${args[1]}:${args[2]}`);
          if (rel) rel.status = "accepted";
          return { success: true };
        }
        if (q.startsWith("DELETE FROM friends WHERE a = ? AND b = ?")) {
          friendships.delete(`${args[0]}:${args[1]}`);
          return { success: true };
        }
        if (q.startsWith("UPDATE accounts SET last_seen = ? WHERE id = ?")) {
          const acc = accounts.get(args[1]);
          if (acc) acc.last_seen = args[0];
          return { success: true };
        }
        if (q.startsWith("INSERT INTO sessions")) {
          const [token_hash, account_id, created_at, expires_at] = args;
          sessions.set(token_hash, { token_hash, account_id, created_at, expires_at });
          return { success: true };
        }
        if (q.startsWith("DELETE FROM sessions WHERE token_hash = ?")) {
          sessions.delete(args[0]);
          return { success: true };
        }
        throw new Error(`Unhandled run() SQL: ${q}`);
      },
    };
    return statement;
  };
  return { prepare, accounts, byName, sessions, friendships };
}

const CLIENT_ID = "test-client-id.apps.googleusercontent.com";
const PROFILES = {
  "tok-alice": { sub: "sub-alice", email: "alice@example.com", email_verified: "true" },
  "tok-bob": { sub: "sub-bob", email: "bob@example.com", email_verified: true },
  "tok-carol": { sub: "sub-carol", email: "carol@example.com", email_verified: "true" },
  "tok-carol2": { sub: "sub-carol2", email: "carol@other.example", email_verified: "true" },
  "tok-dave": { sub: "sub-dave", email: "dave@example.com", email_verified: "true" },
  "tok-unverified": { sub: "sub-unverified", email: "unverified@example.com", email_verified: false },
  "tok-noemail": { sub: "sub-noemail", email_verified: "true" },
};
const CODES = {
  alice: "tok-alice",
  bob: "tok-bob",
  carol: "tok-carol",
  carol2: "tok-carol2",
  dave: "tok-dave",
  unverified: "tok-unverified",
  noemail: "tok-noemail",
};

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const url = String(input);
  if (url === "https://oauth2.googleapis.com/token") {
    const form = new URLSearchParams(init.body);
    assert.equal(form.get("client_id"), CLIENT_ID);
    assert.equal(form.get("client_secret"), "test-secret");
    const idToken = CODES[form.get("code")];
    if (!idToken) {
      return new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 });
    }
    return new Response(JSON.stringify({ id_token: idToken }), { status: 200 });
  }
  if (url.startsWith("https://oauth2.googleapis.com/tokeninfo?id_token=")) {
    const token = decodeURIComponent(url.split("id_token=")[1]);
    const profile = PROFILES[token];
    if (!profile) return new Response(JSON.stringify({ error: "invalid_token" }), { status: 400 });
    return new Response(
      JSON.stringify({ iss: "https://accounts.google.com", aud: CLIENT_ID, ...profile }),
      { status: 200 },
    );
  }
  throw new Error(`Unexpected fetch: ${url}`);
};

const db = makeDb();
const env = { DB: db, GOOGLE_CLIENT_ID: CLIENT_ID, GOOGLE_CLIENT_SECRET: "test-secret" };
const redirectUri = "http://127.0.0.1:41234/callback";
const exchange = async (body, targetEnv = env) => {
  const response = await worker.fetch(
    new Request("https://backend.test/auth/google/exchange", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ redirectUri, ...body }),
    }),
    targetEnv,
  );
  return { status: response.status, data: await response.json() };
};

const configuredConfig = await worker.fetch(new Request("https://backend.test/config"), env);
assert.deepEqual(await configuredConfig.json(), { googleClientId: CLIENT_ID, googleEnabled: true });

let r = await exchange({ code: "unknown" });
assert.equal(r.status, 401);
for (const code of ["unverified", "noemail"]) {
  r = await exchange({ code });
  assert.equal(r.status, 401, `expected 401 for ${code}`);
}

r = await exchange({ code: "alice" });
assert.equal(r.status, 200);
assert.equal(r.data.username, "alice");
assert.equal(r.data.minecraftName, "alice");
assert.equal(r.data.email, "alice@example.com");
assert.equal(r.data.skinModel, "classic");
assert.equal(r.data.skinUpdatedAt, 0);
assert.ok(r.data.token);
const aliceToken = r.data.token;

r = await worker.fetch(
  new Request("https://backend.test/me", { headers: { authorization: `Bearer ${aliceToken}` } }),
  env,
);
assert.equal(r.status, 200);
const me = await r.json();
assert.equal(me.username, "alice");
assert.equal(me.minecraftName, "alice");
assert.equal(me.email, "alice@example.com");
assert.equal(me.provider, "google");
assert.equal(me.online, true);
assert.equal(me.hosting, false);
assert.equal(me.skinModel, "classic");
assert.equal(me.skinUpdatedAt, 0);
assert.equal(me.hasSkin, false);
assert.equal(me.capeUpdatedAt, 0);
assert.equal(me.hasCape, false);

                                                                                       
r = await exchange({ code: "alice" });
assert.equal(r.status, 200);
assert.equal(r.data.username, "alice");
r = await exchange({ code: "alice", username: "someone" });
assert.equal(r.status, 409);
assert.equal(r.data.code, "google_account_exists");

                                                      
r = await exchange({ code: "bob", username: "custom_bob" });
assert.equal(r.status, 200);
assert.equal(r.data.username, "custom_bob");
assert.equal(r.data.minecraftName, "custom_bob");
assert.equal(r.data.email, "bob@example.com");
const bobToken = r.data.token;
r = await exchange({ code: "bob" });
assert.equal(r.status, 200);
assert.equal(r.data.username, "custom_bob");
assert.equal(r.data.minecraftName, "custom_bob");

                                                                
r = await exchange({ code: "carol", username: "custom_bob" });
assert.equal(r.status, 409);
assert.equal(r.data.code, "username_taken");

                                                                        
r = await exchange({ code: "carol" });
assert.equal(r.status, 200);
assert.equal(r.data.username, "carol");
assert.equal(r.data.minecraftName, "carol");
const carolToken = r.data.token;
r = await exchange({ code: "carol2" });
assert.equal(r.status, 200);
assert.match(r.data.username, /^carol\d{4}$/);

                                                                              
                                                                   
const updateMc = async (token, name) => {
  const response = await worker.fetch(
    new Request("https://backend.test/me/minecraft", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ name }),
    }),
    env,
  );
  return { status: response.status, data: await response.json() };
};
r = await worker.fetch(
  new Request("https://backend.test/me/minecraft", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "NoAuth" }),
  }),
  env,
);
assert.equal(r.status, 401);

let mc = await updateMc(bobToken, "SkyMiner");
assert.equal(mc.status, 200);
assert.deepEqual(mc.data, { ok: true, username: "custom_bob", minecraftName: "SkyMiner" });
r = await worker.fetch(
  new Request("https://backend.test/me", { headers: { authorization: `Bearer ${bobToken}` } }),
  env,
);
let bobMe = await r.json();
assert.equal(bobMe.username, "custom_bob");
assert.equal(bobMe.minecraftName, "SkyMiner");

mc = await updateMc(aliceToken, "skyminer");
assert.equal(mc.status, 409);
assert.equal(mc.data.code, "name_taken");
mc = await updateMc(carolToken, "alice");
assert.equal(mc.status, 409);
assert.equal(mc.data.code, "name_taken");
mc = await updateMc(carolToken, "custom_bob");
assert.equal(mc.status, 409);
assert.equal(mc.data.code, "name_taken");
mc = await updateMc(carolToken, "bad name");
assert.equal(mc.status, 400);
assert.equal(mc.data.code, "invalid_username");

                                                                   
mc = await updateMc(aliceToken, "Alice");
assert.equal(mc.status, 200);
assert.equal(mc.data.minecraftName, "Alice");
assert.equal(mc.data.username, "alice");
mc = await updateMc(carolToken, "CarolMC");
assert.equal(mc.status, 200);
assert.deepEqual(mc.data, { ok: true, username: "carol", minecraftName: "CarolMC" });

                                                                             
r = await exchange({ code: "carol" });
assert.equal(r.status, 200);
assert.equal(r.data.username, "carol");
assert.equal(r.data.minecraftName, "CarolMC");

                                                                        
r = await exchange({ code: "dave", username: "SkyMiner" });
assert.equal(r.status, 409);
assert.equal(r.data.code, "username_taken");

                                                                                 
const jsonRequest = async (path, token, method = "POST", body) => {
  const response = await worker.fetch(
    new Request(`https://backend.test${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    env,
  );
  return { status: response.status, data: await response.json() };
};
r = await jsonRequest("/me/skin", null, "POST", { data: skinPng() });
assert.equal(r.status, 401);
for (const bad of [
  {},
  { data: "not base64 at all!" },
  { data: "AAAA" },
  { data: skinPng(32, 64), model: "classic" },
  { data: skinPng(64, 64), model: "cape" },
  { data: "A".repeat(180_000), model: "classic" },
]) {
  r = await jsonRequest("/me/skin", bobToken, "POST", bad);
  assert.equal(r.status, 400, `expected 400 for ${JSON.stringify(bad).slice(0, 48)}`);
}

const bobSkin = skinPng();
r = await jsonRequest("/me/skin", bobToken, "POST", { data: bobSkin, model: "slim" });
assert.equal(r.status, 200);
assert.equal(r.data.ok, true);
assert.equal(r.data.username, "custom_bob");
assert.equal(r.data.minecraftName, "SkyMiner");
assert.equal(r.data.skinModel, "slim");
assert.ok(Number.isInteger(r.data.skinUpdatedAt) && r.data.skinUpdatedAt > 0);
const bobSkinAt = r.data.skinUpdatedAt;

r = await worker.fetch(
  new Request("https://backend.test/me", { headers: { authorization: `Bearer ${bobToken}` } }),
  env,
);
bobMe = await r.json();
assert.equal(bobMe.skinModel, "slim");
assert.equal(bobMe.skinUpdatedAt, bobSkinAt);
assert.equal(bobMe.hasSkin, true);

for (const who of ["custom_bob", "SkyMiner", "skyminer.png"]) {
  r = await worker.fetch(new Request(`https://backend.test/skins/${encodeURIComponent(who)}`), env);
  assert.equal(r.status, 200, `public skin lookup failed for ${who}`);
  assert.deepEqual(await r.json(), {
    ok: true,
    username: "custom_bob",
    minecraftName: "SkyMiner",
    model: "slim",
    updatedAt: bobSkinAt,
    data: bobSkin,
  });
}
r = await worker.fetch(new Request("https://backend.test/skins/alice"), env);
assert.equal(r.status, 404);
assert.equal((await r.json()).code, "skin_not_found");
r = await worker.fetch(new Request("https://backend.test/skins/not%2Fvalid"), env);
assert.equal(r.status, 404);

r = await jsonRequest("/me/skin", aliceToken, "POST", { data: skinPng(), model: "wide" });
assert.equal(r.status, 200);
assert.equal(r.data.skinModel, "classic");
assert.equal(r.data.username, "alice");
assert.equal(r.data.minecraftName, "Alice");

                                                             
r = await jsonRequest("/friends/add", aliceToken, "POST", { name: "custom_bob" });
assert.equal(r.status, 200);
assert.equal(r.data.status, "requested");
r = await jsonRequest("/friends/accept", bobToken, "POST", { name: "alice" });
assert.equal(r.status, 200);
assert.equal(r.data.status, "friends");
r = await worker.fetch(
  new Request("https://backend.test/friends", { headers: { authorization: `Bearer ${aliceToken}` } }),
  env,
);
assert.equal(r.status, 200);
const aliceFriends = await r.json();
assert.equal(aliceFriends.friends.length, 1);
assert.equal(aliceFriends.friends[0].name, "custom_bob");
assert.equal(aliceFriends.friends[0].minecraftName, "SkyMiner");
assert.equal(aliceFriends.friends[0].skinModel, "slim");
assert.equal(aliceFriends.friends[0].skinUpdatedAt, bobSkinAt);
assert.equal(aliceFriends.friends[0].online, true);
assert.equal(aliceFriends.friends[0].host, null);

                                                      
r = await exchange({ code: "bob" });
assert.equal(r.status, 200);
assert.equal(r.data.skinModel, "slim");
assert.equal(r.data.skinUpdatedAt, bobSkinAt);

                                        
r = await jsonRequest("/me/skin", bobToken, "DELETE");
assert.equal(r.status, 200);
assert.equal(r.data.ok, true);
assert.equal(r.data.username, "custom_bob");
assert.equal(r.data.minecraftName, "SkyMiner");
assert.equal(r.data.skinModel, "classic");
assert.equal(r.data.skinUpdatedAt, 0);
r = await worker.fetch(new Request("https://backend.test/skins/SkyMiner"), env);
assert.equal(r.status, 404);
r = await worker.fetch(
  new Request("https://backend.test/me", { headers: { authorization: `Bearer ${bobToken}` } }),
  env,
);
bobMe = await r.json();
assert.equal(bobMe.hasSkin, false);
assert.equal(bobMe.skinModel, "classic");
assert.equal(bobMe.skinUpdatedAt, 0);
r = await worker.fetch(
  new Request("https://backend.test/friends", { headers: { authorization: `Bearer ${aliceToken}` } }),
  env,
);
const afterRemove = await r.json();
assert.equal(afterRemove.friends[0].skinModel, "classic");
assert.equal(afterRemove.friends[0].skinUpdatedAt, 0);

                                                                                 
r = await jsonRequest("/me/cape", null, "POST", { data: skinPng(64, 32) });
assert.equal(r.status, 401);
for (const bad of [
  {},
  { data: "not base64 at all!" },
  { data: "AAAA" },
  { data: skinPng(64, 64) },
  { data: skinPng(22, 17) },
  { data: "A".repeat(180_000) },
]) {
  r = await jsonRequest("/me/cape", bobToken, "POST", bad);
  assert.equal(r.status, 400, `expected 400 for cape ${JSON.stringify(bad).slice(0, 48)}`);
}
const bobCape = skinPng(64, 32);
r = await jsonRequest("/me/cape", bobToken, "POST", { data: bobCape });
assert.equal(r.status, 200);
assert.equal(r.data.ok, true);
assert.equal(r.data.username, "custom_bob");
assert.equal(r.data.minecraftName, "SkyMiner");
assert.ok(Number.isInteger(r.data.capeUpdatedAt) && r.data.capeUpdatedAt > 0);
const bobCapeAt = r.data.capeUpdatedAt;
r = await worker.fetch(
  new Request("https://backend.test/me", { headers: { authorization: `Bearer ${bobToken}` } }),
  env,
);
bobMe = await r.json();
assert.equal(bobMe.hasCape, true);
assert.equal(bobMe.capeUpdatedAt, bobCapeAt);
for (const who of ["custom_bob", "SkyMiner", "skyminer.png"]) {
  r = await worker.fetch(new Request(`https://backend.test/capes/${encodeURIComponent(who)}`), env);
  assert.equal(r.status, 200, `public cape lookup failed for ${who}`);
  assert.deepEqual(await r.json(), {
    ok: true,
    username: "custom_bob",
    minecraftName: "SkyMiner",
    updatedAt: bobCapeAt,
    data: bobCape,
  });
}
r = await worker.fetch(new Request("https://backend.test/capes/alice"), env);
assert.equal(r.status, 404);
assert.equal((await r.json()).code, "cape_not_found");
r = await worker.fetch(new Request("https://backend.test/capes/not%2Fvalid"), env);
assert.equal(r.status, 404);
r = await worker.fetch(
  new Request("https://backend.test/friends", { headers: { authorization: `Bearer ${aliceToken}` } }),
  env,
);
assert.equal((await r.json()).friends[0].capeUpdatedAt, bobCapeAt);
r = await exchange({ code: "bob" });
assert.equal(r.data.capeUpdatedAt, bobCapeAt);
r = await jsonRequest("/me/cape", bobToken, "DELETE");
assert.equal(r.status, 200);
assert.equal(r.data.ok, true);
assert.equal(r.data.capeUpdatedAt, 0);
r = await worker.fetch(new Request("https://backend.test/capes/SkyMiner"), env);
assert.equal(r.status, 404);
r = await worker.fetch(
  new Request("https://backend.test/me", { headers: { authorization: `Bearer ${bobToken}` } }),
  env,
);
bobMe = await r.json();
assert.equal(bobMe.hasCape, false);
assert.equal(bobMe.capeUpdatedAt, 0);

                                                                             
const tokenHash = createHash("sha256").update(aliceToken).digest("hex");
assert.ok(db.sessions.has(tokenHash));
assert.equal(db.byName.get("alice").google_sub, "sub-alice");
assert.equal(db.byName.get("alice").email, "alice@example.com");
assert.equal(db.byName.get("alice").minecraft_name, "Alice");
assert.equal(db.byName.get("custom_bob").minecraft_name, "SkyMiner");
assert.equal(db.byName.get("carol").minecraft_name, "CarolMC");

globalThis.fetch = realFetch;
console.log("FriendsMod Worker unit tests passed");
