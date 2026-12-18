import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

async function freePort() {
  const server = net.createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  server.close();
  await once(server, "close");
  return port;
}

async function startBackend() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "friendsmod-backend-"));
  const port = await freePort();
  const child = spawn(process.execPath, ["server.js"], {
    cwd: here,
    env: { ...process.env, PORT: String(port), DB_FILE: path.join(dir, "data.json") },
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

const server = await startBackend();
try {
  const { base } = server;

  let r = await call(base, "GET", "/config");
  assert.equal(r.status, 200);
  assert.deepEqual(r.data, { googleClientId: "", googleEnabled: false });

  r = await call(base, "POST", "/register", null, { username: "alice", password: "123" });
  assert.equal(r.status, 400);
  r = await call(base, "POST", "/register", null, { username: "alice", password: "secret1" });
  assert.equal(r.status, 200);
  const alice = r.data;
  assert.equal(alice.username, "alice");
  assert.ok(alice.token);
  r = await call(base, "POST", "/register", null, { username: "bob", password: "secret2" });
  assert.equal(r.status, 200);
  const bob = r.data;
  r = await call(base, "POST", "/register", null, { username: "ALICE", password: "secret1" });
  assert.equal(r.status, 409);
  r = await call(base, "POST", "/login", null, { username: "alice", password: "wrongpw" });
  assert.equal(r.status, 401);

  // Canonical FriendsMod friend flow by name.
  r = await call(base, "POST", "/friends/add", alice.token, { name: "bob" });
  assert.equal(r.status, 200);
  assert.deepEqual(r.data, { status: "requested" });
  let friends = await call(base, "GET", "/friends", bob.token);
  assert.deepEqual(friends.data.incoming, ["alice"]);
  r = await call(base, "POST", "/friends/add", bob.token, { name: "alice" });
  assert.deepEqual(r.data, { status: "friends" });
  friends = await call(base, "GET", "/friends", alice.token);
  assert.deepEqual(friends.data.friends, [{ name: "bob", online: true, host: null }]);

  // Host publishing + online presence.
  r = await call(base, "POST", "/host", bob.token, { address: "bob.example.com:25565" });
  assert.deepEqual(r.data, { address: "bob.example.com:25565" });
  friends = await call(base, "GET", "/friends", alice.token);
  assert.equal(friends.data.friends[0].host, "bob.example.com:25565");
  r = await call(base, "DELETE", "/host", bob.token);
  assert.deepEqual(r.data, { ok: true });
  friends = await call(base, "GET", "/friends", alice.token);
  assert.equal(friends.data.friends[0].host, null);

  // Legacy mod message still lands in bob's destructive inbox.
  r = await call(base, "POST", "/messages", alice.token, { to: "bob", text: "hello from the mod" });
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

  // Rich text and voice messages stay in non-destructive history.
  r = await call(base, "POST", "/messages", alice.token, {
    to: "bob", kind: "text", body: "rich from launcher",
  });
  assert.equal(r.status, 200);
  assert.equal(r.data.message.kind, "text");
  const voice = Buffer.from("fake-opus-audio").toString("base64");
  r = await call(base, "POST", "/messages", alice.token, {
    to: "bob", kind: "voice", body: voice, durationMs: 1500,
  });
  assert.equal(r.status, 200);
  assert.equal(r.data.message.kind, "voice");
  r = await call(base, "POST", "/messages", alice.token, {
    to: "bob", kind: "voice", body: voice, durationMs: 0,
  });
  assert.equal(r.status, 400);
  r = await call(base, "POST", "/messages", alice.token, { to: "bob", kind: "text", body: "   " });
  assert.equal(r.status, 400);

  // The rich text is queued for the mod too; voice is not.
  inbox = await call(base, "GET", "/messages", bob.token);
  assert.equal(inbox.data.messages.length, 1);
  assert.equal(inbox.data.messages[0].text, "rich from launcher");

  const historyUrl = "/messages/history?with=alice&after=0";
  r = await call(base, "GET", historyUrl, bob.token);
  assert.equal(r.status, 200);
  assert.equal(r.data.messages.length, 3);
  assert.deepEqual(r.data.messages.map((m) => m.kind), ["text", "text", "voice"]);
  assert.equal(r.data.messages[0].from, "alice");
  assert.equal(r.data.messages[0].to, "bob");
  assert.equal(r.data.messages[2].durationMs, 1500);
  // Calling history again does not consume it.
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

  // Session status endpoint.
  r = await call(base, "GET", "/me", alice.token);
  assert.equal(r.data.username, "alice");
  assert.equal(r.data.provider, "password");

  // Password change revokes old sessions and returns a new token.
  r = await call(base, "POST", "/password", alice.token, {
    currentPassword: "wrongpw", newPassword: "newsecret",
  });
  assert.equal(r.status, 401);
  r = await call(base, "POST", "/password", alice.token, {
    currentPassword: "secret1", newPassword: "newsecret",
  });
  assert.equal(r.status, 200);
  assert.ok(r.data.token);
  const aliceNew = r.data.token;
  r = await call(base, "GET", "/friends", alice.token);
  assert.equal(r.status, 401);
  r = await call(base, "POST", "/login", null, { username: "alice", password: "secret1" });
  assert.equal(r.status, 401);
  r = await call(base, "POST", "/login", null, { username: "alice", password: "newsecret" });
  assert.equal(r.status, 200);

  // Logout invalidates that session.
  r = await call(base, "POST", "/logout", aliceNew);
  assert.deepEqual(r.data, { ok: true });
  r = await call(base, "GET", "/friends", aliceNew);
  assert.equal(r.status, 401);

  // Google is disabled cleanly until configured.
  r = await call(base, "POST", "/auth/google/exchange", null, { code: "x", redirectUri: "http://127.0.0.1:1234/cb" });
  assert.equal(r.status, 503);

  console.log("FriendsMod Node backend integration tests passed");
} finally {
  server.child.kill();
  await once(server.child, "exit");
  await rm(server.dir, { recursive: true, force: true });
}
