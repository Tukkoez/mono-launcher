import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_ID = "test-client-id.apps.googleusercontent.com";
const CLIENT_SECRET = "test-client-secret";

async function freePort() {
  const server = net.createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  server.close();
  await once(server, "close");
  return port;
}

                                                           
const PROFILES = {
  "tok-alice": { sub: "sub-alice", email: "alice@example.com", email_verified: "true", aud: CLIENT_ID },
  "tok-bob": { sub: "sub-bob", email: "bob@example.com", email_verified: true, aud: CLIENT_ID },
  "tok-carol": { sub: "sub-carol", email: "carol@example.com", email_verified: "true", aud: CLIENT_ID },
  "tok-carol2": { sub: "sub-carol2", email: "carol@other.example", email_verified: "true", aud: CLIENT_ID },
  "tok-dave": { sub: "sub-dave", email: "dave@example.com", email_verified: "true", aud: CLIENT_ID },
  "tok-unverified": { sub: "sub-unverified", email: "unverified@example.com", email_verified: false, aud: CLIENT_ID },
  "tok-wrongaud": { sub: "sub-wrongaud", email: "wrong@example.com", email_verified: "true", aud: "other-client" },
  "tok-noemail": { sub: "sub-noemail", email_verified: "true", aud: CLIENT_ID },
};

                                                              
const CODES = {
  alice: "tok-alice",
  aliceAgain: "tok-alice",
  bob: "tok-bob",
  carol: "tok-carol",
  carol2: "tok-carol2",
  dave: "tok-dave",
  unverified: "tok-unverified",
  wrongaud: "tok-wrongaud",
  noemail: "tok-noemail",
};

async function startMockGoogle() {
  const port = await freePort();
  const server = http.createServer(async (req, res) => {
    const send = (code, body) => {
      res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(body));
    };
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    if (req.method === "POST" && url.pathname === "/token") {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const form = new URLSearchParams(raw);
      if (
        form.get("client_id") !== CLIENT_ID ||
        form.get("client_secret") !== CLIENT_SECRET ||
        form.get("grant_type") !== "authorization_code" ||
        !/^http:\/\/(127\.0\.0\.1|localhost):\d+\//.test(form.get("redirect_uri") || "")
      ) {
        return send(400, { error: "invalid_request" });
      }
      const idToken = CODES[form.get("code")];
      if (!idToken) return send(400, { error: "invalid_grant" });
      return send(200, { id_token: idToken, token_type: "Bearer" });
    }
    if (req.method === "GET" && url.pathname === "/tokeninfo") {
      const profile = PROFILES[url.searchParams.get("id_token")];
      if (!profile) return send(400, { error: "invalid_token" });
      return send(200, { iss: "https://accounts.google.com", ...profile });
    }
    send(404, { error: "not_found" });
  });
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  return { server, port };
}

