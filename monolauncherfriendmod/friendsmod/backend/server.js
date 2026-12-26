'use strict';
                                                                         
                                            
                                                                                
                                                               
  
                                                                        
                                                                       
  
                                                   
                                                                                                    
                                       
                                                                                                                                              
                                                                             
                                                                                                      
                                                                                         
                                                                                      
                                                                               
                                                                               
                                                                         
  
                                                                              
                                                                             
                              
  
                                                                                                                                        
                                                            
                                                                                     
                                                                              
                                                                                 
                                                                               
                                                              
                                                     
                                             
                              
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 8080;
const DB_FILE = process.env.DB_FILE || path.join(__dirname, 'data.json');
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const GOOGLE_OAUTH_BASE = (process.env.GOOGLE_OAUTH_BASE || 'https://oauth2.googleapis.com').replace(/\/+$/, '');
const ONLINE_MS = 15000;                                                                  
const MAX_TEXT_CHARS = 4000;
const MAX_LEGACY_TEXT_CHARS = 256;
const MAX_VOICE_BYTES = 1200000;
const MAX_VOICE_MS = 120000;
const MAX_MESSAGE_BODY_BYTES = 2600000;
const MAX_BODY_BYTES = 16384;
const MAX_SKIN_BODY_BYTES = 400 * 1024;
const MAX_SKIN_PNG_BYTES = 128 * 1024;
const MESSAGE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const ADDRESS_RE = /^[A-Za-z0-9.\-]{1,100}(:\d{1,5})?$/;
const NAME_RE = /^[A-Za-z0-9_]{3,16}$/;

let db = { users: {}, tokens: {}, inbox: {}, messages: [], nextMsgId: 1 };
try {
  const loaded = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  if (loaded && typeof loaded === 'object') db = Object.assign(db, loaded);
} catch {                }
if (!db.users || typeof db.users !== 'object') db.users = {};
if (!db.tokens || typeof db.tokens !== 'object') db.tokens = {};
if (!db.inbox || typeof db.inbox !== 'object') db.inbox = {};
if (!Array.isArray(db.messages)) db.messages = [];
if (!Number.isInteger(db.nextMsgId)) db.nextMsgId = 1;
for (const [k, u] of Object.entries(db.users)) {
                                                                          
  delete u.salt;
  delete u.hash;
  if (!Array.isArray(u.friends)) u.friends = [];
  if (!Array.isArray(u.incoming)) u.incoming = [];
  if (!Array.isArray(u.outgoing)) u.outgoing = [];
  if (u.host === undefined) u.host = null;
  if (!u.googleSub) {
                                                             
    delete db.users[k];
    continue;
  }
                                                                            
  if (typeof u.minecraftName !== 'string' || !NAME_RE.test(u.minecraftName)) {
    u.minecraftName = u.name;
  }
  if (u.skinModel !== 'slim' && u.skinModel !== 'classic') u.skinModel = 'classic';
  if (typeof u.skinPng !== 'string' || !validSkinPng(u.skinPng)) {
    u.skinPng = null;
    u.skinModel = 'classic';
    u.skinUpdatedAt = 0;
  }
  if (!Number.isFinite(u.skinUpdatedAt) || u.skinUpdatedAt < 0) u.skinUpdatedAt = 0;
  if (typeof u.capePng !== 'string' || !validCapePng(u.capePng)) {
    u.capePng = null;
    u.capeUpdatedAt = 0;
  }
  if (!Number.isFinite(u.capeUpdatedAt) || u.capeUpdatedAt < 0) u.capeUpdatedAt = 0;
  u.provider = 'google';
}
                                                    
for (const [hash, owner] of Object.entries(db.tokens)) {
  if (!db.users[owner]) delete db.tokens[hash];
}

function save() {
  try {
    const dir = path.dirname(DB_FILE);
    if (dir) fs.mkdirSync(dir, { recursive: true });
    const tmp = DB_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, DB_FILE);
  } catch (e) {
    console.error('Could not save FriendsMod data:', e.message);
  }
}

