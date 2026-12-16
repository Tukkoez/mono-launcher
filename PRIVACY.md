# Mono Launcher Privacy Policy

**Effective date:** 16 December 2026

Mono Launcher is a local desktop application. Mono takes no player data: we do
not collect gameplay information, analytics, telemetry, advertising or tracking,
and we do not sell or rent player data. The only connections that pass through
Mono's servers are those needed to reach other players — accounts, friends,
messages, shared skins and hosted world relays — so those features can work
between players. This policy explains the limited information involved.

## What stays on your PC

- Instances, worlds, screenshots, settings, skins and launcher logs are stored
  locally in Mono's app data folder. They are not uploaded unless you explicitly
  share a skin/cape or launch a shared world.
- Hosted Mono Account passwords and session tokens are never written to disk by
  Mono Launcher. A session token is kept only in the launcher's memory for the
  current run, so you sign in again after closing the launcher.
- The launcher keeps a small local record of which Mono Accounts you have used on
  this PC (username, UUID and which account was active).

## Hosted Mono Accounts

When you create or sign in to a Mono Account, our service (hosted on Cloudflare
Workers with a Cloudflare D1 database) stores:

- your username and player UUID (derived from your username);
- a salted PBKDF2-SHA256 hash of your password — never the password itself;
- hashes of session tokens and their expiry times (raw session tokens are never
  stored on the server);
- a coarse "last seen" timestamp used to show whether you are online (a friend is
  shown online for 90 seconds after their last request);
- your friends list and pending friend requests;
- your current shared world code while you are hosting.

If you sign in with Google, Google performs the sign-in. Mono receives and stores
your Google account identifier (`sub`) and email address to create or match your
Mono Account, along with the same account fields above. Mono never receives your
Google password.

## Messages and voice notes

Text messages and voice notes you send to accepted friends are stored temporarily
in the Mono Accounts database so they can be delivered and synced across devices.
Messages are kept for up to 30 days and then deleted. Read receipts are stored as a
timestamp. Voice notes are recorded in your browser and sent as base64 audio (up to
1.2 MB / 2 minutes). Do not send sensitive information in messages.

## Friends, presence and world hosting

Friend usernames, online status, hosting status and world codes are stored so
your friends can see them and join your world. When you host a Minecraft world for
a friend, the Minecraft connection between you and your friend is relayed in real
time through Mono's Cloudflare Durable Object WebSocket relay. The relay forwards
the encrypted or unencrypted Minecraft protocol bytes between the two players and
does not store or inspect the gameplay traffic. World relay rooms expire after 12
hours or when you stop hosting.

## Shared skins and public content

If you publish a skin or cape to Mono's shared skin service, the texture is public
and can be downloaded by other Mono players. The launcher's update checker contacts
GitHub to look for signed releases.

## Third parties

Mono relies on Cloudflare (hosted account API, database and world relay), GitHub
(releases, updates and the project website) and, only if you choose Google
sign-in, Google (authentication). We do not share data with advertisers or data
brokers, and we do not sell personal information. We may disclose information if
required by law or to protect the service from abuse.

## Security and retention

Passwords are hashed with PBKDF2-HMAC-SHA256 and a random per-password salt.
Traffic to Mono's hosted services uses HTTPS/WSS. Account data is kept while your
Mono Account exists; messages expire after 30 days; world rooms expire after 12
hours or when stopped. No method of transmission or storage is completely secure.

## Your choices

You can remove accounts from this PC in Accounts, lock a session at any time, stop
sharing a world, remove friends, and avoid Google sign-in by using a username and
password. To request deletion of a hosted Mono Account and its stored data, open
an issue at https://github.com/Tukkoez/mono-launcher/issues (do not include your
password). We will verify ownership through the account before deleting it.

## Changes

If this policy changes materially, we will update this page and its effective
date. Continued use of Mono's hosted features after an update means you accept the
revised policy.

## Contact

Questions about privacy can be raised at
https://github.com/Tukkoez/mono-launcher/issues.
