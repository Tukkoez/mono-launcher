# Mono Launcher Privacy Policy

**Effective date:** 24 December 2026

Mono Launcher is a local desktop application. Mono takes no player data: we do
not collect gameplay information, analytics, telemetry, advertising or tracking,
and we do not sell or rent player data. The only connections that pass through
Mono's FriendsMod backend (the hosted Cloudflare service, or any backend you
configure) are those needed for accounts, custom skins and capes, friends, messages and
presence/host address publishing. When you host a world for a friend, the Minecraft connection
goes directly between your PC and your friend's PC — not through Mono's servers.
This policy explains the limited information involved.

## What stays on your PC

- Instances, worlds, screenshots, settings and launcher logs stay in Mono's
  local app data folder. They are not uploaded; hosting a world only publishes
  its address to your accepted friends, and the world itself stays on your PC.
  Mods downloaded for an Optimized modpack or imported `.mrpack` stay inside
  that instance's `mods` folder.
- Mono Account session tokens are stored in your operating system's secure
  credential store (for example Secret Service/KWallet on Linux, Keychain on
  macOS, or Credential Manager on Windows) so you stay signed in when you
  restart Mono Launcher. They are never written to `accounts.json` or any plain
  launcher file, and are loaded into the launcher's (and the launched game's)
  memory only at runtime. Signing out or removing the account deletes the token
  from the OS keychain and signs the session out on the backend. If no OS
  credential store is available, the token is kept in memory only for the
  current run. FriendsMod's config file stores only the backend URL, last
  username and in-game UI preferences (theme, accent, backdrop dim, frosted blur,
  rounded panels, HUD toggle/corner/widgets and setup completion); session tokens
  are never saved.
- The launcher keeps a small local record of which Mono Accounts you have used
  on this PC (permanent Mono username, Google account email used only to show a
  masked address like `t••••@gmail.com` in the sidebar, separate Minecraft
  player name, player UUID, skin model/timestamp, cape timestamp and which
  account was active), plus
  cached copies of each account's custom skin PNG in `skins/<account-id>.png` and
  custom cape PNG in `capes/<account-id>.png` for preview and in-game use. The
  game's in-game Skin tab also keeps its own applied skin and cape copies in
  `<instance>/.minecraft/config/friendsmod-skin.png` and
  `config/friendsmod-cape.png`, with model sidecars and local clear markers, so a
  look applied or removed while signed out persists on this PC. Changing a
  Minecraft name updates that local record and the stored UUID; removing a skin,
  cape or account deletes the cached files.

## Hosted Mono Accounts

Mono Accounts are Google-only. When you continue with Google, Google handles
authentication in your browser and Mono receives your Google account ID and
email address to create or match your Mono Account, and returns that address to
the signed-in app so the sidebar can show it masked. Mono never receives your
Google password. The backend stores:

- your Google account ID and email address;
- your permanent Mono username (derived from the local part of your Google
  email, or the requested username when moving a legacy profile);
- your Minecraft player name (separate from your Mono username, editable in
  Accounts, and checked so it cannot match another Mono user's username or
  Minecraft name) and the offline player UUID derived from it;
- if you set one, your custom Minecraft skin — a 64x64 PNG (up to 128 KB),
  its `classic` or `slim` model and the time it was last updated — and/or your
  custom cape — a 64x32 PNG (up to 128 KB) and its update time — which are
  served publicly so other Mono players can see them (see below);
- hashes of session tokens (raw session tokens are never stored on the server),
  plus session expiry times on the hosted Worker;
- a short "last seen" timestamp used to show whether you are online;
- your friends list and pending friend requests;
- while you are hosting, your hosting status and direct host address.

Mono does not store a Mono Account password or password hash. Old password
sign-in routes have been removed (`410 Gone`) and the hosted database no longer
stores password hashes.

## Messages and voice notes

