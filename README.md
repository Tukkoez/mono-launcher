# Mono Launcher

A monochrome Minecraft launcher that stays out of the way.

Tauri 2 (Rust) · React · TypeScript · `skinview3d` · one bundled first-party Fabric mod

[Website](website/) · [Publishing guide](docs/PUBLISHING.md) · [Privacy policy](PRIVACY.md) · [Accounts API](services/accounts-api/) · [Skin server](services/skin-api/) · [Releases](https://github.com/Tukkoez/mono-launcher/releases)

> **Status:** v0.3.0 Beta. Linux (including Arch/CachyOS) is the main
> development platform; Windows, macOS and Arch/CachyOS installers are built by
> GitHub Actions. Expect rough edges, and back up worlds before testing new
> setups.

## What it does

- **Instances are truly isolated.** Each one lives in its own
  `<data>/instances/<id>/.minecraft` folder with its own mods, configs, worlds,
  resource packs, shaders, Java path, JVM args and RAM limit. Duplicate, import
  or export a Mono `.zip` backup, or delete one without touching the others.
- **A real launch pipeline.** Java discovery or managed runtime install, loader
  setup for Vanilla, Fabric, Quilt, Forge and NeoForge, native extraction, asset
  indexing, classpath construction, live logs, stop/cancel and clean
  process-tree shutdown.
- **One first-party Mono mod, no downloaded mods.** Mono bundles its own Fabric
  mod (Minecraft 1.21.1) and injects it on Vanilla, Fabric and Quilt instances.
  It verifies a short-lived Mono mod token at launch and adds in-game
  optimizations, the friend list, chat and first-party world hosting. It is not
  required to launch: unsupported versions and loaders start normally with Mono
  features disabled and an explanation in the log. Nothing is fetched from
  third-party mod hosts.
- **Hosted Mono Accounts with passwords and Google sign-in.** Accounts live on
  Mono's Cloudflare Worker + D1 service with mandatory passwords
  (PBKDF2-SHA256, hashed session tokens, 30-day sessions) and sync across PCs.
  Session tokens stay only in the launcher's Rust memory, so restarting or
  locking an account requires the password again. Google sign-in uses a
  loopback OAuth browser flow when Google credentials are configured on the
  Worker. Accounts are still offline-mode Java profiles (offline UUIDs), so
  servers that allow offline mode work as before. Legacy v0.2 local profiles are
  shown read-only and can be moved in Accounts.
- **Friends, presence and messaging.** Add friends by Mono username, accept
  requests and see who is online. Chat uses text messages and recorded voice
  notes, with unread counts, read receipts and history synced through the hosted
  account. Messages are retained for up to 30 days.
- **First-party world hosting.** From Friends, the in-game F8 Mono screen or
  `/mono host`, open a loaded singleplayer world to LAN and get an `ABCD-1234`
  world code. Friends join with that code from their Friends page. Gameplay TCP
  traffic is relayed over a Cloudflare Durable Object WebSocket relay paired to
  the host and one friend, with no port forwarding. Requires Minecraft 1.21.1 on
  Vanilla, Fabric or Quilt.
- **Mono Boost performance profile.** Applies tuned G1GC JVM flags and marks the
  instance for the bundled mod's optimizations (unfocused FPS cap and distant
  entity culling). Existing mods stay untouched and nothing is downloaded.
- **Skins that other Mono players can see.** Local textures are staged into
  `<instance>/.minecraft/config/mono/{skins,capes}/<Player>.png` on every launch
  and loaded by the bundled Mono mod. Mono's hosted skin service is preconfigured
  so other Mono players see shared skins and capes in-game without a third-party
  skin mod.
- **Signed automatic updates.** Mono checks GitHub Releases using the Tauri
  updater plugin and a signed `latest.json` with minisign verification. AppImage,
  `.deb`, `.rpm`, NSIS installers and macOS `.app` bundles can download, verify,
  install and restart in place. Arch/CachyOS pacman packages, MSI installs and
  other formats detect updates and open the release page instead.
- **Small by design.** Networking, caching, hashing and filesystem work live in
  Rust. Downloads stream to `.part` files with incremental hashing. Heavy pages
  and the 3D skin viewer are lazy-loaded, and the UI keeps no large JSON in the
  webview. The launcher takes no player data; Mono's servers only relay the
  connections needed for accounts, messaging, shared skins and hosted worlds.
- **Monochrome UI, customizable.** Dark and light themes, four optional accent
  palettes (Mono Green, Aqua, Violet, Amber) or strict monochrome, a custom
  themed title bar, first-run onboarding, Minecraft Ten/Five typography, a
  Minecraft news feed, an error boundary and keyboard focus states.

## Requirements

- Node.js 20+
- Rust stable
- Tauri 2 system dependencies
- JDK 21 and Gradle (only for rebuilding the bundled Mono mod)

Linux (Debian/Ubuntu):

```bash
sudo apt install libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev \
  build-essential curl wget file libssl-dev libayatana-appindicator3-dev
```

