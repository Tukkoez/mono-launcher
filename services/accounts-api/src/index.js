   
                                                 
  
                                                                           
                                                                                
  
                                                    
                                                                             
                                                                                                                      
                                                         
                                                                                                                                                                                    
                                                                                             
                                                                                                                              
                                                                                                            
                                                                                                            
                                                                                                 
                                                                                                          
                                                                                                   
  
                                                                                                                                                                         
                                                                                               
                                                                                   
                                                                    
  
                                                                                
                                                                                  
                                                                                                           
                                                                                                        
                                                                                 
                                                                    
  
                                                                                       
                                                         
  
                                                                         
                                                                         
                                                                       
                                                                           
                                                                         
                                                                         
                                                            
  
                                                                            
                                                                             
                                                                     
   

const USERNAME_RE = /^[A-Za-z0-9_]{3,16}$/;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MESSAGE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const ONLINE_WINDOW_MS = 15000;
const TOUCH_INTERVAL_MS = 2000;
const MAX_BODY_BYTES = 16 * 1024;
const MAX_MESSAGE_BODY_BYTES = 2_600_000;
const MAX_SKIN_BODY_BYTES = 400 * 1024;
const MAX_SKIN_PNG_BYTES = 128 * 1024;
const MAX_TEXT_CHARS = 4000;
const MAX_LEGACY_TEXT_CHARS = 256;
const MAX_VOICE_BYTES = 1_200_000;
const MAX_VOICE_MS = 120000;
const ADDRESS_RE = /^[A-Za-z0-9.\-]{1,100}(:\d{1,5})?$/;

const enc = new TextEncoder();

function corsHeaders() {
  return {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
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

function toHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function toBase64Url(bytes) {
  return base64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sha256Hex(text) {
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(text))));
}

                                                                              

