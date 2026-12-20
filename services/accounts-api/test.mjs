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

assert.equal(hex(md5Bytes("")), "d41d8cd98f00b204e9800998ecf8427e");
assert.equal(hex(md5Bytes("abc")), "900150983cd24fb0d6963f7d28e17f72");
assert.equal(hex(md5Bytes("OfflinePlayer:Notch")), "b50ad385829da141a2167e7d7539ba7f");
assert.equal(offlineUuid("Notch"), "b50ad385-829d-3141-a216-7e7d7539ba7f");

assert.equal(normalizeUsername(" Tuk4Tuk "), "Tuk4Tuk");
assert.equal(normalizeUsername("ab"), null);
assert.equal(normalizeUsername("bad name"), null);
assert.equal(normalizeUsername("a_very_long_username"), null);

// Default usernames come from Google email local parts, sanitized to 3-16 chars.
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

// Password routes are retired; old clients get an explicit 410.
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

// Google routes report the missing configuration clearly instead of crashing.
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

// Minimal in-memory D1 double for exercising the Google exchange SQL path.
function makeDb() {
  const accounts = new Map();
  const bySub = new Map();
  const byName = new Map();
  const sessions = new Map();
  const prepare = (sql) => {
    const q = sql.replace(/\s+/g, " ").trim();
    let args = [];
    const statement = {
      bind(...values) {
        args = values;
        return statement;
      },
      async first() {
        if (q.startsWith("SELECT id, username, username_lower, minecraft_name, created_at, auth_provider FROM accounts WHERE google_sub = ?")) {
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
            minecraft_name: acc.minecraft_name,
          };
        }
        if (q.startsWith("SELECT username, minecraft_name, auth_provider, last_seen, world FROM accounts WHERE id = ?")) {
          const acc = accounts.get(args[0]);
          return acc
            ? {
                username: acc.username,
                minecraft_name: acc.minecraft_name,
                auth_provider: acc.auth_provider,
                last_seen: acc.last_seen,
                world: acc.world,
              }
            : null;
        }
        throw new Error(`Unhandled first() SQL: ${q}`);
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
  return { prepare, accounts, byName, sessions };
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
assert.equal(me.provider, "google");
assert.equal(me.online, true);
assert.equal(me.hosting, false);

// Existing Google account matches by sub; a mismatched requested username is rejected.
r = await exchange({ code: "alice" });
assert.equal(r.status, 200);
assert.equal(r.data.username, "alice");
r = await exchange({ code: "alice", username: "someone" });
assert.equal(r.status, 409);
assert.equal(r.data.code, "google_account_exists");

// Optional username creates that exact username once.
r = await exchange({ code: "bob", username: "custom_bob" });
assert.equal(r.status, 200);
assert.equal(r.data.username, "custom_bob");
assert.equal(r.data.minecraftName, "custom_bob");
const bobToken = r.data.token;
r = await exchange({ code: "bob" });
assert.equal(r.status, 200);
assert.equal(r.data.username, "custom_bob");
assert.equal(r.data.minecraftName, "custom_bob");

// A different Google account cannot claim an existing username.
r = await exchange({ code: "carol", username: "custom_bob" });
assert.equal(r.status, 409);
assert.equal(r.data.code, "username_taken");

// Same email local part for a new Google account gets a numeric suffix.
r = await exchange({ code: "carol" });
assert.equal(r.status, 200);
assert.equal(r.data.username, "carol");
assert.equal(r.data.minecraftName, "carol");
const carolToken = r.data.token;
r = await exchange({ code: "carol2" });
assert.equal(r.status, 200);
assert.match(r.data.username, /^carol\d{4}$/);

// Minecraft player name is separate from the immutable Mono username and must
// not collide with another Mono user's username or Minecraft name.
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

// A user may keep their own Mono username as their Minecraft name.
mc = await updateMc(aliceToken, "Alice");
assert.equal(mc.status, 200);
assert.equal(mc.data.minecraftName, "Alice");
assert.equal(mc.data.username, "alice");
mc = await updateMc(carolToken, "CarolMC");
assert.equal(mc.status, 200);
assert.deepEqual(mc.data, { ok: true, username: "carol", minecraftName: "CarolMC" });

// Signing in again restores the Mono username and its edited Minecraft name.
r = await exchange({ code: "carol" });
assert.equal(r.status, 200);
assert.equal(r.data.username, "carol");
assert.equal(r.data.minecraftName, "CarolMC");

// A new Mono username cannot take another user's Minecraft name either.
r = await exchange({ code: "dave", username: "SkyMiner" });
assert.equal(r.status, 409);
assert.equal(r.data.code, "username_taken");

// Ensure our fake D1 really stored the shared session hash and account rows.
const tokenHash = createHash("sha256").update(aliceToken).digest("hex");
assert.ok(db.sessions.has(tokenHash));
assert.equal(db.byName.get("alice").google_sub, "sub-alice");
assert.equal(db.byName.get("alice").email, "alice@example.com");
assert.equal(db.byName.get("alice").minecraft_name, "Alice");
assert.equal(db.byName.get("custom_bob").minecraft_name, "SkyMiner");
assert.equal(db.byName.get("carol").minecraft_name, "CarolMC");

globalThis.fetch = realFetch;
console.log("FriendsMod Worker unit tests passed");