Arch Linux / CachyOS:

```bash
sudo pacman -S --needed base-devel webkit2gtk-4.1 gtk3 librsvg curl wget \
  file openssl rust nodejs npm
```

macOS: Xcode command line tools. Windows: Microsoft C++ Build Tools and
WebView2 (installed by default on Windows 10/11). See the
[Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for details.

## Develop

```bash
npm install
npm run tauri dev
```

Frontend only (Vite, no Tauri commands available):

```bash
npm run dev
```

Rebuild the bundled Mono mod (Minecraft 1.21.1, Java 21) and copy it into the
Tauri resources:

```bash
./mono-mod/gradlew -p mono-mod clean build
cp mono-mod/build/libs/mono-mod-0.3.0.jar src-tauri/resources/mono-mod.jar
```

The release workflow builds the mod automatically. The hosted accounts Worker
tests run with:

```bash
node --check services/accounts-api/src/index.js
node services/accounts-api/test.mjs
```

## Build installers

```bash
npm run tauri build
```

Bundles land in `src-tauri/target/release/bundle/`. The GitHub release workflow
builds the Mono mod with JDK 21, then builds `.msi`/`.exe` on Windows, a
universal `.dmg` on macOS, `.AppImage`/`.deb`/`.rpm` on Ubuntu, and a native
Arch/CachyOS `.pkg.tar.zst` package on Arch Linux. Update bundles are signed
with `TAURI_SIGNING_PRIVATE_KEY` and published with `latest.json`.

To build and test the Arch/CachyOS package locally:

```bash
npm run tauri build -- --bundles pacman --ci
cd src-tauri/target/release/bundle/pacman
makepkg --noconfirm
sudo pacman -U mono-launcher-bin-*.pkg.tar.zst
```

Tauri's `pacman` target prepares an AUR-style `PKGBUILD` plus payload archive;
`makepkg` turns those into the installable `.pkg.tar.zst` that is attached to
each release. On Arch-based systems prefer the native package over the AppImage
so WebKit and system libraries stay in sync with your rolling release.

## Data locations

| Platform | Root |
| --- | --- |
| Linux | `~/.local/share/app.mono.launcher` |
| macOS | `~/Library/Application Support/app.mono.launcher` |
| Windows | `%APPDATA%\app.mono.launcher` |

Inside the root:

```
accounts.json          metadata for hosted Mono Accounts used on this PC
accounts.legacy-backup.json  archived v0.2 local profiles, if any
settings.json          skin service URL/key, welcome state
instances/<id>/        per-instance metadata and .minecraft
shared/                Minecraft versions, libraries, assets, runtimes
cache/                 version/news metadata
profile_skins/         cached local skin textures
profile_capes/         cached local cape textures
```

Passwords, session tokens and mod tokens are never persisted by the launcher;
the launcher only keeps account metadata and cached textures on disk.

## Accounts, friends and hosted services

- **Hosted accounts** are served by [`services/accounts-api`](services/accounts-api/),
  a Cloudflare Worker with D1 and a Durable Object for world relays. Password
  hashing uses PBKDF2-HMAC-SHA256 with a random salt; only hashes of session
  tokens are stored. Sign-in tokens live only in Rust memory for the current run.
- **Google sign-in** calls `/api/auth/google/exchange` on the Worker and uses a
  loopback browser OAuth flow in the launcher. It remains disabled with a clear
  message until `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are configured on
  the Worker and the redirect URI is authorized in Google Cloud.
- **Mod tokens** are issued by the Worker (`POST /api/mod/token`) as
  HMAC-signed, account-bound, short-lived tokens. The Mono mod sends its token to
  the Worker so friends, chat and world features cannot be used by impostors or
  non-Mono clients. The mod token cannot log out, change passwords or mint new
  tokens.
- **Messages** are stored temporarily in D1 (text up to 4000 characters; voice
  notes up to 1.2 MB / 2 minutes). Unread counts and read receipts sync across
  devices; messages expire after 30 days.
- **World hosting** creates a `world_rooms` entry and a Durable Object
  WebSocket relay room. The mod bridges the Minecraft TCP stream over the relay;
  Mono does not store or inspect gameplay traffic. Rooms expire after 12 hours
  or when hosting stops.

Deploying your own accounts Worker, including required D1 migrations and
secrets, is documented in [`services/accounts-api/README.md`](services/accounts-api/README.md).

## Skin sharing

Local skins work immediately with no server:

1. Open **Skins**, choose a classic/slim texture and a cape.
2. Apply it to the active account/instance.
3. Mono stages `config/mono/{skins,capes}/<Player>.png` inside the instance and
   the bundled Mono mod loads it in-game.

For skins that other players can see:

1. Mono points at its hosted skin service by default. Viewing shared skins needs
   no setup; to publish from a PC, paste the upload key in **Settings → Skin
   sharing** (leave it empty for read-only viewing).
2. On **Skins**, enable **Share with other Mono players** before applying.
3. Applying uploads the active account's skin and cape under its player name.

The upload key can overwrite any player's texture on the shared server, so only
share it with people you trust. To run your own server instead, deploy the
Cloudflare Worker in [`services/skin-api`](services/skin-api/) and paste its URL
and key into **Settings → Skin sharing**.

Shared skins are fetched by the bundled Mono mod only while a validated Mono
session is active, and only for accepted Mono friends on the configured skin
service. Plain vanilla clients outside Mono cannot display custom skins — that
is a Minecraft limitation.

## Bundled Mono mod

The mod lives in [`mono-mod/`](mono-mod/) and targets Minecraft 1.21.1, Fabric
Loader 0.16.5 and Java 21 with no Fabric API dependency. The launcher passes the
bundled jar with `-Dfabric.addMods=<jar>` and supplies `-Dmono.api`,
`-Dmono.token`, `-Dmono.username`, `-Dmono.uuid`, `-Dmono.controlPort`,
`-Dmono.controlToken`, optional `-Dmono.skinApi` and optional `-Dmono.joinCode`.
Vanilla 1.21.1 instances get a launch-time Fabric layer; Forge, NeoForge and other
Minecraft versions launch without the mod and print an explanation to the game
log. If the mod jar or token is missing, the game still launches and the mod
degrades gracefully with its features disabled.

In game, press **F8** to open the Mono screen (friends, hosting and join code)
or use `/mono` chat commands. All Mono features are gated on a validated mod
token from the hosted accounts service.

## Project layout

```
src/                  React UI (pages are lazy-loaded)
  lib/                typed command wrappers, launch state, formatting
  components/         titlebar, dialogs, onboarding, toasts, 3D preview, error boundary
src-tauri/src/        Rust core
  launch.rs           Java, loader, mod injection, assets, process lifecycle
  boost.rs            Mono Boost JVM flags and instance tuning
  content.rs          Mono .zip instance import/export
  instances.rs        instance model, validation, isolation
  accounts.rs         hosted Mono Accounts, sessions, Google sign-in
  friends.rs          friends, presence and messaging proxy
  world.rs            loopback control for first-party world hosting
  csl.rs              first-party local skin staging
  skinshare.rs        upload to Mono's shared skin service
  net.rs              streamed verified downloads
  settings.rs         global launcher settings
  updates.rs          Tauri updater + release-page fallback
mono-mod/              bundled first-party Fabric mod (MC 1.21.1)
services/accounts-api/  Cloudflare Worker + D1 + Durable Object relay
services/skin-api/      Cloudflare Worker + KV skin service
website/              static landing page (GitHub Pages)
docs/PUBLISHING.md    release + website checklist
PRIVACY.md            privacy policy (also website/privacy.html)
LICENSE               Creative Commons Attribution 4.0 International
```

## Limitations

- **The bundled Mono mod supports Minecraft 1.21.1 only** on Vanilla, Fabric
  and Quilt. Other versions and Forge/NeoForge launch normally without Mono's
  in-game features; the launcher writes an explanation to the game log. A
  matching `mono-mod` build would be needed to extend support.
- **Hosted accounts are first-party offline profiles.** Microsoft/Mojang
  sign-in is not implemented, so official skins, capes, Realms and online-mode
  servers are not available. Offline UUIDs match Java's offline UUID algorithm.
- **Mono's servers are involved in social features.** Accounts, friends,
  messages, shared skins and hosted worlds go through Cloudflare Workers; world
  connections pass through Mono's relay so players can reach each other without
  port forwarding. Mono does not collect player gameplay data and does not store
  or inspect relayed gameplay traffic. See [`PRIVACY.md`](PRIVACY.md).
- **Google sign-in requires configuration.** The UI is present, but sign-in
  shows a clear message until Google OAuth credentials are added to the Worker.
- **Some package formats cannot self-update.** Arch/CachyOS pacman packages,
  MSI installs and unsupported formats open the release page. The release page
  always contains the latest installers.
- **Builds are unsigned.** Windows SmartScreen and macOS Gatekeeper will warn
  until signing/notarization certificates are configured.
- **Cross-platform CI, Linux-first testing.** Windows and macOS builds are
  produced on every release but receive less manual testing, and macOS DMG
  builds can be delayed by runner availability.

## Publishing

Everything needed to publish is in [`docs/PUBLISHING.md`](docs/PUBLISHING.md):
tagging a release, signing keys, the hosted accounts Worker, enabling GitHub
Pages, deploying the skin server and the post-release checklist.

## License

Mono Launcher is open source under the
[Creative Commons Attribution 4.0 International License](LICENSE)
(SPDX: `CC-BY-4.0`), with credit to **Tukkoez**. You may share and adapt the
project for any purpose, including commercially, as long as you give appropriate
credit to Tukkoez and link to the license.

Mono is not affiliated with Mojang or Microsoft. Minecraft is a trademark of
Mojang AB.