function md5Bytes(input) {
  const bytes = enc.encode(input);
  const len = bytes.length;
  const bitLen = len * 8;
  const paddedLen = (((len + 8) >> 6) + 1) << 6;
  const data = new Uint8Array(paddedLen);
  data.set(bytes);
  data[len] = 0x80;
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

                                                        

function normalizeUsername(value) {
  if (typeof value !== "string") return null;
  const name = value.trim();
  return USERNAME_RE.test(name) ? name : null;
}

                                                            
function deriveUsername(email) {
  const local = (typeof email === "string" ? email : "").split("@")[0] || "player";
  const base = local.replace(/[^A-Za-z0-9_]/g, "").slice(0, 16) || "player";
  const candidate = base.length >= 3 ? base : `player_${base}`.slice(0, 16);
  return USERNAME_RE.test(candidate) ? candidate : "player";
}

function validHostAddress(value) {
  return typeof value === "string" && ADDRESS_RE.test(value);
}

                                                                          
                            
async function nameClaimed(env, nameLower) {
  const row = await env.DB.prepare(
    "SELECT id FROM accounts WHERE username_lower = ?1 OR minecraft_name_lower = ?1 LIMIT 1",
  )
    .bind(nameLower)
    .first();
  return Boolean(row);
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

function bearer(request) {
  const header = request.headers.get("authorization") || "";
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match ? match[1] : null;
}

function clientIp(request) {
  const forwarded = (request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for") || "")
    .split(",")[0]
    .trim();
  return (forwarded || "127.0.0.1").replace(/^::ffff:/, "");
}

function hostFor(ip, port) {
  return ip.includes(":") ? `[${ip}]:${port}` : `${ip}:${port}`;
}

async function createSession(env, accountId) {
  const token = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const tokenHash = await sha256Hex(token);
  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO sessions (token_hash, account_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
  )
    .bind(tokenHash, accountId, now, now + SESSION_TTL_MS)
    .run();
  return token;
}

                                                                                       
async function authenticate(request, env) {
  const token = bearer(request);
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const row = await env.DB.prepare(
    `SELECT s.token_hash, s.expires_at, a.id, a.username, a.username_lower,
            a.minecraft_name, a.created_at, a.updated_at, a.last_seen, a.world,
            a.auth_provider, a.email, a.skin_model, a.skin_updated_at, a.cape_updated_at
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
  if (now - (row.last_seen || 0) >= TOUCH_INTERVAL_MS) {
    await env.DB.prepare("UPDATE accounts SET last_seen = ? WHERE id = ?").bind(now, row.id).run();
    row.last_seen = now;
  }
  return { account: row, tokenHash };
}

                                    

async function handleLogout(env, auth) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(auth.tokenHash),
    env.DB.prepare("UPDATE accounts SET world = NULL, last_seen = 0 WHERE id = ?").bind(auth.account.id),
  ]);
  return json({ ok: true });
}

async function handleMe(env, auth) {
  const row = await env.DB.prepare(
    `SELECT username, minecraft_name, email, auth_provider, last_seen, world,
            skin_model, skin_updated_at, (skin_png IS NOT NULL) AS has_skin,
            cape_updated_at, (cape_png IS NOT NULL) AS has_cape
     FROM accounts WHERE id = ?`,
  )
    .bind(auth.account.id)
    .first();
  const address = row && row.world ? row.world : null;
  const username = row ? row.username : auth.account.username;
  const skin = skinPayload(row || {});
  return json({
    username,
    minecraftName: row && row.minecraft_name ? row.minecraft_name : username,
    email: (row && row.email) || auth.account.email || "",
    provider: "google",
    online: Boolean(row && Date.now() - (row.last_seen || 0) <= ONLINE_WINDOW_MS),
    hosting: Boolean(address),
    address,
    ...skin,
    hasSkin: Boolean(row && (row.has_skin || row.skin_png)),
    capeUpdatedAt: Math.max(0, Math.floor(Number(row && row.cape_updated_at) || 0)),
    hasCape: Boolean(row && (row.has_cape || row.cape_png)),
  });
}

function skinModel(value) {
  return value === "slim" ? "slim" : "classic";
}

function skinPayload(row) {
  return {
    skinModel: skinModel(row.skin_model),
    skinUpdatedAt: Math.max(0, Math.floor(Number(row.skin_updated_at) || 0)),
  };
}

                                                                                  
function validPng(value, width, height) {
  if (typeof value !== "string") return null;
  const data = value.trim();
  if (!data || data.length > Math.ceil(MAX_SKIN_PNG_BYTES / 3) * 4 + 4) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data) || data.length % 4 !== 0) return null;
  let bytes;
  try {
    const binary = atob(data);
    if (binary.length < 24 || binary.length > MAX_SKIN_PNG_BYTES) return null;
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  } catch {
    return null;
  }
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < signature.length; i++) if (bytes[i] !== signature[i]) return null;
  if (bytes[12] !== 73 || bytes[13] !== 72 || bytes[14] !== 68 || bytes[15] !== 82) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return view.getUint32(16) === width && view.getUint32(20) === height ? data : null;
}

                                                                                              
function validSkinPng(value) {
  return validPng(value, 64, 64);
}

                                                                 
function validCapePng(value) {
  return validPng(value, 64, 32);
}

                                                                              
async function handleUpdateMinecraftName(request, env, auth) {
  const body = await readBody(request);
  if (!body) return fail(400, "bad_request", "Invalid request body.");
  const name = normalizeUsername(body.name ?? body.minecraftName);
  if (!name) {
    return fail(400, "invalid_username", "Minecraft names must be 3-16 letters, digits or underscores.");
  }
  const lower = name.toLowerCase();
  const clash = await env.DB.prepare(
    "SELECT id FROM accounts WHERE id <> ?1 AND (username_lower = ?2 OR minecraft_name_lower = ?2) LIMIT 1",
  )
    .bind(auth.account.id, lower)
    .first();
  if (clash) {
    return fail(409, "name_taken", "That Minecraft name is already used by another Mono user.");
  }
  try {
    await env.DB.prepare(
      "UPDATE accounts SET minecraft_name = ?, minecraft_name_lower = ?, updated_at = ? WHERE id = ?",
    )
      .bind(name, lower, Date.now(), auth.account.id)
      .run();
  } catch (e) {
    if (String(e).includes("UNIQUE")) {
      return fail(409, "name_taken", "That Minecraft name is already used by another Mono user.");
    }
    throw e;
  }
  return json({ ok: true, username: auth.account.username, minecraftName: name });
}

async function handleUpdateSkin(request, env, auth) {
  const body = await readBody(request, MAX_SKIN_BODY_BYTES);
  if (!body) return fail(400, "bad_request", "Invalid or oversized skin upload.");
  const data = validSkinPng(body.data ?? body.png);
  if (!data) {
    return fail(400, "invalid_skin", "Skins must be a 64x64 PNG image up to 128 KB.");
  }
  const rawModel = body.model === undefined ? "classic" : String(body.model).toLowerCase();
  if (rawModel !== "classic" && rawModel !== "wide" && rawModel !== "slim") {
    return fail(400, "invalid_skin_model", "Skin model must be classic or slim.");
  }
  const model = skinModel(rawModel);
  const now = Date.now();
  await env.DB.prepare(
    `UPDATE accounts
     SET skin_png = ?, skin_model = ?, skin_updated_at = ?, updated_at = ?
     WHERE id = ?`,
  )
    .bind(data, model, now, now, auth.account.id)
    .run();
  return json({
    ok: true,
    username: auth.account.username,
    minecraftName: auth.account.minecraft_name || auth.account.username,
    skinModel: model,
    skinUpdatedAt: now,
  });
}

async function handleRemoveSkin(env, auth) {
  const now = Date.now();
  await env.DB.prepare(
    `UPDATE accounts
     SET skin_png = NULL, skin_model = 'classic', skin_updated_at = 0, updated_at = ?
     WHERE id = ?`,
  )
    .bind(now, auth.account.id)
    .run();
  return json({
    ok: true,
    username: auth.account.username,
    minecraftName: auth.account.minecraft_name || auth.account.username,
    skinModel: "classic",
    skinUpdatedAt: 0,
  });
}

async function handlePublicSkin(env, rawName) {
  let name = "";
  try {
    name = decodeURIComponent(rawName).replace(/\.png$/i, "");
  } catch {
    return fail(404, "not_found", "No such skin.");
  }
  if (!USERNAME_RE.test(name)) return fail(404, "skin_not_found", "No custom skin is set for that player.");
  const lower = name.toLowerCase();
  const row = await env.DB.prepare(
    `SELECT username, minecraft_name, skin_png, skin_model, skin_updated_at
     FROM accounts
     WHERE username_lower = ?1 OR minecraft_name_lower = ?1
     LIMIT 1`,
  )
    .bind(lower)
    .first();
  if (!row || !row.skin_png) return fail(404, "skin_not_found", "No custom skin is set for that player.");
  return json({
    ok: true,
    username: row.username,
    minecraftName: row.minecraft_name || row.username,
    model: skinModel(row.skin_model),
    updatedAt: Math.max(0, Math.floor(Number(row.skin_updated_at) || 0)),
    data: row.skin_png,
  });
}

async function handleUpdateCape(request, env, auth) {
  const body = await readBody(request, MAX_SKIN_BODY_BYTES);
  if (!body) return fail(400, "bad_request", "Invalid or oversized cape upload.");
  const data = validCapePng(body.data ?? body.png);
  if (!data) {
    return fail(400, "invalid_cape", "Capes must be a 64x32 PNG image up to 128 KB.");
  }
  const now = Date.now();
  await env.DB.prepare(
    `UPDATE accounts
     SET cape_png = ?, cape_updated_at = ?, updated_at = ?
     WHERE id = ?`,
  )
    .bind(data, now, now, auth.account.id)
    .run();
  return json({
    ok: true,
    username: auth.account.username,
    minecraftName: auth.account.minecraft_name || auth.account.username,
    capeUpdatedAt: now,
  });
}

async function handleRemoveCape(env, auth) {
  const now = Date.now();
  await env.DB.prepare(
    `UPDATE accounts
     SET cape_png = NULL, cape_updated_at = 0, updated_at = ?
     WHERE id = ?`,
  )
    .bind(now, auth.account.id)
    .run();
  return json({
    ok: true,
    username: auth.account.username,
    minecraftName: auth.account.minecraft_name || auth.account.username,
    capeUpdatedAt: 0,
  });
}

async function handlePublicCape(env, rawName) {
  let name = "";
  try {
    name = decodeURIComponent(rawName).replace(/\.png$/i, "");
  } catch {
    return fail(404, "not_found", "No such cape.");
  }
  if (!USERNAME_RE.test(name)) return fail(404, "cape_not_found", "No custom cape is set for that player.");
  const lower = name.toLowerCase();
  const row = await env.DB.prepare(
    `SELECT username, minecraft_name, cape_png, cape_updated_at
     FROM accounts
     WHERE username_lower = ?1 OR minecraft_name_lower = ?1
     LIMIT 1`,
  )
    .bind(lower)
    .first();
  if (!row || !row.cape_png) return fail(404, "cape_not_found", "No custom cape is set for that player.");
  return json({
    ok: true,
    username: row.username,
    minecraftName: row.minecraft_name || row.username,
    updatedAt: Math.max(0, Math.floor(Number(row.cape_updated_at) || 0)),
    data: row.cape_png,
  });
}

                                   

async function resolveAccount(env, name) {
  if (typeof name !== "string" || !name.trim()) return null;
  return env.DB.prepare("SELECT id, username, username_lower, last_seen, world FROM accounts WHERE username_lower = ?")
    .bind(name.trim().toLowerCase())
    .first();
}

async function friendship(env, meId, otherId) {
  const [a, b] = [meId, otherId].sort();
  return env.DB.prepare("SELECT a, b, status, requested_by FROM friends WHERE a = ? AND b = ?")
    .bind(a, b)
    .first();
}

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

async function friendsPayload(env, me) {
  const rows = await env.DB.prepare(
    `SELECT f.status, f.requested_by, o.id, o.username, o.minecraft_name,
            o.last_seen, o.world, o.skin_model, o.skin_updated_at, o.cape_updated_at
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
      const online = now - (row.last_seen || 0) <= ONLINE_WINDOW_MS;
      const skin = skinPayload(row);
      friends.push({
        name: row.username,
        minecraftName: row.minecraft_name || row.username,
        online,
        host: online && row.world ? row.world : null,
        skinModel: skin.skinModel,
        skinUpdatedAt: skin.skinUpdatedAt,
        capeUpdatedAt: Math.max(0, Math.floor(Number(row.cape_updated_at) || 0)),
      });
    } else if (row.requested_by === me.id) {
      outgoing.push(row.username);
    } else {
      incoming.push(row.username);
    }
  }
  return { friends, incoming, outgoing };
}

async function handleFriendAdd(request, env, auth) {
  const body = await readBody(request);
  if (!body) return fail(400, "bad_request", "Invalid request body.");
  const target = await resolveAccount(env, body.name ?? body.username);
  if (!target) return fail(404, "not_found", "No such user.");
  if (target.id === auth.account.id) return fail(400, "self", "You can't add yourself.");
  const row = await friendship(env, auth.account.id, target.id);
  if (row) {
    if (row.status === "accepted") return fail(409, "already_friends", "Already friends.");
    if (row.requested_by === auth.account.id) return json({ status: "requested" });
    await env.DB.prepare("UPDATE friends SET status = 'accepted', accepted_at = ? WHERE a = ? AND b = ?")
      .bind(Date.now(), row.a, row.b)
      .run();
    return json({ status: "friends" });
  }
  const [a, b] = [auth.account.id, target.id].sort();
  await env.DB.prepare(
    "INSERT INTO friends (a, b, status, requested_by, created_at) VALUES (?, ?, 'pending', ?, ?)",
  )
    .bind(a, b, auth.account.id, Date.now())
    .run();
  return json({ status: "requested" });
}

async function handleFriendAccept(request, env, auth) {
  const body = await readBody(request);
  if (!body) return fail(400, "bad_request", "Invalid request body.");
  const target = await resolveAccount(env, body.name ?? body.username);
  if (!target) return fail(404, "not_found", "No such user.");
  const row = await friendship(env, auth.account.id, target.id);
  if (!row || row.status !== "pending" || row.requested_by === auth.account.id) {
    return fail(404, "not_found", "No request from that user.");
  }
  await env.DB.prepare("UPDATE friends SET status = 'accepted', accepted_at = ? WHERE a = ? AND b = ?")
    .bind(Date.now(), row.a, row.b)
    .run();
  return json({ status: "friends" });
}

async function handleFriendRemove(request, env, auth) {
  const body = await readBody(request);
  if (!body) return fail(400, "bad_request", "Invalid request body.");
  const target = await resolveAccount(env, body.name ?? body.username);
  if (!target) return fail(404, "not_found", "No such user.");
  const [a, b] = [auth.account.id, target.id].sort();
  await env.DB.prepare("DELETE FROM friends WHERE a = ? AND b = ?").bind(a, b).run();
  return json({ ok: true });
}

                                    

async function pruneMessages(env) {
  await env.DB.prepare("DELETE FROM messages WHERE created_at < ?")
    .bind(Date.now() - MESSAGE_RETENTION_MS)
    .run();
}

async function queueModInbox(env, senderName, recipientId, text, now) {
  await env.DB.prepare(
    "INSERT INTO mod_inbox (recipient_id, sender_name, text, ts) VALUES (?, ?, ?, ?)",
  )
    .bind(recipientId, senderName, String(text).slice(0, MAX_LEGACY_TEXT_CHARS), now)
    .run();
  await env.DB.prepare(
    `DELETE FROM mod_inbox
     WHERE recipient_id = ?1 AND id NOT IN (
       SELECT id FROM mod_inbox WHERE recipient_id = ?1 ORDER BY id DESC LIMIT 200
     )`,
  )
    .bind(recipientId)
    .run();
}

async function handleMessageSend(request, env, auth) {
  const body = await readBody(request, MAX_MESSAGE_BODY_BYTES);
  if (!body) return fail(400, "bad_request", "Invalid or oversized message.");
  const target = await resolveAccount(env, body.to);
  if (!target) return fail(404, "not_found", "No such user.");
  if (!(await areFriends(env, auth.account.id, target.id))) {
    return fail(403, "not_friends", "You can only message friends.");
  }

  const now = Date.now();
  let kind;
  let text;
  let durationMs = 0;

  if (body.kind !== undefined) {
    kind = body.kind === "text" || body.kind === "voice" ? body.kind : null;
    if (!kind) return fail(400, "invalid_kind", "Messages are either text or voice notes.");
    if (kind === "text") {
      const raw = body.body ?? body.text;
      if (typeof raw !== "string") return fail(400, "invalid_message", "Missing text.");
      text = raw.trim();
      if (!text || [...text].length > MAX_TEXT_CHARS) {
        return fail(400, "invalid_message", `Text messages must be 1-${MAX_TEXT_CHARS} characters.`);
      }
      if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text)) {
        return fail(400, "invalid_message", "That message contains unsupported control characters.");
      }
    } else {
      if (typeof body.body !== "string") return fail(400, "invalid_voice", "Missing voice data.");
      const duration = Number(body.durationMs);
      durationMs = Number.isFinite(duration) ? Math.max(0, Math.trunc(duration)) : 0;
      if (durationMs <= 0 || durationMs > MAX_VOICE_MS) {
        return fail(400, "invalid_voice", "Voice messages can be up to 2 minutes long.");
      }
      text = body.body.replace(/\s+/g, "");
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
  } else {
                                            
    const raw = typeof body.text === "string" ? body.text.trim() : "";
    if (!raw) return fail(400, "invalid_message", raw ? "Empty message." : "Missing text.");
    kind = "text";
    text = raw.slice(0, MAX_LEGACY_TEXT_CHARS);
  }

  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO messages (id, sender_id, recipient_id, kind, body, duration_ms, created_at, read_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`,
  )
    .bind(id, auth.account.id, target.id, kind, text, durationMs, now)
    .run();
  if (kind === "text") {
    await queueModInbox(env, auth.account.username, target.id, text, now);
  }
  await env.DB.prepare("UPDATE accounts SET last_seen = ? WHERE id = ?").bind(now, auth.account.id).run();
  if (Math.random() < 0.05) await pruneMessages(env);
  return json({
    ok: true,
    message: {
      id,
      from: auth.account.username,
      to: target.username,
      kind,
      body: text,
      durationMs,
      createdAt: now,
      read: false,
    },
  });
}

                                         
async function handleModInbox(env, auth) {
  const rows = await env.DB.prepare(
    "SELECT id, sender_name, text, ts FROM mod_inbox WHERE recipient_id = ? ORDER BY id ASC LIMIT 500",
  )
    .bind(auth.account.id)
    .all();
  const messages = rows.results || [];
  if (messages.length) {
    const lastId = messages[messages.length - 1].id;
    await env.DB.prepare("DELETE FROM mod_inbox WHERE recipient_id = ? AND id <= ?")
      .bind(auth.account.id, lastId)
      .run();
  }
  return json({
    messages: messages.map((m) => ({ id: m.id, from: m.sender_name, text: m.text, ts: m.ts })),
  });
}

async function handleMessagesHistory(request, env, auth) {
  const url = new URL(request.url);
  const withName = url.searchParams.get("with") || "";
  if (!withName.trim()) return fail(400, "bad_request", "Missing friend name.");
  const target = await resolveAccount(env, withName);
  if (!target) return fail(404, "not_found", "No such user.");
  if (!(await areFriends(env, auth.account.id, target.id))) {
    return fail(403, "not_friends", "You can only message friends.");
  }
  const parsedAfter = Number(url.searchParams.get("after") || 0);
  const after = Number.isFinite(parsedAfter) ? parsedAfter : 0;
  const rows = await env.DB.prepare(
    `SELECT m.id, m.kind, m.body, m.duration_ms, m.created_at, m.read_at,
            s.username AS sender_name, r.username AS recipient_name
     FROM messages m
     JOIN accounts s ON s.id = m.sender_id
     JOIN accounts r ON r.id = m.recipient_id
     WHERE ((m.sender_id = ?1 AND m.recipient_id = ?2) OR (m.sender_id = ?2 AND m.recipient_id = ?1))
       AND m.created_at > ?3
     ORDER BY m.created_at DESC, m.id DESC
     LIMIT 200`,
  )
    .bind(auth.account.id, target.id, after)
    .all();
  const list = (rows.results || []).slice().reverse().map((row) => ({
    id: row.id,
    from: row.sender_name,
    to: row.recipient_name,
    kind: row.kind,
    body: row.body,
    durationMs: row.duration_ms || 0,
    createdAt: row.created_at,
    read: row.read_at !== null && row.read_at !== undefined,
  }));
  return json({ messages: list });
}

async function handleMessagesUnread(env, auth) {
  const rows = await env.DB.prepare(
    `SELECT s.username AS sender, COUNT(*) AS count
     FROM messages m JOIN accounts s ON s.id = m.sender_id
     WHERE m.recipient_id = ? AND m.read_at IS NULL
     GROUP BY m.sender_id, s.username`,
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
  const target = await resolveAccount(env, body.with ?? body.name);
  if (!target) return fail(404, "not_found", "No such user.");
  if (!(await areFriends(env, auth.account.id, target.id))) {
    return fail(403, "not_friends", "You can only read messages from friends.");
  }
  await env.DB.prepare(
    "UPDATE messages SET read_at = ? WHERE recipient_id = ? AND sender_id = ? AND read_at IS NULL",
  )
    .bind(Date.now(), auth.account.id, target.id)
    .run();
  return json({ ok: true });
}

                                            

async function handleHost(request, env, auth) {
  const body = await readBody(request);
  if (!body) return fail(400, "bad_request", "Invalid request body.");
  let address;
  if (body.address) {
    address = String(body.address);
    if (!validHostAddress(address)) return fail(400, "bad_address", "Bad address.");
  } else {
    const port = Number(body.port);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) {
      return fail(400, "bad_port", "Bad port.");
    }
    address = hostFor(clientIp(request), port);
  }
  const now = Date.now();
  await env.DB.prepare("UPDATE accounts SET world = ?, last_seen = ? WHERE id = ?")
    .bind(address, now, auth.account.id)
    .run();
  return json({ address });
}

async function handleUnhost(env, auth) {
  await env.DB.prepare("UPDATE accounts SET world = NULL WHERE id = ?").bind(auth.account.id).run();
  return json({ ok: true });
}

                                          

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
      "Google sign-in is not configured on this backend. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, then deploy again.",
    );
  }
  const code = typeof body.code === "string" ? body.code.trim() : "";
  const redirectUri = typeof body.redirectUri === "string" ? body.redirectUri.trim() : "";
  if (!code || !/^http:\/\/(127\.0\.0\.1|localhost):\d{1,5}(\/[^\s#]*)?$/.test(redirectUri)) {
    return fail(400, "bad_request", "Invalid Google sign-in request.");
  }
  let desired = null;
  if (body.username !== undefined && body.username !== null && body.username !== "") {
    desired = normalizeUsername(body.username);
    if (!desired) {
      return fail(400, "invalid_username", "Username must be 3-16 letters, digits or underscores.");
    }
  }

  const form = new URLSearchParams({
    code,
    client_id: env.GOOGLE_CLIENT_ID,
    client_secret: env.GOOGLE_CLIENT_SECRET,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
  });
  let tokenResponse;
  try {
    tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
  } catch {
    return fail(502, "google_failed", "Google sign-in could not be completed. Try again.");
  }
  const tokens = await tokenResponse.json().catch(() => ({}));
  if (!tokenResponse.ok || typeof tokens.id_token !== "string") {
    return fail(401, "google_failed", "Google sign-in could not be completed. Try again.");
  }
  let infoResponse;
  try {
    infoResponse = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tokens.id_token)}`,
    );
  } catch {
    return fail(502, "google_failed", "Google sign-in could not be completed. Try again.");
  }
  const info = await infoResponse.json().catch(() => ({}));
  const issuer = info.iss;
  if (
    !infoResponse.ok ||
    info.aud !== env.GOOGLE_CLIENT_ID ||
    (issuer !== "https://accounts.google.com" && issuer !== "accounts.google.com") ||
    (info.email_verified !== true && info.email_verified !== "true") ||
    typeof info.sub !== "string" ||
    !info.sub ||
    typeof info.email !== "string" ||
    !info.email
  ) {
    return fail(401, "google_failed", "Google returned an account that could not be verified.");
  }

  const now = Date.now();
  let account = await env.DB.prepare(
    `SELECT id, username, username_lower, minecraft_name, created_at, auth_provider, email,
            skin_model, skin_updated_at, cape_updated_at
     FROM accounts WHERE google_sub = ?`,
  )
    .bind(info.sub)
    .first();
  if (account) {
    if (desired && desired.toLowerCase() !== account.username_lower) {
      return fail(
        409,
        "google_account_exists",
        `This Google account is already linked to ${account.username}.`,
      );
    }
  } else {
    const email = typeof info.email === "string" ? info.email : "";
    let candidate;
    if (desired) {
      if (await nameClaimed(env, desired.toLowerCase())) {
        return fail(
          409,
          "username_taken",
          "That name is already used by another Mono user. Sign in with the Google account linked to it, or let Mono pick a username.",
        );
      }
      candidate = desired;
    } else {
      const base = deriveUsername(email);
      candidate = base;
      for (let attempt = 0; attempt < 50; attempt++) {
        if (!(await nameClaimed(env, candidate.toLowerCase()))) break;
        const suffix = String(Math.floor(Math.random() * 9000) + 1000);
        candidate = `${base.slice(0, Math.max(1, 16 - suffix.length))}${suffix}`;
      }
    }
    const id = crypto.randomUUID();
    try {
      await env.DB.prepare(
        `INSERT INTO accounts
           (id, username, username_lower, created_at, updated_at, last_seen, world,
            google_sub, auth_provider, email, minecraft_name, minecraft_name_lower)
         VALUES (?, ?, ?, ?, ?, ?, NULL, ?, 'google', ?, ?, ?)`,
      )
        .bind(
          id,
          candidate,
          candidate.toLowerCase(),
          now,
          now,
          now,
          info.sub,
          email,
          candidate,
          candidate.toLowerCase(),
        )
        .run();
      account = {
        id,
        username: candidate,
        username_lower: candidate.toLowerCase(),
        minecraft_name: candidate,
        created_at: now,
        auth_provider: "google",
        email,
        skin_model: "classic",
        skin_updated_at: 0,
        cape_updated_at: 0,
      };
    } catch (e) {
      if (desired && String(e).includes("UNIQUE")) {
        return fail(
          409,
          "username_taken",
          "That name is already used by another Mono user. Sign in with the Google account linked to it, or let Mono pick a username.",
        );
      }
      account = await env.DB.prepare(
        `SELECT id, username, username_lower, minecraft_name, created_at, auth_provider, email,
                skin_model, skin_updated_at, cape_updated_at
         FROM accounts WHERE google_sub = ?`,
      )
        .bind(info.sub)
        .first();
      if (!account) throw e;
    }
  }
  await env.DB.prepare("UPDATE accounts SET last_seen = ? WHERE id = ?").bind(now, account.id).run();
  const token = await createSession(env, account.id);
  const skin = skinPayload(account);
  return json({
    token,
    username: account.username,
    minecraftName: account.minecraft_name || account.username,
    email: account.email || (typeof info.email === "string" ? info.email : ""),
    skinModel: skin.skinModel,
    skinUpdatedAt: skin.skinUpdatedAt,
    capeUpdatedAt: Math.max(0, Math.floor(Number(account.cape_updated_at) || 0)),
  });
}

