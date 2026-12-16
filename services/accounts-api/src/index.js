/**
 * Mono Accounts API — hosted accounts, sessions and friends for Mono Launcher.
 *
 * Routes (JSON in, JSON out):
 *   GET  /                         health text
 *   POST /api/register             { username, password } -> { token, account }
 *   POST /api/login                { username, password } -> { token, account }
 *   GET  /api/me                   Bearer -> { account }
 *   POST /api/logout               Bearer -> { ok }
 *   POST /api/password             Bearer + { currentPassword, newPassword } -> { token, account }
 *   GET  /api/friends              Bearer -> { friends, incoming, outgoing }
 *   POST /api/friends/request      Bearer + { username } -> friend list
 *   POST /api/friends/accept       Bearer + { id } -> friend list
 *   POST /api/friends/decline      Bearer + { id } -> friend list
 *   POST /api/friends/remove       Bearer + { id } -> friend list
 *   POST /api/presence             Bearer + { world: string | null } -> { ok, world }
 *   GET  /api/presence             Bearer -> { world } (the caller's shared world)
 *   GET  /api/messages?with=&after= Bearer -> { messages }
 *   POST /api/messages             Bearer + { to, kind, body, durationMs } -> { message }
 *   GET  /api/messages/unread      Bearer -> { counts: { accountId: n }, total }
 *   POST /api/messages/read        Bearer + { with } -> { ok }
 *   POST /api/world/host           Bearer -> { code, ws, expiresAt }
 *   POST /api/world/join           Bearer + { code } -> { code, host, ws }
 *   POST /api/world/stop           Bearer -> { ok }
 *   GET  /api/world                Bearer -> { code, expiresAt }
 *   POST /api/mod/token            Bearer + { hwid } -> signed short-lived mod token
 *   GET  /api/mod/verify           Mod bearer -> { valid, account, features }
 *   GET  /api/config               -> { googleClientId, googleEnabled }
 *   POST /api/auth/google/exchange { code, redirectUri } -> sign-in response
 *   GET  /relay/host|join?...      WebSocket tunnel into Durable Object RelayRoom
 *
 * Passwords are hashed with PBKDF2-HMAC-SHA256 and a random 16-byte salt.
 * Session tokens are 256-bit random values; only their SHA-256 hash is stored.
 * Player UUIDs use Java's offline UUID algorithm so Mono profiles keep the same
 * UUID (and therefore worlds/skins) when moving from local v0.2 profiles.
 */

const USERNAME_RE = /^[A-Za-z0-9_]{3,16}$/;
const ROOM_CODE_RE = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/;
const PBKDF2_ITERATIONS = 100000;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MOD_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const ROOM_TTL_MS = 12 * 60 * 60 * 1000;
const MESSAGE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const ONLINE_WINDOW_MS = 90 * 1000;
const MAX_BODY_BYTES = 16 * 1024;
const MAX_MESSAGE_BODY_BYTES = 2_600_000;
const MAX_TEXT_CHARS = 4000;
const MAX_VOICE_BYTES = 1_200_000;
const MAX_VOICE_MS = 120000;
const THROTTLE_WINDOW_MS = 15 * 60 * 1000;
const THROTTLE_MAX_FAILURES = 5;
const THROTTLE_BLOCK_MS = 5 * 60 * 1000;

const enc = new TextEncoder();

function corsHeaders() {
  return {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "authorization, content-type",
    "access-control-max-age": "86400",
  };
}

function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...corsHeaders(),
      ...extra,
    },
  });
}

function fail(status, code, error, extra = {}) {
  return json({ error, code }, status, extra);
}

function base64(bytes) {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function fromBase64(text) {
  const binary = atob(text);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function toHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function toBase64Url(bytes) {
  return base64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text) {
  const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (text.length % 4)) % 4);
  return fromBase64(padded);
}

async function hmacSign(secret, data) {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return toBase64Url(new Uint8Array(signature));
}

function randomToken(bytes = 32) {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

function randomRoomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  let out = "";
  for (let i = 0; i < 8; i++) out += alphabet[bytes[i] % alphabet.length];
  return `${out.slice(0, 4)}-${out.slice(4)}`;
}

function normalizeRoomCode(value) {
  if (typeof value !== "string") return null;
  const cleaned = value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (cleaned.length !== 8) return null;
  const code = `${cleaned.slice(0, 4)}-${cleaned.slice(4)}`;
  return ROOM_CODE_RE.test(code) ? code : null;
}

async function sha256Hex(text) {
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(text))));
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function pbkdf2(password, salt, iterations) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    key,
    256,
  );
  return new Uint8Array(bits);
}

async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, PBKDF2_ITERATIONS);
  return `pbkdf2$sha256$${PBKDF2_ITERATIONS}$${base64(salt)}$${base64(hash)}`;
}

