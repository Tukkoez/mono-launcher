# Mono Launcher Privacy Policy

**Effective date:** 18 December 2026

Mono Launcher is a local desktop application. Mono takes no player data: we do
not collect gameplay information, analytics, telemetry, advertising or tracking,
and we do not sell or rent player data. The only connections that pass through
Mono's FriendsMod backend (the hosted Cloudflare service, or any backend you
configure) are those needed for accounts, friends, messages and presence/host
address publishing. When you host a world for a friend, the Minecraft connection
goes directly between your PC and your friend's PC — not through Mono's servers.
This policy explains the limited information involved.

## What stays on your PC

- Instances, worlds, screenshots, settings and launcher logs stay in Mono's
  local app data folder. They are not uploaded; hosting a world only publishes
  its address to your accepted friends, and the world itself stays on your PC.
- Hosted Mono Account passwords and session tokens are never written to disk by
  Mono Launcher. A session token is kept only in the launcher's (and the launched
  game's) memory for the current run, so you sign in again after closing the
  launcher. FriendsMod's config file stores only the backend URL and last
  username.
- The launcher keeps a small local record of which Mono Accounts you have used
  on this PC (username, UUID and which account was active).

## Hosted Mono Accounts

When you create or sign in to a Mono Account, the backend stores:

- your username and player UUID (derived from your username);
- a salted password hash — never the password itself;
- hashes of session tokens (raw session tokens are never stored on the server),
  plus session expiry times on the hosted Worker;
- a short "last seen" timestamp used to show whether you are online;
- your friends list and pending friend requests;
- while you are hosting, your hosting status and direct host address.

If you choose Google sign-in, Google handles authentication and Mono receives
your Google account ID and email address to create or match your Mono Account,
along with the same account fields above. Mono never receives your Google
password.

## Messages and voice notes

Text messages and voice notes sent to accepted friends are stored temporarily
on the backend so they can be delivered and synced across devices. Messages are
kept for up to 30 days and then deleted. Read receipts are stored as a timestamp.
Voice notes are recorded in the launcher and sent as base64 audio (up to 1.2 MB /
2 minutes). Text messages may also be queued in FriendsMod's temporary in-game
inbox for delivery to the mod. Do not send sensitive information in messages.

## Friends, presence and direct world hosting

Friend usernames, online status, hosting status and your direct host address
(public IP and port, or an address you publish) are stored so accepted friends
can see them and join your world. When you host a Minecraft world, your friend's
Minecraft client connects directly to that address using Minecraft's own
protocol. Gameplay traffic is not relayed through, stored by or inspected by
Mono's servers. Your host address is cleared when you stop hosting or sign out.
Because the connection is direct, your host address is visible to accepted
friends while hosting, and your network must allow the connection (for example
via router TCP port forwarding).

## Third parties and updates

Mono relies on Cloudflare (hosted accounts/friends backend and database), GitHub
(releases, updates and the project website) and, only if you choose Google
sign-in, Google (authentication). Mono's update checker contacts GitHub to look
for signed releases. We do not share data with advertisers or data brokers, and
we do not sell personal information. We may disclose information if required by
law or to protect the service from abuse.

## Security and retention

Passwords are stored as salted hashes: PBKDF2-HMAC-SHA256 on the hosted Worker
and scrypt on the canonical self-hosted Node backend. Traffic to Mono's hosted
backend uses HTTPS. Account data is kept while your Mono Account exists; messages
expire after 30 days; hosting status and host address are cleared when you stop
hosting or sign out. No method of transmission or storage is completely secure.

## Your choices

You can remove accounts from this PC in Accounts, lock a session at any time, stop
hosting a world, remove friends, and avoid Google sign-in by using a username and
password. Operators can self-host the Node backend instead of using Mono's
hosted service. To request deletion of a hosted Mono Account and its stored data,
open an issue at https://github.com/Tukkoez/mono-launcher/issues (do not include
your password). We will verify ownership through the account before deleting it.

## Changes

If this policy changes materially, we will update this page and its effective
date. Continued use of Mono's hosted features after an update means you accept the
revised policy.

## Contact

Questions about privacy can be raised at
https://github.com/Tukkoez/mono-launcher/issues.