async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method.toUpperCase();
  if (method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders() });
  if (method === "GET" && (path === "/" || path === "/health")) {
    return new Response("FriendsMod backend is running.\n", {
      status: 200,
      headers: { "content-type": "text/plain; charset=utf-8", ...corsHeaders() },
    });
  }
  if (method === "GET" && path === "/config") return handleConfig(env);
  if (method === "GET" && path.startsWith("/skins/")) {
    return handlePublicSkin(env, path.slice("/skins/".length));
  }
  if (method === "GET" && path.startsWith("/capes/")) {
    return handlePublicCape(env, path.slice("/capes/".length));
  }

  const key = `${method} ${path}`;
  if (key === "POST /register" || key === "POST /login" || key === "POST /password") {
    return fail(410, "password_disabled", "Password sign-in has been removed. Continue with Google instead.");
  }
  if (key === "POST /auth/google/exchange") return handleGoogleExchange(request, env);

  const authedRoutes = new Set([
    "POST /logout",
    "GET /me",
    "POST /me/minecraft",
    "POST /me/skin",
    "DELETE /me/skin",
    "POST /me/cape",
    "DELETE /me/cape",
    "GET /friends",
    "POST /friends/add",
    "POST /friends/accept",
    "POST /friends/remove",
    "POST /messages",
    "GET /messages",
    "GET /messages/history",
    "GET /messages/unread",
    "POST /messages/read",
    "POST /host",
    "DELETE /host",
  ]);
  if (!authedRoutes.has(key)) return fail(404, "not_found", "Not found.");
  const auth = await authenticate(request, env);
  if (!auth) return fail(401, "unauthorized", "Sign in again.");

  switch (key) {
    case "POST /logout":
      return handleLogout(env, auth);
    case "GET /me":
      return handleMe(env, auth);
    case "POST /me/minecraft":
      return handleUpdateMinecraftName(request, env, auth);
    case "POST /me/skin":
      return handleUpdateSkin(request, env, auth);
    case "DELETE /me/skin":
      return handleRemoveSkin(env, auth);
    case "POST /me/cape":
      return handleUpdateCape(request, env, auth);
    case "DELETE /me/cape":
      return handleRemoveCape(env, auth);
    case "GET /friends":
      return json(await friendsPayload(env, auth.account));
    case "POST /friends/add":
      return handleFriendAdd(request, env, auth);
    case "POST /friends/accept":
      return handleFriendAccept(request, env, auth);
    case "POST /friends/remove":
      return handleFriendRemove(request, env, auth);
    case "GET /messages":
      return handleModInbox(env, auth);
    case "POST /messages":
      return handleMessageSend(request, env, auth);
    case "GET /messages/history":
      return handleMessagesHistory(request, env, auth);
    case "GET /messages/unread":
      return handleMessagesUnread(env, auth);
    case "POST /messages/read":
      return handleMessagesRead(request, env, auth);
    case "POST /host":
      return handleHost(request, env, auth);
    case "DELETE /host":
      return handleUnhost(env, auth);
    default:
      return fail(404, "not_found", "Not found.");
  }
}

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch (e) {
      console.error("FriendsMod backend error", e);
      return fail(500, "server_error", "The backend hit an unexpected error. Try again in a moment.");
    }
  },
};

export {
  deriveUsername,
  md5Bytes,
  normalizeUsername,
  offlineUuid,
  validHostAddress,
};