async function verifyPassword(password, stored) {
  const parts = String(stored || "").split("$");
  if (parts.length !== 5 || parts[0] !== "pbkdf2" || parts[1] !== "sha256") return false;
  const iterations = Number(parts[2]);
  if (!Number.isInteger(iterations) || iterations < 1000 || iterations > 2000000) return false;
  const salt = fromBase64(parts[3]);
  const expected = fromBase64(parts[4]);
  const got = await pbkdf2(password, salt, iterations);
  if (got.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got[i] ^ expected[i];
  return diff === 0;
}

// Constant work for unknown usernames so login timing does not reveal accounts.
let dummyHash = null;
async function dummyVerify(password) {
  if (!dummyHash) dummyHash = await hashPassword("mono-dummy-password-for-timing");
  await verifyPassword(password, dummyHash);
}

/* ---------- MD5 (for Java offline UUIDs; WebCrypto has no MD5) ---------- */

function md5Bytes(input) {
  const bytes = enc.encode(input);
  const len = bytes.length;
  const bitLen = len * 8;
  const paddedLen = (((len + 8) >> 6) + 1) << 6;
  const data = new Uint8Array(paddedLen);
  data.set(bytes);
  data[len] = 0x80;
  // 64-bit little-endian length; enough for usernames.
  const view = new DataView(data.buffer);
  view.setUint32(paddedLen - 8, bitLen >>> 0, true);
  view.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000), true);

  const S = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  const M = new Uint32Array(16);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) M[i] = view.getUint32(offset + i * 4, true);
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      const tmp = D;
      D = C;
      C = B;
      const sum = (A + F + K[i] + M[g]) >>> 0;
      B = (B + ((sum << S[i]) | (sum >>> (32 - S[i])))) >>> 0;
      A = tmp;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);
  return out;
}