async function startBackend(googlePort, initialData) {
  const dir = await mkdtemp(path.join(os.tmpdir(), "friendsmod-backend-"));
  const dbFile = path.join(dir, "data.json");
  if (initialData) await writeFile(dbFile, JSON.stringify(initialData));
  const port = await freePort();
  const child = spawn(process.execPath, ["server.js"], {
    cwd: here,
    env: {
      ...process.env,
      PORT: String(port),
      DB_FILE: dbFile,
      GOOGLE_CLIENT_ID: CLIENT_ID,
      GOOGLE_CLIENT_SECRET: CLIENT_SECRET,
      GOOGLE_OAUTH_BASE: `http://127.0.0.1:${googlePort}`,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const base = `http://127.0.0.1:${port}`;
  let output = "";
  child.stdout.on("data", (chunk) => { output += chunk; });
  child.stderr.on("data", (chunk) => { output += chunk; });
  for (let i = 0; i < 100; i++) {
    if (output.includes("FriendsMod backend on")) break;
    if (child.exitCode !== null) throw new Error(`backend exited early:\n${output}`);
    await new Promise((r) => setTimeout(r, 30));
  }
  return { child, base, dir, output: () => output };
}

function skinPng(width = 64, height = 64) {
  const bytes = Buffer.alloc(33);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(bytes);
  bytes.writeUInt32BE(13, 8);
  bytes.write("IHDR", 12, "latin1");
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes.toString("base64");
}

async function call(base, method, route, token, body) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await fetch(base + route, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json();
  return { status: response.status, data };
}

const google = await startMockGoogle();
const legacyToken = "legacy-raw-token";
const legacyHash = createHash("sha256").update(legacyToken).digest("hex");
const server = await startBackend(google.port, {
  users: { legacy: { name: "legacy", salt: "old-salt", hash: "old-hash", friends: [] } },
  tokens: { [legacyHash]: "legacy" },
  inbox: {},
  messages: [],
  nextMsgId: 1,
});
try {
  const { base } = server;
  const redirectUri = "http://127.0.0.1:41234/callback";

  let r = await call(base, "GET", "/config");
  assert.equal(r.status, 200);
  assert.deepEqual(r.data, { googleClientId: CLIENT_ID, googleEnabled: true });

                                                                                  
  for (const route of ["/register", "/login", "/password"]) {
    r = await call(base, "POST", route, null, { username: "alice", password: "secret1" });
    assert.equal(r.status, 410);
  }
  r = await call(base, "GET", "/me", legacyToken);
  assert.equal(r.status, 401);

                                                            
  r = await call(base, "POST", "/auth/google/exchange", null, { code: "alice", redirectUri: "https://evil.example/callback" });
  assert.equal(r.status, 400);
  r = await call(base, "POST", "/auth/google/exchange", null, { code: "unknown-code", redirectUri });
  assert.equal(r.status, 401);
  for (const code of ["unverified", "wrongaud", "noemail"]) {
    r = await call(base, "POST", "/auth/google/exchange", null, { code, redirectUri });
    assert.equal(r.status, 401, `expected 401 for ${code}`);
  }

                                                                       
  r = await call(base, "POST", "/auth/google/exchange", null, { code: "alice", redirectUri });
  assert.equal(r.status, 200);
  assert.equal(r.data.username, "alice");
  assert.equal(r.data.minecraftName, "alice");
  assert.equal(r.data.email, "alice@example.com");
  assert.ok(r.data.token);
  const alice = r.data;
  r = await call(base, "POST", "/auth/google/exchange", null, { code: "aliceAgain", redirectUri });
  assert.equal(r.status, 200);
  assert.equal(r.data.username, "alice");
  assert.notEqual(r.data.token, alice.token);
  const aliceLatest = r.data;

                                                                               
  r = await call(base, "POST", "/auth/google/exchange", null, {
    code: "bob", redirectUri, username: "custom_bob",
  });
  assert.equal(r.status, 200);
  assert.equal(r.data.username, "custom_bob");
  const bob = r.data;
  r = await call(base, "POST", "/auth/google/exchange", null, { code: "bob", redirectUri });
  assert.equal(r.status, 200);
  assert.equal(r.data.username, "custom_bob");
  r = await call(base, "POST", "/auth/google/exchange", null, {
    code: "bob", redirectUri, username: "alice",
  });
  assert.equal(r.status, 409);
  r = await call(base, "POST", "/auth/google/exchange", null, {
    code: "dave", redirectUri, username: "alice",
  });
  assert.equal(r.status, 409);

                                                                               
  r = await call(base, "POST", "/auth/google/exchange", null, { code: "carol", redirectUri });
  assert.equal(r.status, 200);
  assert.equal(r.data.username, "carol");
  assert.equal(r.data.minecraftName, "carol");
  const carol = r.data;
  r = await call(base, "POST", "/auth/google/exchange", null, { code: "carol2", redirectUri });
  assert.equal(r.status, 200);
  assert.match(r.data.username, /^carol\d{4}$/);

                                                            
  r = await call(base, "GET", "/me", aliceLatest.token);
  assert.equal(r.status, 200);
  assert.equal(r.data.username, "alice");
  assert.equal(r.data.minecraftName, "alice");
  assert.equal(r.data.email, "alice@example.com");
  assert.equal(r.data.provider, "google");
  assert.equal(r.data.online, true);
  assert.equal(r.data.hosting, false);
  assert.equal(r.data.address, null);
  assert.equal(r.data.skinModel, "classic");
  assert.equal(r.data.skinUpdatedAt, 0);
  assert.equal(r.data.hasSkin, false);

                                                                              
                                                                     
  r = await call(base, "POST", "/me/minecraft", null, { name: "NoAuth" });
  assert.equal(r.status, 401);
  r = await call(base, "POST", "/me/minecraft", bob.token, { name: "SkyMiner" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data, { ok: true, username: "custom_bob", minecraftName: "SkyMiner" });
  r = await call(base, "GET", "/me", bob.token);
  assert.equal(r.data.username, "custom_bob");
  assert.equal(r.data.minecraftName, "SkyMiner");
  for (const taken of ["skyminer", "custom_bob", "carol"]) {
    r = await call(base, "POST", "/me/minecraft", aliceLatest.token, { name: taken });
    assert.equal(r.status, 409, `expected 409 for Minecraft name ${taken}`);
  }
  r = await call(base, "POST", "/me/minecraft", carol.token, { name: "alice" });
  assert.equal(r.status, 409);
  r = await call(base, "POST", "/me/minecraft", aliceLatest.token, { name: "bad name" });
  assert.equal(r.status, 400);
  r = await call(base, "POST", "/me/minecraft", carol.token, { name: "CarolMC" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data, { ok: true, username: "carol", minecraftName: "CarolMC" });
  r = await call(base, "POST", "/me/minecraft", aliceLatest.token, { name: "CarolMC" });
  assert.equal(r.status, 409);
                                                                      
  r = await call(base, "POST", "/me/minecraft", carol.token, { name: "carol" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data, { ok: true, username: "carol", minecraftName: "carol" });

                                                                               
                           
  r = await call(base, "POST", "/auth/google/exchange", null, { code: "carol", redirectUri });
  assert.equal(r.status, 200);
  assert.equal(r.data.username, "carol");
  assert.equal(r.data.minecraftName, "carol");
  r = await call(base, "POST", "/auth/google/exchange", null, { code: "bob", redirectUri });
  assert.equal(r.status, 200);
  assert.equal(r.data.username, "custom_bob");
  assert.equal(r.data.minecraftName, "SkyMiner");
  r = await call(base, "POST", "/auth/google/exchange", null, {
    code: "dave", redirectUri, username: "SkyMiner",
  });
  assert.equal(r.status, 409);

                                              
  r = await call(base, "POST", "/friends/add", aliceLatest.token, { name: "custom_bob" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data, { status: "requested" });
  let friends = await call(base, "GET", "/friends", bob.token);
  assert.deepEqual(friends.data.incoming, ["alice"]);
  r = await call(base, "POST", "/friends/add", bob.token, { name: "alice" });
  assert.deepEqual(r.data, { status: "friends" });
  friends = await call(base, "GET", "/friends", aliceLatest.token);
  assert.deepEqual(friends.data.friends, [{
    name: "custom_bob",
    minecraftName: "SkyMiner",
    online: true,
    host: null,
    skinModel: "classic",
    skinUpdatedAt: 0,
    capeUpdatedAt: 0,
  }]);

                                       
  r = await call(base, "POST", "/host", bob.token, { address: "bob.example.com:25565" });
  assert.deepEqual(r.data, { address: "bob.example.com:25565" });
  friends = await call(base, "GET", "/friends", aliceLatest.token);
  assert.equal(friends.data.friends[0].host, "bob.example.com:25565");
  r = await call(base, "DELETE", "/host", bob.token);
  assert.deepEqual(r.data, { ok: true });
  friends = await call(base, "GET", "/friends", aliceLatest.token);
  assert.equal(friends.data.friends[0].host, null);

                                                               
  r = await call(base, "POST", "/messages", aliceLatest.token, { to: "custom_bob", text: "hello from the mod" });
  assert.equal(r.status, 200);
  assert.equal(r.data.ok, true);
  assert.equal(r.data.message.body, "hello from the mod");
  let inbox = await call(base, "GET", "/messages", bob.token);
  assert.equal(inbox.data.messages.length, 1);
  assert.equal(inbox.data.messages[0].from, "alice");
  assert.equal(inbox.data.messages[0].text, "hello from the mod");
  assert.equal(typeof inbox.data.messages[0].id, "number");
  inbox = await call(base, "GET", "/messages", bob.token);
  assert.deepEqual(inbox.data.messages, []);

                                                                  
  r = await call(base, "POST", "/messages", aliceLatest.token, {
    to: "custom_bob", kind: "text", body: "rich from launcher",
  });
  assert.equal(r.status, 200);
  assert.equal(r.data.message.kind, "text");
  const voice = Buffer.from("fake-opus-audio").toString("base64");
  r = await call(base, "POST", "/messages", aliceLatest.token, {
    to: "custom_bob", kind: "voice", body: voice, durationMs: 1500,
  });
  assert.equal(r.status, 200);
  assert.equal(r.data.message.kind, "voice");
  r = await call(base, "POST", "/messages", aliceLatest.token, {
    to: "custom_bob", kind: "voice", body: voice, durationMs: 0,
  });
  assert.equal(r.status, 400);
  r = await call(base, "POST", "/messages", aliceLatest.token, { to: "custom_bob", kind: "text", body: "   " });
  assert.equal(r.status, 400);

                                                           
  inbox = await call(base, "GET", "/messages", bob.token);
  assert.equal(inbox.data.messages.length, 1);
  assert.equal(inbox.data.messages[0].text, "rich from launcher");

  const historyUrl = "/messages/history?with=alice&after=0";
  r = await call(base, "GET", historyUrl, bob.token);
  assert.equal(r.status, 200);
  assert.equal(r.data.messages.length, 3);
  assert.deepEqual(r.data.messages.map((m) => m.kind), ["text", "text", "voice"]);
  assert.equal(r.data.messages[0].from, "alice");
  assert.equal(r.data.messages[0].to, "custom_bob");
  assert.equal(r.data.messages[2].durationMs, 1500);
                                               
  let again = await call(base, "GET", historyUrl, bob.token);
  assert.equal(again.data.messages.length, 3);
  const newest = r.data.messages[2].createdAt;
  again = await call(base, "GET", `/messages/history?with=alice&after=${newest}`, bob.token);
  assert.deepEqual(again.data.messages, []);

  r = await call(base, "GET", "/messages/unread", bob.token);
  assert.deepEqual(r.data, { counts: { alice: 3 }, total: 3 });
  r = await call(base, "POST", "/messages/read", bob.token, { with: "alice" });
  assert.deepEqual(r.data, { ok: true });
  r = await call(base, "GET", "/messages/unread", bob.token);
  assert.deepEqual(r.data, { counts: {}, total: 0 });

                                                                             
  r = await call(base, "POST", "/me/skin", null, { data: skinPng(), model: "slim" });
  assert.equal(r.status, 401);
  for (const bad of [
    {},
    { data: "not base64!" },
    { data: skinPng(32, 64) },
    { data: skinPng(64, 64), model: "cape" },
    { data: Buffer.alloc(128 * 1024 + 1).toString("base64"), model: "classic" },
  ]) {
    r = await call(base, "POST", "/me/skin", bob.token, bad);
    assert.equal(r.status, 400, `expected 400 for ${JSON.stringify(bad).slice(0, 60)}`);
  }
  const bobSkin = skinPng();
  r = await call(base, "POST", "/me/skin", bob.token, { data: bobSkin, model: "slim" });
  assert.equal(r.status, 200);
  assert.equal(r.data.ok, true);
  assert.equal(r.data.username, "custom_bob");
  assert.equal(r.data.minecraftName, "SkyMiner");
  assert.equal(r.data.skinModel, "slim");
  assert.ok(Number.isInteger(r.data.skinUpdatedAt) && r.data.skinUpdatedAt > 0);
  const bobSkinAt = r.data.skinUpdatedAt;

  r = await call(base, "GET", "/me", bob.token);
  assert.equal(r.data.skinModel, "slim");
  assert.equal(r.data.skinUpdatedAt, bobSkinAt);
  assert.equal(r.data.hasSkin, true);

  for (const who of ["custom_bob", "SkyMiner", "skyminer.png"]) {
    r = await call(base, "GET", `/skins/${encodeURIComponent(who)}`);
    assert.equal(r.status, 200, `public skin lookup failed for ${who}`);
    assert.deepEqual(r.data, {
      ok: true,
      username: "custom_bob",
      minecraftName: "SkyMiner",
      model: "slim",
      updatedAt: bobSkinAt,
      data: bobSkin,
    });
  }
  r = await call(base, "GET", "/skins/alice");
  assert.equal(r.status, 404);
  r = await call(base, "GET", "/skins/not%2Fvalid");
  assert.equal(r.status, 404);

  r = await call(base, "POST", "/me/skin", aliceLatest.token, { data: skinPng(), model: "wide" });
  assert.equal(r.status, 200);
  assert.equal(r.data.skinModel, "classic");
  assert.equal(r.data.username, "alice");
  assert.equal(r.data.minecraftName, "alice");
  r = await call(base, "GET", "/skins/alice");
  assert.equal(r.status, 200);
  assert.equal(r.data.model, "classic");
  assert.equal(r.data.data, skinPng());

  friends = await call(base, "GET", "/friends", aliceLatest.token);
  assert.equal(friends.data.friends.length, 1);
  assert.equal(friends.data.friends[0].name, "custom_bob");
  assert.equal(friends.data.friends[0].skinModel, "slim");
  assert.equal(friends.data.friends[0].skinUpdatedAt, bobSkinAt);

  r = await call(base, "POST", "/auth/google/exchange", null, { code: "bob", redirectUri });
  assert.equal(r.status, 200);
  assert.equal(r.data.username, "custom_bob");
  assert.equal(r.data.minecraftName, "SkyMiner");
  assert.equal(r.data.skinModel, "slim");
  assert.equal(r.data.skinUpdatedAt, bobSkinAt);
  const bobLatest = r.data.token;

  r = await call(base, "DELETE", "/me/skin", bobLatest);
  assert.equal(r.status, 200);
  assert.equal(r.data.ok, true);
  assert.equal(r.data.username, "custom_bob");
  assert.equal(r.data.minecraftName, "SkyMiner");
  assert.equal(r.data.skinModel, "classic");
  assert.equal(r.data.skinUpdatedAt, 0);
  r = await call(base, "GET", "/skins/SkyMiner");
  assert.equal(r.status, 404);
  r = await call(base, "GET", "/me", bobLatest);
  assert.equal(r.data.hasSkin, false);
  assert.equal(r.data.skinModel, "classic");
  assert.equal(r.data.skinUpdatedAt, 0);
  friends = await call(base, "GET", "/friends", aliceLatest.token);
  assert.equal(friends.data.friends[0].skinModel, "classic");
  assert.equal(friends.data.friends[0].skinUpdatedAt, 0);

                                                                             
  r = await call(base, "POST", "/me/cape", null, { data: skinPng(64, 32) });
  assert.equal(r.status, 401);
  for (const bad of [
    {},
    { data: "not base64 at all!" },
    { data: "AAAA" },
    { data: skinPng(64, 64) },
    { data: skinPng(22, 17) },
    { data: "A".repeat(180_000) },
  ]) {
    r = await call(base, "POST", "/me/cape", bobLatest, bad);
    assert.equal(r.status, 400, `expected 400 for cape ${JSON.stringify(bad).slice(0, 48)}`);
  }
  const bobCape = skinPng(64, 32);
  r = await call(base, "POST", "/me/cape", bobLatest, { data: bobCape });
  assert.equal(r.status, 200);
  assert.equal(r.data.ok, true);
  assert.equal(r.data.username, "custom_bob");
  assert.equal(r.data.minecraftName, "SkyMiner");
  assert.ok(Number.isInteger(r.data.capeUpdatedAt) && r.data.capeUpdatedAt > 0);
  const bobCapeAt = r.data.capeUpdatedAt;
  r = await call(base, "GET", "/me", bobLatest);
  assert.equal(r.data.hasCape, true);
  assert.equal(r.data.capeUpdatedAt, bobCapeAt);
  for (const who of ["custom_bob", "SkyMiner", "skyminer.png"]) {
    r = await call(base, "GET", `/capes/${encodeURIComponent(who)}`);
    assert.equal(r.status, 200, `public cape lookup failed for ${who}`);
    assert.deepEqual(r.data, {
      ok: true,
      username: "custom_bob",
      minecraftName: "SkyMiner",
      updatedAt: bobCapeAt,
      data: bobCape,
    });
  }
  r = await call(base, "GET", "/capes/alice");
  assert.equal(r.status, 404);
  r = await call(base, "GET", "/capes/not%2Fvalid");
  assert.equal(r.status, 404);
  friends = await call(base, "GET", "/friends", aliceLatest.token);
  assert.equal(friends.data.friends[0].capeUpdatedAt, bobCapeAt);
  r = await call(base, "DELETE", "/me/cape", bobLatest);
  assert.equal(r.status, 200);
  assert.equal(r.data.ok, true);
  assert.equal(r.data.capeUpdatedAt, 0);
  r = await call(base, "GET", "/capes/SkyMiner");
  assert.equal(r.status, 404);
  r = await call(base, "GET", "/me", bobLatest);
  assert.equal(r.data.hasCape, false);
  assert.equal(r.data.capeUpdatedAt, 0);

                                     
  r = await call(base, "POST", "/logout", aliceLatest.token);
  assert.deepEqual(r.data, { ok: true });
  r = await call(base, "GET", "/friends", aliceLatest.token);
  assert.equal(r.status, 401);

  console.log("FriendsMod Node backend integration tests passed");
} finally {
  server.child.kill();
  await once(server.child, "exit");
  await rm(server.dir, { recursive: true, force: true });
  google.server.close();
  await once(google.server, "close");
}