Text messages and voice notes sent to accepted friends are stored temporarily
on the backend so they can be delivered and synced across devices. Messages are
kept for up to 30 days and then deleted. Read receipts are stored as a timestamp.
Voice notes are recorded in the launcher and sent as base64 audio (up to 1.2 MB /
2 minutes). Text messages may also be queued in FriendsMod's temporary in-game
inbox for delivery to the mod. Do not send sensitive information in messages.

## Custom skins and capes (public)

A custom Minecraft skin and cape are optional. If you upload them, Mono stores
the 64x64 skin PNG and its model, and the 64x32 cape PNG, on the backend and
serves them from the public endpoints `GET /skins/<name>` and `GET /capes/<name>`
(using your Mono username or Minecraft name, with or without a `.png` suffix).
Anyone — including friends running Mono/FriendsMod in game — can download them
without signing in, so do not upload anything private, personal or that you do
not want publicly displayed. Removing a skin or cape in the Skin tab, or from
the in-game Mono Skin tab while signed in, deletes the stored PNG from the
backend (`skin_updated_at`/`cape_updated_at` reset to 0 and the skin model
returns to `classic`) and deletes the local cached copy; Mono Launcher also
refreshes its cache from the public endpoints after the game exits. The game's
own local copies are deleted too when removed in game. Your Minecraft player
name and Mono username are included in those public responses and in friends'
lists so others can match looks to players.

## Friends, presence and direct world hosting

Friend usernames, Minecraft player names, skin and cape metadata, online status,
hosting status and your direct host address (public IP and port, or an address you
publish) are stored so accepted friends
can see them and join your world. When you host a Minecraft world, your friend's
Minecraft client connects directly to that address using Minecraft's own
protocol. Gameplay traffic is not relayed through, stored by or inspected by
Mono's servers. Your host address is cleared when you stop hosting or sign out.
Because the connection is direct, your host address is visible to accepted
friends while hosting, and your network must allow the connection (for example
via router TCP port forwarding).

## Third parties, updates and mod downloads

Mono relies on Cloudflare (hosted accounts/friends backend and database), GitHub
(releases, updates and the project website), Google (authentication when you
sign in to a Mono Account) and, only when you choose to create an Optimized
modpack, create or launch a Mono instance that needs the OneClient pack, or
import/export a `.mrpack`, Modrinth (its API and CDN for mod metadata and file
downloads). Creating an Optimized modpack asks Modrinth for compatible Fabric
1.21.1 versions, and Mono instances first check a local `oneclientstuff/`
folder for that Minecraft version before downloading the matching OneClient
pack from Modrinth; those requests include normal web request data such as your
IP address and Mono's launcher User-Agent, but not your Mono Account token,
username or email. Imported `.mrpack` files may reference other download hosts
listed inside the pack and fetch those files when you import the pack. Mono's
update checker contacts GitHub to look for signed releases. We do not share data
with advertisers or data brokers, and we do not sell personal information. We
may disclose information if required by law or to protect the service from
abuse.

## Security and retention

Mono does not store passwords; authentication is delegated to Google, and the
backend stores only Google's account ID, your email address, account fields and
hashes of session tokens. On your PC, the active session token is protected by
your operating system's credential store rather than stored in Mono's local
files. Traffic to Mono's hosted backend uses HTTPS. Account
data (including any custom skin or cape) is kept while your Mono Account exists
or until you remove it; messages expire after 30 days; hosting status and host
address are cleared when you stop hosting or sign out.
No method of transmission or storage is completely secure.

## Your choices

You can remove accounts from this PC in Accounts, sign out at any time, stop
hosting a world and remove friends. Operators can self-host the Node backend
instead of using Mono's hosted service. To request deletion of a hosted Mono
Account and its stored data, open an issue at
https://github.com/Tukkoez/mono-launcher/issues. We will verify ownership through
the linked Google account before deleting it.

## Changes

If this policy changes materially, we will update this page and its effective
date. Continued use of Mono's hosted features after an update means you accept the
revised policy.

## Contact

Questions about privacy can be raised at
https://github.com/Tukkoez/mono-launcher/issues.