function offlineUuid(name) {
  const b = md5Bytes(`OfflinePlayer:${name}`);
  b[6] = (b[6] & 0x0f) | 0x30;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = toHex(b);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/* ---------- Validation & request helpers ---------- */

function normalizeUsername(value) {
  if (typeof value !== "string") return null;
  const name = value.trim();
  return USERNAME_RE.test(name) ? name : null;
}

function normalizePassword(value) {
  if (typeof value !== "string") return null;
  const length = [...value].length;
  if (length < 8 || length > 128) return null;
  if (/\p{Cc}/u.test(value)) return null;
  return value;
}

async function readBody(request, limit = MAX_BODY_BYTES) {
  const text = await request.text();
  if (enc.encode(text).length > limit) return null;
  if (!text) return {};
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function accountView(row) {
  return {
    id: row.id,
    username: row.username,
    uuid: offlineUuid(row.username),
    createdAt: new Date(row.created_at).toISOString(),
    provider: row.auth_provider || "password",
  };
}

function bearer(request) {
  const header = request.headers.get("authorization") || "";
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

async function createSession(env, accountId) {
  const token = base64(crypto.getRandomValues(new Uint8Array(32)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const tokenHash = await sha256Hex(token);
  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO sessions (token_hash, account_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
  )
    .bind(tokenHash, accountId, now, now + SESSION_TTL_MS)
    .run();
  return token;
}

async function verifyModToken(env, token) {
  if (!env.MOD_SECRET || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "mono1") return null;
  let expected;
  try {
    expected = await hmacSign(env.MOD_SECRET, parts[1]);
  } catch {
    return null;
  }
  if (!timingSafeEqual(expected, parts[2])) return null;
  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(fromBase64Url(parts[1])));
  } catch {
    return null;
  }
  if (!payload || payload.v !== 1 || typeof payload.sub !== "string" || typeof payload.exp !== "number") return null;
  if (payload.exp <= Date.now()) return null;
  return payload;
}

async function createModToken(env, account, hwid) {
  if (!env.MOD_SECRET) throw new Error("MOD_SECRET is not configured");
  const expiresAt = Date.now() + MOD_TOKEN_TTL_MS;
  const payload = toBase64Url(
    enc.encode(
      JSON.stringify({
        sub: account.id,
        name: account.username,
        exp: expiresAt,
        hwid: typeof hwid === "string" ? hwid.slice(0, 128) : "",
        v: 1,
      }),
    ),
  );
  const signature = await hmacSign(env.MOD_SECRET, payload);
  return { token: `mono1.${payload}.${signature}`, expiresAt };
}

/** Returns { account, tokenHash, mod? } or null. Updates last_seen at most every 30s. */
async function authenticate(request, env, touch = true) {
  const token = bearer(request);
  if (!token) return null;
  if (token.startsWith("mono1.")) {
    const payload = await verifyModToken(env, token);
    if (!payload) return null;
    const row = await env.DB.prepare(
      `SELECT id, username, username_lower, password_hash, created_at, updated_at,
              last_seen, world, auth_provider
       FROM accounts WHERE id = ?`,
    )
      .bind(payload.sub)
      .first();
    if (!row) return null;
    if (touch && Date.now() - row.last_seen > 30_000) {
      const now = Date.now();
      await env.DB.prepare("UPDATE accounts SET last_seen = ? WHERE id = ?").bind(now, row.id).run();
      row.last_seen = now;
    }
    return { account: row, tokenHash: null, mod: payload };
  }
  const tokenHash = await sha256Hex(token);
  const row = await env.DB.prepare(
    `SELECT s.token_hash, s.expires_at, a.id, a.username, a.username_lower, a.password_hash,
            a.created_at, a.updated_at, a.last_seen, a.world, a.auth_provider
     FROM sessions s JOIN accounts a ON a.id = s.account_id
     WHERE s.token_hash = ?`,
  )
    .bind(tokenHash)
    .first();
  if (!row) return null;
  const now = Date.now();
  if (row.expires_at <= now) {
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
    return null;
  }
  if (touch && now - row.last_seen > 30_000) {
    await env.DB.prepare("UPDATE accounts SET last_seen = ? WHERE id = ?").bind(now, row.id).run();
    row.last_seen = now;
  }
  return { account: row, tokenHash };
}

/* ---------- Login throttling ---------- */

async function throttleState(env, key, now) {
  const row = await env.DB.prepare("SELECT failures, first_at, blocked_until FROM login_throttle WHERE key = ?")
    .bind(key)
    .first();
  if (!row) return null;
  if (row.blocked_until > now) {
    return { blocked: true, retryAfter: Math.ceil((row.blocked_until - now) / 1000) };
  }
  if (now - row.first_at > THROTTLE_WINDOW_MS) return null;
  return { blocked: false, failures: row.failures };
}

async function recordFailure(env, key, now) {
  const row = await env.DB.prepare("SELECT failures, first_at, blocked_until FROM login_throttle WHERE key = ?")
    .bind(key)
    .first();
  let failures = 1;
  let firstAt = now;
  if (row && now - row.first_at <= THROTTLE_WINDOW_MS) {
    failures = row.failures + 1;
    firstAt = row.first_at;
  }
  const blockedUntil = failures >= THROTTLE_MAX_FAILURES ? now + THROTTLE_BLOCK_MS : 0;
  await env.DB.prepare(
    `INSERT INTO login_throttle (key, failures, first_at, blocked_until) VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET failures = excluded.failures, first_at = excluded.first_at,
       blocked_until = excluded.blocked_until`,
  )
    .bind(key, failures, firstAt, blockedUntil)
    .run();
}

function clientIp(request) {
  return request.headers.get("cf-connecting-ip") || "local";
}

/* ---------- Handlers ---------- */

async function handleRegister(request, env) {
  const body = await readBody(request);
  if (!body) return fail(400, "bad_request", "Invalid request body.");
  const username = normalizeUsername(body.username);
  if (!username) {
    return fail(400, "invalid_username", "Username must be 3–16 letters, digits or underscores.");
  }
  const password = normalizePassword(body.password);
  if (!password) {
    return fail(400, "invalid_password", "Password must be 8–128 characters and cannot contain control characters.");
  }

  const lower = username.toLowerCase();
  const existing = await env.DB.prepare("SELECT id FROM accounts WHERE username_lower = ?").bind(lower).first();
  if (existing) {
    return fail(409, "username_taken", "That username is already taken. Sign in instead, or pick another name.");
  }

  const now = Date.now();
  const id = crypto.randomUUID();
  const hash = await hashPassword(password);
  try {
    await env.DB.prepare(
      `INSERT INTO accounts (id, username, username_lower, password_hash, created_at, updated_at, last_seen, world)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`,
    )
      .bind(id, username, lower, hash, now, now, now)
      .run();
  } catch (e) {
    if (String(e).includes("UNIQUE")) {
      return fail(409, "username_taken", "That username is already taken. Sign in instead, or pick another name.");
    }
    throw e;
  }
  const token = await createSession(env, id);
  return json(
    {
      token,
      account: { id, username, uuid: offlineUuid(username), createdAt: new Date(now).toISOString() },
    },
    201,
  );
}

async function handleLogin(request, env) {
  const body = await readBody(request);
  if (!body) return fail(400, "bad_request", "Invalid request body.");
  const username = normalizeUsername(body.username);
  if (!username || typeof body.password !== "string") {
    return fail(400, "bad_credentials", "Enter your Mono Account username and password.");
  }
  const lower = username.toLowerCase();
  const throttleKey = `${clientIp(request)}|${lower}`;
  const now = Date.now();
  const state = await throttleState(env, throttleKey, now);
  if (state?.blocked) {
    return fail(429, "rate_limited", `Too many attempts. Try again in ${state.retryAfter} seconds.`, {
      "retry-after": String(state.retryAfter),
    });
  }

  const account = await env.DB.prepare(
    "SELECT id, username, username_lower, password_hash, created_at FROM accounts WHERE username_lower = ?",
  )
    .bind(lower)
    .first();
  const password = String(body.password);
  let ok = false;
  if (account) {
    ok = await verifyPassword(password, account.password_hash);
  } else {
    await dummyVerify(password);
  }
  if (!account || !ok) {
    await recordFailure(env, throttleKey, now);
    return fail(401, "wrong_credentials", "Incorrect username or password.");
  }

  await env.DB.prepare("DELETE FROM login_throttle WHERE key = ?").bind(throttleKey).run();
  await env.DB.prepare("UPDATE accounts SET last_seen = ? WHERE id = ?").bind(now, account.id).run();
  const token = await createSession(env, account.id);
  return json({ token, account: { id: account.id, username: account.username, uuid: offlineUuid(account.username), createdAt: new Date(account.created_at).toISOString() } });
}

async function handlePassword(request, env, auth) {
  const body = await readBody(request);
  if (!body) return fail(400, "bad_request", "Invalid request body.");
  const current = typeof body.currentPassword === "string" ? body.currentPassword : "";
  const next = normalizePassword(body.newPassword);
  if (!next) {
    return fail(400, "invalid_password", "New password must be 8–128 characters and cannot contain control characters.");
  }
  const ok = await verifyPassword(current, auth.account.password_hash);
  if (!ok) return fail(401, "wrong_password", "Current password is incorrect.");
  if (current === next) {
    return fail(400, "same_password", "Pick a new password that is different from the current one.");
  }
  const now = Date.now();
  const hash = await hashPassword(next);
  await env.DB.batch([
    env.DB.prepare("UPDATE accounts SET password_hash = ?, updated_at = ? WHERE id = ?").bind(hash, now, auth.account.id),
    env.DB.prepare("DELETE FROM sessions WHERE account_id = ?").bind(auth.account.id),
  ]);
  const token = await createSession(env, auth.account.id);
  return json({ token, account: accountView(auth.account) });
}

async function friendsPayload(env, me) {
  const rows = await env.DB.prepare(
    `SELECT f.status, f.requested_by, f.created_at, f.accepted_at,
            o.id, o.username, o.last_seen, o.world
     FROM friends f
     JOIN accounts o ON o.id = CASE WHEN f.a = ?1 THEN f.b ELSE f.a END
     WHERE f.a = ?1 OR f.b = ?1
     ORDER BY o.username_lower`,
  )
    .bind(me.id)
    .all();
  const now = Date.now();
  const friends = [];
  const incoming = [];
  const outgoing = [];
  for (const row of rows.results || []) {
    if (row.status === "accepted") {
      const online = now - row.last_seen <= ONLINE_WINDOW_MS;
      friends.push({
        id: row.id,
        username: row.username,
        uuid: offlineUuid(row.username),
        online,
        hosting: online && Boolean(row.world),
        world: online ? row.world || null : null,
        lastSeen: new Date(row.last_seen || 0).toISOString(),
      });
    } else if (row.requested_by === me.id) {
      outgoing.push({ id: row.id, username: row.username, uuid: offlineUuid(row.username), createdAt: new Date(row.created_at).toISOString() });
    } else {
      incoming.push({ id: row.id, username: row.username, uuid: offlineUuid(row.username), createdAt: new Date(row.created_at).toISOString() });
    }
  }
  return { friends, incoming, outgoing };
}

async function handleFriendRequest(request, env, auth) {
  const body = await readBody(request);
  if (!body) return fail(400, "bad_request", "Invalid request body.");
  const username = normalizeUsername(body.username);
  if (!username) return fail(400, "invalid_username", "Enter a valid Mono Account username.");
  const target = await env.DB.prepare("SELECT id, username FROM accounts WHERE username_lower = ?")
    .bind(username.toLowerCase())
    .first();
  if (!target) return fail(404, "not_found", `No Mono Account named ${username} exists.`);
  if (target.id === auth.account.id) return fail(400, "self", "You can't add yourself as a friend.");
  const [a, b] = [auth.account.id, target.id].sort();
  const existing = await env.DB.prepare("SELECT status, requested_by FROM friends WHERE a = ? AND b = ?")
    .bind(a, b)
    .first();
  if (existing) {
    if (existing.status === "accepted") {
      return fail(409, "already_friends", `You're already friends with ${target.username}.`);
    }
    if (existing.requested_by === auth.account.id) {
      return fail(409, "already_requested", `You already sent ${target.username} a friend request.`);
    }
    return fail(409, "incoming_exists", `${target.username} already sent you a friend request. Accept it below.`);
  }
  await env.DB.prepare(
    "INSERT INTO friends (a, b, status, requested_by, created_at) VALUES (?, ?, 'pending', ?, ?)",
  )
    .bind(a, b, auth.account.id, Date.now())
    .run();
  return json(await friendsPayload(env, auth.account));
}

async function friendRowFor(env, meId, otherId) {
  if (typeof otherId !== "string" || !otherId) return null;
  const [a, b] = [meId, otherId].sort();
  return env.DB.prepare("SELECT a, b, status, requested_by FROM friends WHERE a = ? AND b = ?")
    .bind(a, b)
    .first();
}

async function handleFriendAccept(request, env, auth) {
  const body = await readBody(request);
  if (!body) return fail(400, "bad_request", "Invalid request body.");
  const row = await friendRowFor(env, auth.account.id, body.id);
  if (!row || row.status !== "pending" || row.requested_by === auth.account.id) {
    return fail(404, "not_found", "No pending friend request from that account.");
  }
  await env.DB.prepare("UPDATE friends SET status = 'accepted', accepted_at = ? WHERE a = ? AND b = ?")
    .bind(Date.now(), row.a, row.b)
    .run();
  return json(await friendsPayload(env, auth.account));
}

async function handleFriendDecline(request, env, auth) {
  const body = await readBody(request);
  if (!body) return fail(400, "bad_request", "Invalid request body.");
  const row = await friendRowFor(env, auth.account.id, body.id);
  if (!row || row.status !== "pending" || row.requested_by === auth.account.id) {
    return fail(404, "not_found", "No pending friend request from that account.");
  }
  await env.DB.prepare("DELETE FROM friends WHERE a = ? AND b = ?").bind(row.a, row.b).run();
  return json(await friendsPayload(env, auth.account));
}

async function handleFriendRemove(request, env, auth) {
  const body = await readBody(request);
  if (!body) return fail(400, "bad_request", "Invalid request body.");
  const row = await friendRowFor(env, auth.account.id, body.id);
  if (!row) return fail(404, "not_found", "That account is not in your friends list.");
  await env.DB.prepare("DELETE FROM friends WHERE a = ? AND b = ?").bind(row.a, row.b).run();
  return json(await friendsPayload(env, auth.account));
}

async function handlePresence(request, env, auth) {
  const body = await readBody(request);
  if (!body) return fail(400, "bad_request", "Invalid request body.");
  let world = null;
  if (body.world !== null && body.world !== undefined && body.world !== "") {
    if (typeof body.world !== "string") return fail(400, "invalid_world", "World code must be text.");
    const raw = body.world.trim();
    if (ROOM_CODE_RE.test(raw.toUpperCase())) {
      world = raw.toUpperCase();
    } else {
      const address = raw.toLowerCase();
      if (address.length > 200 || !/^[a-z0-9](?:[a-z0-9.-]{0,198}[a-z0-9])?(?::\d{1,5})?$/.test(address)) {
        return fail(400, "invalid_world", "Enter a valid Mono world code or server address.");
      }
      world = address;
    }
  }
  const now = Date.now();
  await env.DB.prepare("UPDATE accounts SET world = ?, last_seen = ? WHERE id = ?")
    .bind(world, now, auth.account.id)
    .run();
  return json({ ok: true, world });
}

async function handleGetPresence(env, auth) {
  const now = Date.now();
  if (now - (auth.account.last_seen || 0) > 30_000) {
    await env.DB.prepare("UPDATE accounts SET last_seen = ? WHERE id = ?").bind(now, auth.account.id).run();
  }
  return json({ world: auth.account.world || null });
}

/* ---------- Friend messaging (text + voice notes) ---------- */

async function areFriends(env, a, b) {
  if (!a || !b || a === b) return false;
  const [x, y] = [a, b].sort();
  const row = await env.DB.prepare(
    "SELECT status FROM friends WHERE a = ? AND b = ? AND status = 'accepted'",
  )
    .bind(x, y)
    .first();
  return Boolean(row);
}

function messageView(row) {
  return {
    id: row.id,
    from: row.sender_id,
    to: row.recipient_id,
    kind: row.kind,
    body: row.body,
    durationMs: row.duration_ms || 0,
    createdAt: row.created_at,
    read: row.read_at !== null && row.read_at !== undefined,
  };
}

async function pruneMessages(env) {
  await env.DB.prepare("DELETE FROM messages WHERE created_at < ?")
    .bind(Date.now() - MESSAGE_RETENTION_MS)
    .run();
}

async function handleMessagesList(request, env, auth) {
  const url = new URL(request.url);
  const withId = url.searchParams.get("with") || "";
  if (!withId || !(await areFriends(env, auth.account.id, withId))) {
    return fail(403, "not_friends", "You can only message accepted Mono friends.");
  }
  const after = Number(url.searchParams.get("after") || 0);
  const rows = await env.DB.prepare(
    `SELECT id, sender_id, recipient_id, kind, body, duration_ms, created_at, read_at
     FROM messages
     WHERE ((sender_id = ?1 AND recipient_id = ?2) OR (sender_id = ?2 AND recipient_id = ?1))
       AND created_at > ?3
     ORDER BY created_at ASC
     LIMIT 200`,
  )
    .bind(auth.account.id, withId, Number.isFinite(after) ? after : 0)
    .all();
  return json({ messages: (rows.results || []).map(messageView) });
}

async function handleMessageSend(request, env, auth) {
  const body = await readBody(request, MAX_MESSAGE_BODY_BYTES);
  if (!body) return fail(400, "bad_request", "Invalid or oversized message.");
  const to = typeof body.to === "string" ? body.to.trim() : "";
  if (!to || !(await areFriends(env, auth.account.id, to))) {
    return fail(403, "not_friends", "You can only message accepted Mono friends.");
  }
  const kind = body.kind === "voice" ? "voice" : body.kind === "text" ? "text" : null;
  if (!kind) return fail(400, "invalid_kind", "Messages are either text or voice notes.");
  let text = typeof body.body === "string" ? body.body : "";
  let durationMs = 0;
  if (kind === "text") {
    text = text.trim();
    if (!text || [...text].length > MAX_TEXT_CHARS) {
      return fail(400, "invalid_message", `Text messages must be 1–${MAX_TEXT_CHARS} characters.`);
    }
    if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text)) {
      return fail(400, "invalid_message", "That message contains unsupported control characters.");
    }
  } else {
    durationMs = Number.isFinite(Number(body.durationMs)) ? Math.max(0, Math.trunc(Number(body.durationMs))) : 0;
    if (durationMs <= 0 || durationMs > MAX_VOICE_MS) {
      return fail(400, "invalid_voice", "Voice messages can be up to 2 minutes long.");
    }
    text = text.replace(/\s+/g, "");
    if (!text || !/^[A-Za-z0-9+/]+={0,2}$/.test(text) || text.length % 4 !== 0) {
      return fail(400, "invalid_voice", "Voice message audio is not valid base64 data.");
    }
    let bytes;
    try {
      bytes = fromBase64(text);
    } catch {
      return fail(400, "invalid_voice", "Voice message audio could not be decoded.");
    }
    if (bytes.length === 0 || bytes.length > MAX_VOICE_BYTES) {
      return fail(413, "voice_too_large", "Voice messages can be at most 1.2 MB (about 2 minutes).");
    }
  }
  const now = Date.now();
  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO messages (id, sender_id, recipient_id, kind, body, duration_ms, created_at, read_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`,
  )
    .bind(id, auth.account.id, to, kind, text, durationMs, now)
    .run();
  await env.DB.prepare("UPDATE accounts SET last_seen = ? WHERE id = ?").bind(now, auth.account.id).run();
  if (Math.random() < 0.05) await pruneMessages(env);
  return json(
    {
      message: {
        id,
        from: auth.account.id,
        to,
        kind,
        body: text,
        durationMs,
        createdAt: now,
        read: false,
      },
    },
    201,
  );
}

async function handleMessagesUnread(env, auth) {
  const rows = await env.DB.prepare(
    `SELECT m.sender_id AS sender, COUNT(*) AS count
     FROM messages m
     WHERE m.recipient_id = ? AND m.read_at IS NULL
     GROUP BY m.sender_id`,
  )
    .bind(auth.account.id)
    .all();
  const counts = {};
  let total = 0;
  for (const row of rows.results || []) {
    const n = Number(row.count) || 0;
    if (n > 0) counts[row.sender] = n;
    total += n;
  }
  return json({ counts, total });
}

async function handleMessagesRead(request, env, auth) {
  const body = await readBody(request);
  if (!body) return fail(400, "bad_request", "Invalid request body.");
  const withId = typeof body.with === "string" ? body.with : "";
  if (!withId || !(await areFriends(env, auth.account.id, withId))) {
    return fail(403, "not_friends", "You can only read messages from accepted Mono friends.");
  }
  await env.DB.prepare(
    "UPDATE messages SET read_at = ? WHERE recipient_id = ? AND sender_id = ? AND read_at IS NULL",
  )
    .bind(Date.now(), auth.account.id, withId)
    .run();
  return json({ ok: true });
}

/* ---------- First-party world relay rooms ---------- */

function wsBase(request) {
  const url = new URL(request.url);
  const proto = url.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${url.host}`;
}

async function handleWorldHost(request, env, auth) {
  const now = Date.now();
  await env.DB.prepare("UPDATE world_rooms SET closed = 1 WHERE host_id = ? AND closed = 0")
    .bind(auth.account.id)
    .run();
  const code = randomRoomCode();
  const ticket = randomToken(32);
  const expiresAt = now + ROOM_TTL_MS;
  await env.DB.prepare(
    `INSERT INTO world_rooms (code, host_id, host_ticket, guest_ticket, guest_id, created_at, expires_at, closed)
     VALUES (?, ?, ?, NULL, NULL, ?, ?, 0)`,
  )
    .bind(code, auth.account.id, ticket, now, expiresAt)
    .run();
  await env.DB.prepare("UPDATE accounts SET world = ?, last_seen = ? WHERE id = ?")
    .bind(code, now, auth.account.id)
    .run();
  return json({
    code,
    expiresAt,
    ws: `${wsBase(request)}/relay/host?code=${encodeURIComponent(code)}&ticket=${encodeURIComponent(ticket)}`,
  });
}

async function handleWorldJoin(request, env, auth) {
  const body = await readBody(request);
  if (!body) return fail(400, "bad_request", "Invalid request body.");
  const code = normalizeRoomCode(body.code);
  if (!code) return fail(400, "invalid_code", "Enter a Mono world code like ABCD-1234.");
  const now = Date.now();
  const room = await env.DB.prepare(
    `SELECT r.code, r.host_id, r.expires_at, a.username AS host_name
     FROM world_rooms r JOIN accounts a ON a.id = r.host_id
     WHERE r.code = ? AND r.closed = 0 AND r.expires_at > ?`,
  )
    .bind(code, now)
    .first();
  if (!room) return fail(404, "not_found", "That Mono world code is not active. Ask your friend to host again.");
  if (room.host_id === auth.account.id) {
    return fail(400, "own_world", "You're already hosting this world.");
  }
  if (!(await areFriends(env, auth.account.id, room.host_id))) {
    return fail(403, "not_friends", "Only the host's Mono friends can join this world.");
  }
  const ticket = randomToken(32);
  await env.DB.prepare(
    "UPDATE world_rooms SET guest_ticket = ?, guest_id = ? WHERE code = ? AND closed = 0",
  )
    .bind(ticket, auth.account.id, code)
    .run();
  await env.DB.prepare("UPDATE accounts SET last_seen = ? WHERE id = ?")
    .bind(now, auth.account.id)
    .run();
  return json({
    code,
    host: room.host_name,
    expiresAt: room.expires_at,
    ws: `${wsBase(request)}/relay/join?code=${encodeURIComponent(code)}&ticket=${encodeURIComponent(ticket)}`,
  });
}

async function handleWorldStop(request, env, auth) {
  await env.DB.prepare("UPDATE world_rooms SET closed = 1 WHERE host_id = ? AND closed = 0")
    .bind(auth.account.id)
    .run();
  await env.DB.prepare("UPDATE accounts SET world = NULL WHERE id = ?").bind(auth.account.id).run();
  return json({ ok: true });
}

async function handleWorldGet(request, env, auth) {
  const room = await env.DB.prepare(
    `SELECT code, expires_at FROM world_rooms
     WHERE host_id = ? AND closed = 0 AND expires_at > ?
     ORDER BY created_at DESC LIMIT 1`,
  )
    .bind(auth.account.id, Date.now())
    .first();
  return json({ code: room ? room.code : null, expiresAt: room ? room.expires_at : null });
}

async function relayWebSocket(request, env) {
  const url = new URL(request.url);
  if ((request.headers.get("upgrade") || "").toLowerCase() !== "websocket") {
    return fail(426, "upgrade_required", "Expected a WebSocket connection.");
  }
  const role = url.pathname.endsWith("/host") ? "host" : url.pathname.endsWith("/join") ? "guest" : null;
  if (!role) return fail(404, "not_found", "Unknown relay endpoint.");
  const code = normalizeRoomCode(url.searchParams.get("code"));
  const ticket = url.searchParams.get("ticket") || "";
  if (!code || !ticket) return fail(400, "bad_request", "Missing world code or ticket.");
  const now = Date.now();
  const room = await env.DB.prepare(
    "SELECT host_ticket, guest_ticket, expires_at, closed FROM world_rooms WHERE code = ?",
  )
    .bind(code)
    .first();
  if (!room || room.closed || room.expires_at <= now) {
    return fail(404, "not_found", "That world room has expired.");
  }
  const expected = role === "host" ? room.host_ticket : room.guest_ticket;
  if (!expected || !timingSafeEqual(String(expected), ticket)) {
    return fail(403, "forbidden", "That world ticket is not valid.");
  }
  const stub = env.RELAY.get(env.RELAY.idFromName(code));
  const target = new URL(url.toString());
  target.pathname = "/ws";
  target.searchParams.set("role", role);
  target.searchParams.set("code", code);
  return stub.fetch(new Request(target.toString(), request));
}

/* ---------- Mod entitlement tokens ---------- */

async function handleModToken(request, env, auth) {
  if (auth.mod) return fail(400, "bad_request", "Mod tokens cannot mint another mod token.");
  if (!env.MOD_SECRET) {
    return fail(503, "mod_not_configured", "Mono mod signing is not configured on the server yet.");
  }
  const body = await readBody(request);
  if (!body) return fail(400, "bad_request", "Invalid request body.");
  const issued = await createModToken(env, auth.account, body.hwid);
  return json({
    token: issued.token,
    expiresAt: issued.expiresAt,
    api: new URL(request.url).origin,
  });
}

function handleModVerify(request, env, auth) {
  if (!auth.mod) {
    return fail(403, "mod_token_required", "Launch Minecraft through Mono Launcher to verify the Mono mod.");
  }
  return json({
    valid: true,
    account: accountView(auth.account),
    features: {
      friends: true,
      chat: true,
      voice: true,
      worldHosting: true,
      optimizations: true,
    },
  });
}

/* ---------- Google sign-in ---------- */

async function handleConfig(env) {
  return json({
    googleClientId: env.GOOGLE_CLIENT_ID || "",
    googleEnabled: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
  });
}

async function handleGoogleExchange(request, env) {
  const body = await readBody(request);
  if (!body) return fail(400, "bad_request", "Invalid request body.");
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return fail(
      503,
      "google_not_configured",
      "Google sign-in is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to the Mono Accounts Worker.",
    );
  }
  const code = typeof body.code === "string" ? body.code.trim() : "";
  const redirectUri = typeof body.redirectUri === "string" ? body.redirectUri.trim() : "";
  if (!code || !/^http:\/\/(127\.0\.0\.1|localhost):\d{1,5}(\/[^\s#]*)?$/.test(redirectUri)) {
    return fail(400, "bad_request", "Invalid Google sign-in request.");
  }

  const form = new URLSearchParams({
    code,
    client_id: env.GOOGLE_CLIENT_ID,
    client_secret: env.GOOGLE_CLIENT_SECRET,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
  });
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: form.toString(),
  });
  const tokens = await tokenResponse.json().catch(() => ({}));
  if (!tokenResponse.ok || typeof tokens.id_token !== "string") {
    return fail(401, "google_failed", "Google sign-in could not be completed. Try again.");
  }
  const infoResponse = await fetch(
    `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tokens.id_token)}`,
  );
  const info = await infoResponse.json().catch(() => ({}));
  if (
    !infoResponse.ok ||
    info.aud !== env.GOOGLE_CLIENT_ID ||
    (info.email_verified !== true && info.email_verified !== "true") ||
    typeof info.sub !== "string" ||
    !info.sub
  ) {
    return fail(401, "google_failed", "Google returned an account that Mono could not verify.");
  }

  const now = Date.now();
  let account = await env.DB.prepare(
    `SELECT id, username, username_lower, password_hash, created_at, auth_provider
     FROM accounts WHERE google_sub = ?`,
  )
    .bind(info.sub)
    .first();
  let created = false;
  if (!account) {
    const email = typeof info.email === "string" ? info.email : "";
    const local = email.split("@")[0] || "player";
    const base = local.replace(/[^A-Za-z0-9_]/g, "").slice(0, 16) || "player";
    let username = base.length >= 3 ? base : `player_${base}`.slice(0, 16);
    let candidate = username;
    for (let attempt = 0; attempt < 50; attempt++) {
      const taken = await env.DB.prepare("SELECT id FROM accounts WHERE username_lower = ?")
        .bind(candidate.toLowerCase())
        .first();
      if (!taken) break;
      const suffix = String(Math.floor(Math.random() * 9000) + 1000);
      candidate = `${base.slice(0, Math.max(1, 16 - suffix.length))}${suffix}`;
    }
    username = candidate;
    const id = crypto.randomUUID();
    // Google accounts have no local password; store a random unguessable hash.
    const randomPassword = await hashPassword(randomToken(32));
    try {
      await env.DB.prepare(
        `INSERT INTO accounts
           (id, username, username_lower, password_hash, created_at, updated_at, last_seen, world,
            google_sub, auth_provider, email)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, 'google', ?)`,
      )
        .bind(id, username, username.toLowerCase(), randomPassword, now, now, now, info.sub, email)
        .run();
      account = {
        id,
        username,
        username_lower: username.toLowerCase(),
        password_hash: randomPassword,
        created_at: now,
        auth_provider: "google",
      };
      created = true;
    } catch (e) {
      account = await env.DB.prepare(
        `SELECT id, username, username_lower, password_hash, created_at, auth_provider
         FROM accounts WHERE google_sub = ?`,
      )
        .bind(info.sub)
        .first();
      if (!account) throw e;
    }
  }
  await env.DB.prepare("UPDATE accounts SET last_seen = ? WHERE id = ?").bind(now, account.id).run();
  const token = await createSession(env, account.id);
  return json(
    {
      token,
      account: {
        id: account.id,
        username: account.username,
        uuid: offlineUuid(account.username),
        createdAt: new Date(account.created_at).toISOString(),
        provider: account.auth_provider || "google",
      },
    },
    created ? 201 : 200,
  );
}

async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method.toUpperCase();
  if (method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders() });
  if (method === "GET" && (path === "/" || path === "/health")) {
    return new Response("Mono Accounts API is running.\n", {
      status: 200,
      headers: { "content-type": "text/plain; charset=utf-8", ...corsHeaders() },
    });
  }
  if (method === "GET" && path === "/api/config") return handleConfig(env);
  if ((path === "/relay/host" || path === "/relay/join") && method === "GET") {
    if (!env.RELAY) return fail(503, "relay_not_configured", "Mono world relay is not configured yet.");
    return relayWebSocket(request, env);
  }

  const publicRoutes = {
    "POST /api/register": handleRegister,
    "POST /api/login": handleLogin,
    "POST /api/auth/google/exchange": handleGoogleExchange,
  };
  const key = `${method} ${path}`;
  if (publicRoutes[key]) return publicRoutes[key](request, env);

  const authedRoutes = new Set([
    "GET /api/me",
    "POST /api/logout",
    "POST /api/password",
    "GET /api/presence",
    "GET /api/friends",
    "POST /api/friends/request",
    "POST /api/friends/accept",
    "POST /api/friends/decline",
    "POST /api/friends/remove",
    "POST /api/presence",
    "GET /api/messages",
    "POST /api/messages",
    "GET /api/messages/unread",
    "POST /api/messages/read",
    "POST /api/world/host",
    "POST /api/world/join",
    "POST /api/world/stop",
    "GET /api/world",
    "POST /api/mod/token",
    "GET /api/mod/verify",
  ]);
  if (!authedRoutes.has(key)) return fail(404, "not_found", "Not found.");
  const auth = await authenticate(request, env);
  if (!auth) return fail(401, "unauthorized", "Sign in to your Mono Account again.");

  if (auth.mod && (key === "POST /api/logout" || key === "POST /api/password")) {
    return fail(403, "session_required", "Open Mono Launcher to manage this account.");
  }

  switch (key) {
    case "GET /api/me":
      return json({ account: accountView(auth.account) });
    case "POST /api/logout":
      await env.DB.batch([
        env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(auth.tokenHash),
        env.DB.prepare("UPDATE accounts SET world = NULL, last_seen = 0 WHERE id = ?").bind(auth.account.id),
      ]);
      return json({ ok: true });
    case "POST /api/password":
      return handlePassword(request, env, auth);
    case "GET /api/presence":
      return handleGetPresence(env, auth);
    case "GET /api/friends":
      return json(await friendsPayload(env, auth.account));
    case "POST /api/friends/request":
      return handleFriendRequest(request, env, auth);
    case "POST /api/friends/accept":
      return handleFriendAccept(request, env, auth);
    case "POST /api/friends/decline":
      return handleFriendDecline(request, env, auth);
    case "POST /api/friends/remove":
      return handleFriendRemove(request, env, auth);
    case "POST /api/presence":
      return handlePresence(request, env, auth);
    case "GET /api/messages":
      return handleMessagesList(request, env, auth);
    case "POST /api/messages":
      return handleMessageSend(request, env, auth);
    case "GET /api/messages/unread":
      return handleMessagesUnread(env, auth);
    case "POST /api/messages/read":
      return handleMessagesRead(request, env, auth);
    case "POST /api/world/host":
      return handleWorldHost(request, env, auth);
    case "POST /api/world/join":
      return handleWorldJoin(request, env, auth);
    case "POST /api/world/stop":
      return handleWorldStop(request, env, auth);
    case "GET /api/world":
      return handleWorldGet(request, env, auth);
    case "POST /api/mod/token":
      return handleModToken(request, env, auth);
    case "GET /api/mod/verify":
      return handleModVerify(request, env, auth);
    default:
      return fail(404, "not_found", "Not found.");
  }
}