class HttpError extends Error { constructor(code, msg) { super(msg); this.code = code; } }

const key = n => String(n).toLowerCase();
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
function clientIp(req) {
  let ip = (TRUST_PROXY && req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '';
  return ip.replace(/^::ffff:/, '');
}

function hostFor(ip, port) {
  return ip.includes(':') ? '[' + ip + ']:' + port : ip + ':' + port;
}

function tokenFrom(req) {
  const h = req.headers['authorization'] || '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : '';
}

function newToken(userKey) {
  const t = crypto.randomBytes(32).toString('hex');
  db.tokens[sha(t)] = userKey;
  save();
  return t;
}

function authed(req) {
  const t = tokenFrom(req);
  const k = t && db.tokens[sha(t)];
  const u = k && db.users[k];
  if (!u) throw new HttpError(401, 'Not logged in');
  u.lastSeen = Date.now();
  return u;
}

const isOnline = u => Date.now() - (u.lastSeen || 0) < ONLINE_MS;
const need = (v, what) => { if (typeof v !== 'string' || !v) throw new HttpError(400, 'Missing ' + what); return v; };
const target = name => {
  const t = db.users[key(need(name, 'name'))];
  if (!t) throw new HttpError(404, 'No such user');
  return t;
};
const remove = (arr, v) => { const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); };
const add = (arr, v) => { if (!arr.includes(v)) arr.push(v); };
const userName = k => db.users[k] ? db.users[k].name : k;

function pruneMessages() {
  const cutoff = Date.now() - MESSAGE_RETENTION_MS;
  const before = db.messages.length;
  if (before && db.messages[0].createdAt < cutoff) {
    db.messages = db.messages.filter(m => m.createdAt >= cutoff);
    if (db.messages.length !== before) save();
  }
}

function messageView(m) {
  return {
    id: m.id,
    from: userName(m.from),
    to: userName(m.to),
    kind: m.kind,
    body: m.body,
    durationMs: m.durationMs || 0,
    createdAt: m.createdAt,
    read: m.readAt != null,
  };
}

function requireFriend(me, other) {
  if (!me.friends.includes(key(other.name))) throw new HttpError(403, 'You can only message friends');
}

function deliverInbox(me, other, text, now) {
  const q = db.inbox[key(other.name)] || (db.inbox[key(other.name)] = []);
  q.push({
    id: db.nextMsgId++,
    from: me.name,
    text: text.slice(0, MAX_LEGACY_TEXT_CHARS),
    ts: now,
  });
  if (q.length > 200) q.splice(0, q.length - 200);
}

function googleConfig() {
  const id = process.env.GOOGLE_CLIENT_ID || '';
  const secret = process.env.GOOGLE_CLIENT_SECRET || '';
  return { googleClientId: id, googleEnabled: Boolean(id && secret) };
}

function deriveUsername(email) {
  const local = (typeof email === 'string' ? email : '').split('@')[0] || 'player';
  const base = local.replace(/[^A-Za-z0-9_]/g, '').slice(0, 16) || 'player';
  const candidate = base.length >= 3 ? base : `player_${base}`.slice(0, 16);
  return NAME_RE.test(candidate) ? candidate : 'player';
}

                                                                           
function nameClaimed(name, exceptUser) {
  const k = key(name);
  if (db.users[k] && db.users[k] !== exceptUser) return true;
  return Object.values(db.users).some(
    u => u !== exceptUser && key(u.minecraftName || u.name) === k,
  );
}

function skinModel(value) {
  return value === 'slim' ? 'slim' : 'classic';
}

