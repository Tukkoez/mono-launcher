# Mono Accounts API

Cloudflare Worker + D1 hosted FriendsMod backend for Google-only Mono Accounts,
synced friends, text/voice messaging, presence and direct world-host address
publishing. It speaks the same contract as the canonical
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

- `GET /config`, `POST /auth/google/exchange`, `POST /logout`, `GET /me`,
  `POST /me/minecraft`, `POST/DELETE /me/skin`, `POST/DELETE /me/cape` —
  Google-only accounts. The
  Worker exchanges the launcher's loopback OAuth code with Google, verifies the
  ID token (`aud`,
  issuer, verified email, `sub`), and matches or creates one account per Google
  account. `POST /auth/google/exchange` accepts an optional `username` so moving
  a legacy profile can request its exact Mono username (and switching to a saved
  account requires the matching Google account), and returns both `username`
  (permanent) and `minecraftName`. `POST /me/minecraft {name}` changes only the
  Minecraft player name; names colliding case-insensitively with another Mono
  user's username or Minecraft name are rejected (`409 name_taken`). No Mono
  password or password hash is stored; only SHA-256 hashes of session tokens are
  stored in D1 and sessions last 30 days. `POST /me/skin {data, model}` stores a
  base64 64x64 PNG (up to 128 KB) and `classic`/`slim` model; `DELETE /me/skin`
  clears it. `POST /me/cape {data}` stores a base64 64x32 PNG (up to 128 KB) and
  `DELETE /me/cape` clears it. The retired password routes (`POST /register`, `POST /login`,
  `POST /password`) return `410 Gone`.
- `GET /skins/:name` and `GET /capes/:name` — public lookups by Mono username or
  Minecraft name (optional `.png` suffix) returning the PNG data, model (skins
  only) and update time, or `404`. Used by FriendsMod in game and by the launcher
  for friend previews; they require no session.
- `GET /friends`, `POST /friends/add|accept|remove` — synced friend lists and
  requests, returned as canonical usernames with Minecraft names, skin/cape
  metadata and online/host state.
- `POST /messages` — text (up to 4000 characters) and voice notes (base64 audio,
  up to 1.2 MB / 2 minutes) with non-destructive chat history; legacy
  `{to,text}` messages also queue for FriendsMod's in-game inbox.
- `GET /messages` — FriendsMod's destructive inbox (`{messages:[{id,from,text,ts}]}`).
  Launcher clients use `GET /messages/history?with=&after=` instead.
- `GET /messages/unread`, `POST /messages/read` — unread counts and read
  receipts; messages are retained for 30 days.
- `POST /host`, `DELETE /host` — publish or clear the direct host address
  (`IP:port` or explicit address) shown to accepted friends.

## Deploy

```bash
cd services/accounts-api
npx wrangler d1 migrations apply mono-accounts --remote
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler deploy
```

Configuration lives in [`wrangler.toml`](wrangler.toml): D1 binding `DB` for
database `mono-accounts` and the migrations in [`migrations/`](migrations/).
`0003_friendsmod_backend.sql` retires the old relay table, clears stale world
codes and creates the mod inbox table. `0004_google_only.sql` drops the old
password hash column and login-throttle table, clears existing sessions and
removes old password-only accounts so their usernames can be linked to Google
with the same UUID. `0005_minecraft_names.sql` adds separate Minecraft name
columns/index and backfills existing accounts from their Mono username.
`0006_skins.sql` adds `skin_png`, `skin_model` and `skin_updated_at`;
`0007_capes.sql` adds `cape_png` and `cape_updated_at`. Apply migrations before
deploying the updated Worker.

### Google sign-in setup

1. In Google Cloud Console, enable the Google Identity / OAuth consent screen
   for your project (add yourself as a test user while in Testing, or publish
   the app before opening it to everyone).
2. Create an OAuth client ID with application type **Desktop app**. Desktop
   clients allow the launcher's loopback redirect
   `http://127.0.0.1:<random-port>/callback` without registering a fixed URI.
3. Store the Desktop client's ID and secret privately as Worker secrets:

   ```bash
   cd services/accounts-api
   npx wrangler secret put GOOGLE_CLIENT_ID
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   npx wrangler deploy
   ```

Verify `GET /config` returns `{"googleClientId":"...","googleEnabled":true}`.
Never commit Worker secrets or OAuth credentials. For the Node backend, set
`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in its environment instead.

## Self-hosted alternative

Run the canonical Node backend (Node 18+, no npm install):

```bash
node monolauncherfriendmod/friendsmod/backend/server.js
```

It supports `PORT`, `DB_FILE`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and
`TRUST_PROXY=1`, and is Google-only just like the Worker (old password routes
return `410 Gone`). Put it behind HTTPS for real use and build the launcher with
`MONO_ACCOUNTS_API=https://your-backend`.

## Checks

```bash
node --check src/index.js
node test.mjs
node ../../monolauncherfriendmod/friendsmod/backend/test.mjs
```

## Data and privacy

Mono takes no player data and does not collect gameplay telemetry. The backend
stores only what is needed for accounts, custom skins and capes, friends,
messages, presence and the current host address. Saved skin and cape PNGs are
served publicly from `GET /skins/:name` and `GET /capes/:name` so other Mono
players can render them in game; removing them deletes them. Hosted worlds connect directly between players; gameplay
traffic does not pass through the Worker. See the repository's
[`PRIVACY.md`](../../PRIVACY.md) and [`website/privacy.html`](../../website/privacy.html)
for the full policy.