/**
 * Durable Object that pairs one host and one guest WebSocket and forwards
 * binary frames between them. Minecraft's TCP stream is carried in ordered
 * binary WebSocket frames; no third-party tunnel service is involved.
 */
export class RelayRoom {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.host = null;
    this.guest = null;
  }

  async fetch(request) {
    if ((request.headers.get("upgrade") || "").toLowerCase() !== "websocket") {
      return new Response("Expected WebSocket", { status: 426 });
    }
    const url = new URL(request.url);
    const role = url.searchParams.get("role");
    if (role !== "host" && role !== "guest") {
      return new Response("Unknown role", { status: 400 });
    }
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();
    if (role === "host") {
      if (this.host) {
        try { this.host.close(1000, "replaced"); } catch {}
      }
      this.host = server;
    } else {
      if (this.guest) {
        try { this.guest.close(1000, "replaced"); } catch {}
      }
      this.guest = server;
    }
    const peerOf = () => (role === "host" ? this.guest : this.host);
    server.addEventListener("message", (event) => {
      const peer = peerOf();
      if (!peer) return;
      try {
        peer.send(event.data);
      } catch {
        try { peer.close(1011, "relay failed"); } catch {}
      }
    });
    let closed = false;
    const cleanup = () => {
      if (closed) return;
      closed = true;
      if (role === "host") this.host = null;
      else this.guest = null;
      const peer = peerOf();
      try { server.close(1000, "peer left"); } catch {}
      if (peer) {
        try { peer.close(1000, "peer left"); } catch {}
      }
    };
    server.addEventListener("close", cleanup);
    server.addEventListener("error", cleanup);
    if (this.host && this.guest) {
      const ready = JSON.stringify({ type: "ready" });
      try { this.host.send(ready); } catch {}
      try { this.guest.send(ready); } catch {}
    }
    return new Response(null, { status: 101, webSocket: client });
  }
}

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch (e) {
      console.error("Mono Accounts API error", e);
      return fail(500, "server_error", "Mono Accounts hit an unexpected error. Try again in a moment.");
    }
  },
};

export { md5Bytes, offlineUuid, hashPassword, verifyPassword, normalizeUsername, normalizePassword };