function skinPayload(u) {
  return {
    skinModel: skinModel(u.skinModel),
    skinUpdatedAt: Math.max(0, Math.floor(Number(u.skinUpdatedAt) || 0)),
  };
}

                                                                                  
function validPng(value, width, height) {
  if (typeof value !== 'string') return null;
  const data = value.trim();
  if (!data || data.length > Math.ceil(MAX_SKIN_PNG_BYTES / 3) * 4 + 4) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data) || data.length % 4 !== 0) return null;
  let bytes;
  try {
    bytes = Buffer.from(data, 'base64');
  } catch {
    return null;
  }
  if (bytes.length < 24 || bytes.length > MAX_SKIN_PNG_BYTES) return null;
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < signature.length; i++) if (bytes[i] !== signature[i]) return null;
  if (bytes.subarray(12, 16).toString('latin1') !== 'IHDR') return null;
  return bytes.readUInt32BE(16) === width && bytes.readUInt32BE(20) === height ? data : null;
}

                                                                                              
function validSkinPng(value) {
  return validPng(value, 64, 64);
}

                                                                 
function validCapePng(value) {
  return validPng(value, 64, 32);
}

function publicUserSkin(name) {
  const k = key(name);
  return Object.values(db.users).find(
    u => key(u.name) === k || key(u.minecraftName || u.name) === k,
  ) || null;
}

