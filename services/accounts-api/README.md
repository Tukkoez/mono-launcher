# Mono Accounts API

Cloudflare Worker + D1 hosted FriendsMod backend for Mono Accounts, synced
friends, text/voice messaging, presence, optional Google sign-in and direct
world-host address publishing. It speaks the same contract as the canonical
zero-dependency Node backend in
[`monolauncherfriendmod/friendsmod/backend/server.js`](../../monolauncherfriendmod/friendsmod/backend/server.js).

```
Mono Launcher (Rust) ──HTTPS──▶ Worker ──▶ D1 (accounts, friends, messages, mod_inbox)
FriendsMod in-game  ──HTTPS──▶ Worker
Hosting friend      ──Minecraft direct TCP──▶ Host's Minecraft world
```

The Worker does not relay gameplay traffic; it only stores the host's published
direct address while hosting so accepted friends can see it.

Project deployment: `https://mono-accounts-api.skin-api.workers.dev`

## Routes

The complete route list and request/response shapes are documented at the top of
[`src/index.js`](src/index.js). The Worker implements the FriendsMod contract
plus launcher extensions:

- `POST /register`, `POST /login`, `POST /logout`, `POST /password`, `GET /me`
  — accounts. Passwords are hashed with PBKDF2-HMAC-SHA256 and a random salt;
  only SHA-256 hashes of session tokens are stored in D1. Sessions last 30 days
  and failed logins are throttled.
- `GET /friends`, `POST /friends/add|accept|remove` — synced friend lists and
  requests, returned as canonical usernames with online/host state.
- `POST /messages` — text (up to 4000 characters) and voice notes (base64 audio,
  up to 1.2 MB / 2 minutes) with non-destructive chat history; legacy
  `{to,text}` messages also queue for FriendsMod's in-game inbox.
- `GET /messages` — FriendsMod's destructive inbox (`{messages:[{id,from,text,ts}]}`).
  Launcher clients use `GET /messages/history?with=&after=` instead.
- `GET /messages/unread`, `POST /messages/read` — unread counts and read
  receipts; messages are retained for 30 days.
- `POST /host`, `DELETE /host` — publish or clear the direct host address
  (`IP:port` or explicit address) shown to accepted friends.
- `GET /config`, `POST /auth/google/exchange` — optional Google sign-in. Returns
  a clear "not configured" response until the Google env values below are set.

## Deploy

```bash
cd services/accounts-api
npx wrangler d1 migrations apply mono-accounts --remote
# Optional Google sign-in:
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler deploy
```

Configuration lives in [`wrangler.toml`](wrangler.toml): D1 binding `DB` for
database `mono-accounts` and the migrations in [`migrations/`](migrations/).
`0003_friendsmod_backend.sql` retires the old relay table, clears stale world
codes and creates the mod inbox table.

Google sign-in uses a desktop OAuth client: add the launcher's loopback redirect
URI to the authorized redirect URIs in Google Cloud, then set the two env
secrets. Never commit Worker secrets or OAuth credentials.

## Self-hosted alternative

Run the canonical Node backend (Node 18+, no npm install):

```bash
node monolauncherfriendmod/friendsmod/backend/server.js
```

It supports `PORT`, `DB_FILE` and `TRUST_PROXY=1`. Put it behind HTTPS for real
use and build the launcher with `MONO_ACCOUNTS_API=https://your-backend`.

## Checks

```bash
node --check src/index.js
node test.mjs
node ../monolauncherfriendmod/friendsmod/backend/test.mjs
```

## Data and privacy

Mono takes no player data and does not collect gameplay telemetry. The backend
stores only what is needed for accounts, friends, messages, presence and the
current host address. Hosted worlds connect directly between players; gameplay
traffic does not pass through the Worker. See the repository's
[`PRIVACY.md`](../../PRIVACY.md) and [`website/privacy.html`](../../website/privacy.html)
for the full policy.
