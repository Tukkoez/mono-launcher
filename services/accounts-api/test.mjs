import assert from "node:assert/strict";
import {
  hashPassword,
  md5Bytes,
  normalizePassword,
  normalizeUsername,
  offlineUuid,
  validHostAddress,
  verifyPassword,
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

// FriendsMod contract: passwords are 6-128 characters, unlike the old 8-char Worker.
assert.equal(normalizePassword("short"), null);
assert.equal(normalizePassword("123456"), "123456");
assert.equal(normalizePassword("long-enough"), "long-enough");
assert.equal(normalizePassword("bad\npassword"), null);
assert.equal(normalizePassword("x".repeat(129)), null);

assert.equal(validHostAddress("play.example.com:25565"), true);
assert.equal(validHostAddress("192.168.1.20"), true);
assert.equal(validHostAddress("not a host"), false);
assert.equal(validHostAddress("https://example.com"), false);

const hash = await hashPassword("hunter2-hunter2");
assert.ok(hash.startsWith("pbkdf2$sha256$"));
assert.notEqual(hash, "hunter2-hunter2");
assert.equal(await verifyPassword("hunter2-hunter2", hash), true);
assert.equal(await verifyPassword("wrong-password", hash), false);
assert.equal(await verifyPassword("hunter2-hunter2", "garbage"), false);

console.log("FriendsMod Worker unit tests passed");
