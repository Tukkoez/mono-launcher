# Mono Accounts API

Cloudflare Worker for hosted Mono Accounts, synced friends, text/voice messaging,
short-lived mod tokens, optional Google sign-in and first-party world hosting
through a Durable Object WebSocket relay.

```
Mono Launcher (Rust) ──HTTPS──▶ Worker ──▶ D1 (accounts, friends, messages, world_rooms)
Bundled Mono mod     ──HTTPS/WSS─▶ Worker ──▶ RelayRoom Durable Object ◀──▶ friend's mod
```

Project deployment: `https://mono-accounts-api.skin-api.workers.dev`

## Routes

The complete route list and request/response shapes are documented at the top of
[`src/index.js`](src/index.js). Highlights:

- `POST /api/register`, `POST /api/login`, `GET /api/me`, `POST /api/logout`,
  `POST /api/password` — hosted accounts. Passwords use PBKDF2-HMAC-SHA256 with a
  random salt; only SHA-256 hashes of session tokens are stored in D1. Sessions
  last 30 days and failed logins are throttled (5 failures per 15 minutes, then a
  5-minute block).
- `GET/POST /api/friends`, `POST /api/friends/request|accept|decline|remove` —
  synced friend lists and requests.
- `GET/POST /api/presence` — 90-second online window and shared world code.
- `GET/POST /api/messages`, `POST /api/messages/read`, `GET /api/messages/unread`
  — text (up to 4000 characters) and voice notes (base64 audio, up to 1.2 MB /
  2 minutes), retained for 30 days.
- `POST /api/world/host|join|stop`, `GET /api/world`, `GET /relay/host|join` —
  creates `world_rooms` and pairs host/guest through the `RelayRoom` Durable
  Object WebSocket relay.
- `POST /api/mod/token` (account bearer + `{ hwid }`) and `GET /api/mod/verify`
  (mod bearer) — HMAC-signed `mono1.<payload>.<sig>` tokens bound to the account,
  expiry and hardware id. Mod-gated endpoints accept the mod token, but it cannot
  log out, change passwords or mint new tokens.
- `GET /api/config`, `POST /api/auth/google/exchange` — optional Google sign-in.
  Returns a clear "not configured yet" response until the Google env values below
  are set.

## Deploy

```bash
cd services/accounts-api
npx wrangler d1 migrations apply mono-accounts --remote
npx wrangler secret put MOD_SECRET             # long random HMAC key for mod tokens
# Optional Google sign-in:
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler deploy
```

Configuration lives in [`wrangler.toml`](wrangler.toml): D1 binding `DB` for
database `mono-accounts`, Durable Object binding `RELAY` for `RelayRoom`, and the
migrations in [`migrations/`](migrations/).

Google sign-in uses a desktop OAuth client: add the launcher's loopback redirect
URI to the authorized redirect URIs in Google Cloud, then set the two env secrets.
Never commit Worker secrets or OAuth credentials.

## Checks

```bash
node --check src/index.js
node test.mjs
```

## Data and privacy

Mono takes no player data and does not collect gameplay telemetry. The Worker
stores only what is needed for accounts, friends, messages and hosted worlds.
World relay traffic is forwarded in real time and is not stored or inspected.
See the repository's [`PRIVACY.md`](../../PRIVACY.md) and
[`website/privacy.html`](../../website/privacy.html) for the full policy.