const routes = {
  'GET /config': () => googleConfig(),

  'GET /me': (req) => {
    const me = authed(req);
    return {
      username: me.name,
      minecraftName: me.minecraftName || me.name,
      email: typeof me.email === 'string' ? me.email : '',
      provider: 'google',
      online: true,
      hosting: Boolean(me.host),
      address: me.host || null,
      ...skinPayload(me),
      hasSkin: typeof me.skinPng === 'string' && me.skinPng.length > 0,
      capeUpdatedAt: Math.max(0, Math.floor(Number(me.capeUpdatedAt) || 0)),
      hasCape: typeof me.capePng === 'string' && me.capePng.length > 0,
    };
  },

                                                                            
  'POST /me/minecraft': (req, b) => {
    const me = authed(req);
    const raw = b.name ?? b.minecraftName;
    const name = typeof raw === 'string' ? raw.trim() : '';
    if (!NAME_RE.test(name)) {
      throw new HttpError(400, 'Minecraft names must be 3-16 letters, digits or underscores');
    }
    if (nameClaimed(name, me)) {
      throw new HttpError(409, 'That Minecraft name is already used by another Mono user');
    }
    me.minecraftName = name;
    save();
    return { ok: true, username: me.name, minecraftName: me.minecraftName };
  },

  'POST /me/skin': (req, b) => {
    const me = authed(req);
    const data = validSkinPng(b.data ?? b.png);
    if (!data) {
      throw new HttpError(400, 'Skins must be a 64x64 PNG image up to 128 KB.');
    }
    const rawModel = b.model === undefined ? 'classic' : String(b.model).toLowerCase();
    if (rawModel !== 'classic' && rawModel !== 'wide' && rawModel !== 'slim') {
      throw new HttpError(400, 'Skin model must be classic or slim.');
    }
    me.skinPng = data;
    me.skinModel = skinModel(rawModel);
    me.skinUpdatedAt = Date.now();
    save();
    return {
      ok: true,
      username: me.name,
      minecraftName: me.minecraftName || me.name,
      ...skinPayload(me),
    };
  },

  'DELETE /me/skin': (req) => {
    const me = authed(req);
    me.skinPng = null;
    me.skinModel = 'classic';
    me.skinUpdatedAt = 0;
    save();
    return {
      ok: true,
      username: me.name,
      minecraftName: me.minecraftName || me.name,
      ...skinPayload(me),
    };
  },

  'POST /me/cape': (req, b) => {
    const me = authed(req);
    const data = validCapePng(b.data ?? b.png);
    if (!data) {
      throw new HttpError(400, 'Capes must be a 64x32 PNG image up to 128 KB.');
    }
    me.capePng = data;
    me.capeUpdatedAt = Date.now();
    save();
    return {
      ok: true,
      username: me.name,
      minecraftName: me.minecraftName || me.name,
      capeUpdatedAt: me.capeUpdatedAt,
    };
  },

  'DELETE /me/cape': (req) => {
    const me = authed(req);
    me.capePng = null;
    me.capeUpdatedAt = 0;
    save();
    return {
      ok: true,
      username: me.name,
      minecraftName: me.minecraftName || me.name,
      capeUpdatedAt: 0,
    };
  },

  'POST /register': () => {
    throw new HttpError(410, 'Password sign-in has been removed. Continue with Google instead.');
  },
  'POST /login': () => {
    throw new HttpError(410, 'Password sign-in has been removed. Continue with Google instead.');
  },

  'POST /logout': (req) => {
    const t = tokenFrom(req);
    const tokenKey = t && sha(t);
    const userKey = tokenKey && db.tokens[tokenKey];
    if (tokenKey) delete db.tokens[tokenKey];
    const u = userKey && db.users[userKey];
    if (u) { u.host = null; u.lastSeen = 0; }
    save();
    return { ok: true };
  },

  'POST /password': () => {
    throw new HttpError(410, 'Password sign-in has been removed. Continue with Google instead.');
  },

  'GET /friends': (req) => {
    const me = authed(req);
    return {
      friends: me.friends.map(k => db.users[k]).filter(Boolean).map(f => {
        const on = isOnline(f);
        return {
          name: f.name,
          minecraftName: f.minecraftName || f.name,
          online: on,
          host: on ? f.host : null,
          ...skinPayload(f),
          capeUpdatedAt: Math.max(0, Math.floor(Number(f.capeUpdatedAt) || 0)),
        };
      }),
      incoming: me.incoming.map(userName),
      outgoing: me.outgoing.map(userName),
    };
  },

  'POST /friends/add': (req, b) => {
    const me = authed(req), t = target(b.name ?? b.username);
    const mk = key(me.name), tk = key(t.name);
    if (mk === tk) throw new HttpError(400, "You can't add yourself");
    if (me.friends.includes(tk)) throw new HttpError(409, 'Already friends');
    if (me.incoming.includes(tk)) {                                   
      remove(me.incoming, tk); remove(t.outgoing, mk);
      add(me.friends, tk); add(t.friends, mk); save();
      return { status: 'friends' };
    }
    if (!me.outgoing.includes(tk)) {
      add(me.outgoing, tk); add(t.incoming, mk); save();
    }
    return { status: 'requested' };
  },

  'POST /friends/accept': (req, b) => {
    const me = authed(req), t = target(b.name ?? b.username);
    const mk = key(me.name), tk = key(t.name);
    if (!me.incoming.includes(tk)) throw new HttpError(404, 'No request from that user');
    remove(me.incoming, tk); remove(t.outgoing, mk);
    add(me.friends, tk); add(t.friends, mk); save();
    return { status: 'friends' };
  },

  'POST /friends/remove': (req, b) => {
    const me = authed(req), t = target(b.name ?? b.username);
    const mk = key(me.name), tk = key(t.name);
    for (const [a, ak, bk] of [[me, mk, tk], [t, tk, mk]]) {
      remove(a.friends, bk); remove(a.incoming, bk); remove(a.outgoing, bk);
    }
    save();
    return { ok: true };
  },

  'POST /messages': (req, b) => {
    const me = authed(req), t = target(b.to);
    requireFriend(me, t);
    const now = Date.now();
    let kind, text, durationMs = 0;

    if (b.kind !== undefined) {
      kind = b.kind === 'text' || b.kind === 'voice' ? b.kind : null;
      if (!kind) throw new HttpError(400, 'Messages are either text or voice notes');
      if (kind === 'text') {
        if (typeof (b.body ?? b.text) !== 'string') throw new HttpError(400, 'Missing text');
        text = String(b.body ?? b.text).trim();
        if (!text || [...text].length > MAX_TEXT_CHARS) {
          throw new HttpError(400, `Text messages must be 1-${MAX_TEXT_CHARS} characters`);
        }
        if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text)) {
          throw new HttpError(400, 'That message contains unsupported control characters');
        }
      } else {
        if (typeof b.body !== 'string') throw new HttpError(400, 'Missing voice data');
        const duration = Number(b.durationMs);
        durationMs = Number.isFinite(duration) ? Math.max(0, Math.trunc(duration)) : 0;
        if (durationMs <= 0 || durationMs > MAX_VOICE_MS) {
          throw new HttpError(400, 'Voice messages can be up to 2 minutes long');
        }
        text = b.body.replace(/\s+/g, '');
        if (!text || !/^[A-Za-z0-9+/]+={0,2}$/.test(text) || text.length % 4 !== 0) {
          throw new HttpError(400, 'Voice message audio is not valid base64 data');
        }
        let bytes;
        try { bytes = Buffer.from(text, 'base64'); }
        catch { throw new HttpError(400, 'Voice message audio could not be decoded'); }
        if (!bytes.length || bytes.length > MAX_VOICE_BYTES) {
          throw new HttpError(413, 'Voice messages can be at most 1.2 MB (about 2 minutes)');
        }
      }
    } else {
                                                                                
                                                                   
      const raw = typeof b.text === 'string' ? b.text.trim() : '';
      if (!raw) throw new HttpError(400, raw ? 'Empty message' : 'Missing text');
      kind = 'text';
      text = raw.slice(0, MAX_LEGACY_TEXT_CHARS);
    }

    pruneMessages();
    const message = {
      id: crypto.randomUUID(),
      from: key(me.name),
      to: key(t.name),
      kind,
      body: text,
      durationMs,
      createdAt: now,
      readAt: null,
    };
    db.messages.push(message);
    if (kind === 'text') deliverInbox(me, t, text, now);
    save();
    return { ok: true, message: messageView(message) };
  },

                                                                                          
  'GET /messages': (req) => {
    const me = authed(req);
    const q = db.inbox[key(me.name)] || [];
    db.inbox[key(me.name)] = [];
    if (q.length) save();
    return { messages: q };
  },

  'GET /messages/history': (req) => {
    const me = authed(req);
    const url = new URL(req.url, 'http://localhost');
    const withName = url.searchParams.get('with') || '';
    if (!withName) throw new HttpError(400, 'Missing friend name');
    const t = target(withName);
    requireFriend(me, t);
    const parsedAfter = Number(url.searchParams.get('after') || 0);
    const after = Number.isFinite(parsedAfter) ? parsedAfter : 0;
    pruneMessages();
    const mk = key(me.name), tk = key(t.name);
    const list = db.messages.filter(m =>
      m.createdAt > after &&
      ((m.from === mk && m.to === tk) || (m.from === tk && m.to === mk))
    );
    list.sort((a, b) => a.createdAt - b.createdAt);
    return { messages: list.slice(-200).map(messageView) };
  },

  'GET /messages/unread': (req) => {
    const me = authed(req);
    pruneMessages();
    const mk = key(me.name);
    const counts = {};
    let total = 0;
    for (const m of db.messages) {
      if (m.to !== mk || m.readAt != null) continue;
      const from = userName(m.from);
      counts[from] = (counts[from] || 0) + 1;
      total++;
    }
    return { counts, total };
  },

  'POST /messages/read': (req, b) => {
    const me = authed(req), t = target(b.with ?? b.name);
    requireFriend(me, t);
    const mk = key(me.name), tk = key(t.name);
    const now = Date.now();
    let changed = false;
    for (const m of db.messages) {
      if (m.to === mk && m.from === tk && m.readAt == null) { m.readAt = now; changed = true; }
    }
    if (changed) save();
    return { ok: true };
  },

                                                                                        
  'POST /host': (req, b) => {
    const me = authed(req);
    let addr;
    if (b.address) {
      addr = String(b.address);
      if (!ADDRESS_RE.test(addr)) throw new HttpError(400, 'Bad address');
    } else {
      const port = Number(b.port);
      if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new HttpError(400, 'Bad port');
      addr = hostFor(clientIp(req), port);
    }
    me.host = addr; save();
    return { address: addr };
  },

  'DELETE /host': (req) => { const me = authed(req); me.host = null; save(); return { ok: true }; },

  'POST /auth/google/exchange': async (req, b) => {
    const config = googleConfig();
    if (!config.googleEnabled) {
      throw new HttpError(503, 'Google sign-in is not configured on this backend. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, then restart it.');
    }
    const code = typeof b.code === 'string' ? b.code.trim() : '';
    const redirectUri = typeof b.redirectUri === 'string' ? b.redirectUri.trim() : '';
    if (!code || !/^http:\/\/(127\.0\.0\.1|localhost):\d{1,5}(\/[^\s#]*)?$/.test(redirectUri)) {
      throw new HttpError(400, 'Invalid Google sign-in request');
    }
    let desired = null;
    if (b.username !== undefined && b.username !== null && b.username !== '') {
      if (typeof b.username !== 'string' || !NAME_RE.test(b.username.trim())) {
        throw new HttpError(400, 'Username must be 3-16 letters, digits or underscores');
      }
      desired = b.username.trim();
    }

    let tokenResponse, tokens;
    try {
      tokenResponse = await fetch(GOOGLE_OAUTH_BASE + '/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: config.googleClientId,
          client_secret: process.env.GOOGLE_CLIENT_SECRET,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }).toString(),
      });
      tokens = await tokenResponse.json().catch(() => ({}));
    } catch {
      throw new HttpError(502, 'Google sign-in could not be completed. Try again.');
    }
    if (!tokenResponse.ok || typeof tokens.id_token !== 'string') {
      throw new HttpError(401, 'Google sign-in could not be completed. Try again.');
    }
    let infoResponse, info;
    try {
      infoResponse = await fetch(GOOGLE_OAUTH_BASE + '/tokeninfo?id_token=' + encodeURIComponent(tokens.id_token));
      info = await infoResponse.json().catch(() => ({}));
    } catch {
      throw new HttpError(502, 'Google sign-in could not be completed. Try again.');
    }
    const issuer = info.iss;
    if (!infoResponse.ok || info.aud !== config.googleClientId ||
        (issuer !== 'https://accounts.google.com' && issuer !== 'accounts.google.com') ||
        (info.email_verified !== true && info.email_verified !== 'true') ||
        typeof info.sub !== 'string' || !info.sub ||
        typeof info.email !== 'string' || !info.email) {
      throw new HttpError(401, 'Google returned an account that could not be verified');
    }

    let u = Object.values(db.users).find(x => x.googleSub === info.sub);
    if (u) {
      if (desired && desired.toLowerCase() !== key(u.name)) {
        throw new HttpError(409, `This Google account is already linked to ${u.name}`);
      }
    } else {
      const email = typeof info.email === 'string' ? info.email : '';
      let candidate;
      if (desired) {
        if (nameClaimed(desired, null)) {
          throw new HttpError(409, 'That name is already used by another Mono user. Sign in with the Google account linked to it, or let Mono pick a username.');
        }
        candidate = desired;
      } else {
        const base = deriveUsername(email);
        candidate = base;
        if (nameClaimed(candidate, null)) {
          let found = false;
          let n = 1000 + Math.floor(Math.random() * 9000);
          for (let attempt = 0; attempt < 50; attempt++) {
            const suffix = String(n++);
            const next = `${base.slice(0, 16 - suffix.length)}${suffix}`;
            if (NAME_RE.test(next) && !nameClaimed(next, null)) { candidate = next; found = true; break; }
          }
          if (!found) throw new HttpError(500, 'Could not allocate a username, try again');
        }
      }
      u = {
        name: candidate, minecraftName: candidate, friends: [], incoming: [], outgoing: [],
        host: null, lastSeen: Date.now(), provider: 'google', googleSub: info.sub, email,
        skinPng: null, skinModel: 'classic', skinUpdatedAt: 0,
        capePng: null, capeUpdatedAt: 0,
      };
      db.users[key(candidate)] = u;
    }
    u.lastSeen = Date.now();
    save();
    return {
      token: newToken(key(u.name)),
      username: u.name,
      minecraftName: u.minecraftName || u.name,
      email: typeof u.email === 'string' ? u.email : '',
      provider: 'google',
      ...skinPayload(u),
      capeUpdatedAt: Math.max(0, Math.floor(Number(u.capeUpdatedAt) || 0)),
    };
  },
};

function readBody(req, limit = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > limit) {
        tooLarge = true;
        chunks.length = 0;
      } else if (!tooLarge) {
        chunks.push(c);
      }
    });
    req.on('end', () => {
      if (tooLarge) return reject(new HttpError(413, 'Body too large'));
      if (!chunks.length) return resolve({});
      try {
        const o = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(o && typeof o === 'object' && !Array.isArray(o) ? o : {});
      } catch { reject(new HttpError(400, 'Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, content-type',
  };
  const send = (code, obj) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors });
    res.end(JSON.stringify(obj));
  };
  try {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, cors);
      res.end();
      return;
    }
    const pathname = req.url.split('?')[0].replace(/\/+$/, '') || '/';
    if (req.method === 'GET' && pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', ...cors });
      res.end('FriendsMod backend is running.\n');
      return;
    }
    if (req.method === 'GET' && pathname.startsWith('/skins/')) {
      let name = '';
      try {
        name = decodeURIComponent(pathname.slice('/skins/'.length)).replace(/\.png$/i, '');
      } catch {                                             }
      if (!NAME_RE.test(name)) throw new HttpError(404, 'No custom skin is set for that player.');
      const u = publicUserSkin(name);
      if (!u || !u.skinPng) throw new HttpError(404, 'No custom skin is set for that player.');
      send(200, {
        ok: true,
        username: u.name,
        minecraftName: u.minecraftName || u.name,
        model: skinModel(u.skinModel),
        updatedAt: Math.max(0, Math.floor(Number(u.skinUpdatedAt) || 0)),
        data: u.skinPng,
      });
      return;
    }
    if (req.method === 'GET' && pathname.startsWith('/capes/')) {
      let name = '';
      try {
        name = decodeURIComponent(pathname.slice('/capes/'.length)).replace(/\.png$/i, '');
      } catch {                                             }
      if (!NAME_RE.test(name)) throw new HttpError(404, 'No custom cape is set for that player.');
      const u = publicUserSkin(name);
      if (!u || !u.capePng) throw new HttpError(404, 'No custom cape is set for that player.');
      send(200, {
        ok: true,
        username: u.name,
        minecraftName: u.minecraftName || u.name,
        updatedAt: Math.max(0, Math.floor(Number(u.capeUpdatedAt) || 0)),
        data: u.capePng,
      });
      return;
    }
    const route = routes[req.method + ' ' + pathname];
    if (!route) throw new HttpError(404, 'Not found');
    const limit = req.method === 'POST' && pathname === '/messages'
      ? MAX_MESSAGE_BODY_BYTES
      : req.method === 'POST' && (pathname === '/me/skin' || pathname === '/me/cape') ? MAX_SKIN_BODY_BYTES : MAX_BODY_BYTES;
    const body = await readBody(req, limit);
    send(200, await route(req, body));
  } catch (e) {
    if (e instanceof HttpError) send(e.code, { error: e.message });
    else { console.error(e); send(500, { error: 'Server error' }); }
  }
});

server.listen(PORT, () => console.log('FriendsMod backend on :' + PORT));

module.exports = { server };
