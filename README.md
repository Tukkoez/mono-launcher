# Mono Launcher

A clean black & white Minecraft launcher that stays out of the way.

Tauri 2 (Rust) · React · TypeScript · two bundled first-party Fabric mods (FriendsMod + MonoOptimise)

[Website](website/) · [Publishing guide](docs/PUBLISHING.md) · [Privacy policy](PRIVACY.md) · [Accounts API](services/accounts-api/) · [FriendsMod](monolauncherfriendmod/friendsmod/) · [Releases](https://github.com/Tukkoez/mono-launcher/releases)

> **Status:** v0.3.0 Beta. Linux (including Arch/CachyOS) is the main
> development platform; Windows, macOS and Arch/CachyOS installers are built by
> GitHub Actions. Expect rough edges, and back up worlds before testing new
> setups.

## What it does

- **Instances are truly isolated.** Each one lives in its own
  `<data>/instances/<id>/.minecraft` folder with its own mods, configs, worlds,
  resource packs, shaders, Java path, JVM args and RAM limit. Duplicate, import
  or export a Mono `.zip` backup or Modrinth `.mrpack`, or delete one without
  touching the others. Open the resource pack, mods, worlds, config or instance
  folder straight from Instances or Settings — missing folders are created for
  you.
- **A real launch pipeline for every Minecraft version.** Java discovery or
  managed runtime install (including Java 25 for 26.x), loader setup for Mono
  (OneClient on Fabric), Vanilla, Fabric, Quilt, Forge and NeoForge, native
  extraction, asset indexing, classpath construction, live logs, stop/cancel and
  clean process-tree shutdown.
- **OneClient on Mono.** Create a **Mono** instance for any Minecraft version:
  Mono resolves Fabric for that version and installs the OneClient modpack
  matching it — from a local `oneclientstuff/` folder when present for that
  version (for example Minecraft 26.3), otherwise straight from Modrinth's
  OneClient pack — including its mods, shaderpacks and config overrides.
- **Two first-party bundled mods.** Mono ships
  [FriendsMod](monolauncherfriendmod/friendsmod/) and
  [MonoOptimise](monolauncherfriendmod/monooptimise/) (plus Fabric API) and
  injects them on Minecraft 1.21.1 Vanilla, Fabric and Quilt instances. FriendsMod
  adds a centered Mono in-game menu (Home, Friends, Skin, Appearance, Boost —
  Right Shift, `/mono ui`, or the first-run setup screen): a rounded dark glass
  window over the blurred vanilla panorama or world with a sidebar, grouped
  navigation, header search, category chips, cards and toggle rows. Home shows the
  player's live avatar, hosting controls plus friend requests and online/offline
  friends with actions. The dedicated Skin tab has a live player preview,
  front/back flip, classic/slim toggle and 64x64 skin + 64x32 cape import from a
  file picker, drag-and-drop or path. Appearance includes Mono B&W, PolyGlass Blue,
  Mono Light and PolyGlass Light themes, eight accents, backdrop dim, blur, rounded panels and HUD widgets, and a
  first-run setup replays from there. Both mods are skipped when
  the instance's `mods` folder already supplies the same mod id. Unsupported
  versions and loaders launch normally with Mono's in-game features disabled and
  an explanation in the log. Mono installs OneClient from `oneclientstuff/` or
  Modrinth for Mono instances; it downloads nothing else from third-party mod
  hosts unless you explicitly create an Optimized modpack or import a `.mrpack`.
- **Hosted Mono Accounts with Google sign-in only.** Accounts live on Mono's
  FriendsMod-compatible backend (Cloudflare Worker + D1; the canonical
  zero-dependency Node backend is included in the repository). There are no Mono
  passwords: Google handles sign-in through a loopback OAuth browser flow, and
  the backend verifies Google's ID token before matching or creating the account.
  The backend stores your Google account ID and email address plus a permanent
  Mono username (derived from your email, or preserved when moving a legacy
  profile). Your Minecraft player name is a separate, editable identity (it
  starts as your Mono username and is changed in Accounts); it can never match
  another Mono user's username or Minecraft name. The backend also stores a
  deterministic offline player UUID derived from your Minecraft name — never a
  password. Session tokens are kept in your OS credential store (Secret
  Service/KWallet on Linux, Keychain on macOS, Credential Manager on Windows),
  never in `accounts.json`, so you stay signed in after restarting the launcher.
  Signing out or removing the account clears the stored token and invalidates
  the session on the backend; if no OS keychain is available, sign-in works for
  the current run and you continue with Google again after restarting. The
  sidebar shows your Mono username above a masked Google email (for example
  `t••••@gmail.com`); the address itself is never displayed in full by the UI.
  The backend also stores an optional custom Minecraft skin: a 64x64 PNG (up to
  128 KB) with a `classic` or `slim` model, plus an optional 64x32 PNG cape (up to
  128 KB). Skins and capes are cached locally, injected into FriendsMod in-game,
  and served publicly from `GET /skins/<name>` and `GET /capes/<name>` so friends
  can see them too. The launcher's Skin tab previews both in a sharp WebGL 3D
  player model with Idle/Walk animation, outer-layer toggles (hat, jacket,
  sleeves, pants), Classic/Slim arms, cape/elytra preview, drag-to-rotate and
  zoom, plus upload/remove controls. The browser
  callback only reports success after the account is exchanged and saved; pending
  sign-ins can be cancelled from the launcher, which immediately resets the
  busy/error state.
  Google sign-in shows a clear "not configured yet" message until Google OAuth
  credentials are set on the backend. Mono Accounts are offline-mode Java
  profiles (offline UUIDs), so servers that allow offline mode work as before.
  First-run shows Continue with Google; once you have an account, adding another
  uses the plus button in Accounts. Legacy v0.2 local profiles are shown
  read-only and can be moved to a hosted account with the same Mono username
  and UUID.
- **Friends, presence and messaging on every version.** Add friends by Mono
  username, accept requests and see who is online, what Minecraft name they use
  and their skin avatar. Chat uses text messages and recorded voice notes, with
  unread counts, read receipts and history synced through the backend. Messages
  are retained for up to 30 days. Friend lists, requests, presence, text chat
  and voice notes work from Mono Launcher on every Minecraft version; the same
  account/session is passed to FriendsMod in memory at launch, so in-game
  commands work on 1.21.1 Vanilla, Fabric, Quilt and Mono too. Only world
  hosting and joining inside Minecraft is limited to those 1.21.1 loaders (see
  Limitations).
- **Direct friend world hosting.** From the Friends page (or in-game `/host`),
  open a loaded singleplayer world to LAN and publish its direct host address
  (`IP:port`) to your accepted friends. Friends join by username from their
  Friends page (or `/joinf <name>`), and Minecraft connects directly from the
  joining player's PC to the host. Gameplay traffic does not pass through Mono's
  servers or any relay; the host may need to forward the Minecraft TCP port or
  use a reachable address. Requires Minecraft 1.21.1 on Vanilla, Fabric, Quilt
  or Mono.
- **Mono Optimise performance profile.** Mono Boost applies tuned G1GC JVM
  flags (including `-XX:+UseStringDeduplication`) and turns on MonoOptimise's
  high-distance FPS preset at launch
  (particles, clouds, vsync, entity shadows, fast graphics and similar options)
  while keeping render distance at 16 chunks and simulation distance at 12 by
  default — both adjustable per instance from 4–32 chunks. `/mono boost` and
  `/mono restore` are available in game. Existing mods stay untouched and Mono
  Boost itself downloads nothing.
- **Optimized modpack builder (Fast Client-style stack).** Instances →
  **Optimized modpack** creates a new Fabric 1.21.1 instance in one step: it
  resolves Mono's curated performance mods (Sodium, Sodium Extra, Lithium,
  Ferrite Core, ImmediatelyFast, Entity Culling, Dynamic FPS, MoreCulling,
  BadOptimizations, Krypton, ModernFix, Noisium, C2ME, ThreadTweak, Clumps,
  Enhanced Block Entities, Cull Less Leaves and Fabric API) plus required
  dependencies from Modrinth, downloads each jar from Modrinth's CDN with SHA-1
  verification, writes the tuned JVM flags and render distance, and records the
  pack in `modpack.json`. You can export any instance
  as a Modrinth `.mrpack` (configs/mods in overrides, no worlds/logs) and import
  `.mrpack` files back. Nothing is downloaded until you confirm the dialog.
- **Signed automatic updates.** Mono checks GitHub Releases using the Tauri
  updater plugin and a signed `latest.json` with minisign verification. AppImage,
  `.deb`, `.rpm`, NSIS installers and macOS `.app` bundles can download, verify,
  install and restart in place. Arch/CachyOS pacman packages, MSI installs and
  other formats detect updates and open the release page instead.
- **First-run setup and in-game HUD.** FriendsMod opens a short setup on first
  use to pick a theme, accent, backdrop dim/blur/panels and HUD widgets, then
  stays out of the way. Right Shift toggles the menu and the optional HUD can show
  FPS, coordinates, ping and keystrokes in a corner inside worlds.
- **Instant loading screen.** The native window stays hidden until the boot
  page has painted and then reveals the loading menu immediately, so there is no
  blank black window before Mono appears. A single bootstrap IPC call loads
  instances, accounts and settings together.
- **Small by design.** Networking, caching, hashing and filesystem work live in
  Rust. Downloads stream to `.part` files with incremental hashing. Pages are
  lazy-loaded, and the UI keeps no large JSON in the webview. Mono takes no
  player data: only account, skin/cape, friend, message and host-address
  connections pass through Mono's backend; hosted worlds connect directly between
  players. Modrinth's API and CDN are contacted only when you create or
  import/export a modpack.
- **Mono B&W UI, customizable.** Black and white with white glows is the
  default. Pick from Mono B&W, PolyGlass Blue (OneClient navy with blue glow),
  Mono Light and PolyGlass Light presets, choose any of eight accent palettes or
  any custom hex color, or build and save your own theme locally. A custom themed
  title bar, Inter and Outfit typography, Lucide icons, Motion animations,
  On/Off toggles, a skin/cape editor with 3D viewer, sidebar tab shortcuts
  (Alt+1…9), first-run onboarding whose completed steps collapse to check marks
  and disappears once all four are done, a Minecraft news feed, an error
  boundary and keyboard focus states round it out.

## Requirements

- Node.js 20+
- Rust stable
- Tauri 2 system dependencies
- JDK 21 (only for rebuilding the bundled FriendsMod and MonoOptimise mods; both
  directories include Gradle wrappers)

Linux (Debian/Ubuntu):

```bash
sudo apt install libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev \
  build-essential curl wget file libssl-dev libayatana-appindicator3-dev
```

Arch Linux / CachyOS:

```bash
sudo pacman -S --needed base-devel webkit2gtk-4.1 gtk3 librsvg curl wget \
  file openssl rust nodejs npm jdk21-openjdk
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

Rebuild the bundled mods (Minecraft 1.21.1, Java 21) and copy them into the
Tauri resources:

```bash
./monolauncherfriendmod/friendsmod/gradlew -p monolauncherfriendmod/friendsmod build --console=plain
./monolauncherfriendmod/monooptimise/gradlew -p monolauncherfriendmod/monooptimise build --console=plain
cp monolauncherfriendmod/friendsmod/build/libs/friendsmod-1.0.0.jar src-tauri/resources/friendsmod.jar
cp monolauncherfriendmod/monooptimise/build/libs/monooptimise-1.0.0.jar src-tauri/resources/monooptimise.jar
curl -fsSL -o src-tauri/resources/fabric-api.jar \
  "https://maven.fabricmc.net/net/fabricmc/fabric-api/fabric-api/0.105.0%2B1.21.1/fabric-api-0.105.0%2B1.21.1.jar"
```

The release workflow builds the mods and fetches Fabric API automatically. Tests
run with:

```bash
node --check monolauncherfriendmod/friendsmod/backend/server.js
node monolauncherfriendmod/friendsmod/backend/test.mjs
node --check services/accounts-api/src/index.js
node services/accounts-api/test.mjs
```

## Build installers

```bash
npm run tauri build
```

Bundles land in `src-tauri/target/release/bundle/`. The GitHub release workflow
builds FriendsMod and MonoOptimise with JDK 21, then builds `.msi`/`.exe` on
Windows, a universal `.dmg` on macOS, `.AppImage`/`.deb`/`.rpm` on Ubuntu, and a
native Arch/CachyOS `.pkg.tar.zst` package on Arch Linux. Update bundles are
signed with `TAURI_SIGNING_PRIVATE_KEY` and published with `latest.json`.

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
skins/<account-id>.png cached custom skin for preview and launch
capes/<account-id>.png cached custom cape for preview and launch
settings.json          global launcher settings and welcome state
instances/<id>/        per-instance metadata and .minecraft
shared/                Minecraft versions, libraries, assets, runtimes
cache/                 version/news metadata
```

The launcher's `accounts.json` holds account metadata only; active session
tokens are stored in the operating system's secure credential store rather than
in any plain launcher file. FriendsMod's own
`<instance>/.minecraft/config/friendsmod.json` stores only the backend URL, last
username and UI preferences (theme, accent, backdrop dim, frosted blur, panel
style, HUD toggle/corner and whether setup was completed) — the session token
and launch control token are passed as JVM system properties and live only in
memory for that game run.

## Accounts, friends and hosted services

- **Backends** speak the FriendsMod contract. The hosted project deployment is
  [`services/accounts-api`](services/accounts-api/), a Cloudflare Worker with
  D1. The canonical zero-dependency Node implementation is
  [`monolauncherfriendmod/friendsmod/backend/server.js`](monolauncherfriendmod/friendsmod/backend/server.js).
  Both implement `GET /config`, `POST /auth/google/exchange`, `POST /logout`,
  `GET /me`, `POST /me/minecraft`, `POST/DELETE /me/skin`, `GET /skins/:name`,
  `POST/DELETE /me/cape`, `GET /capes/:name`,
  `GET /friends`, `POST /friends/add|accept|remove`, `POST/GET /messages`,
  `POST/DELETE /host`, plus the launcher's non-destructive chat history and
  unread/read routes. Password routes (`POST /register`, `POST /login`,
  `POST /password`) return `410 Gone`. The launcher never calls the mod's
  destructive `GET /messages` inbox.
- **Hosted accounts are Google-only.** The backend stores your Google account
  ID, email address, permanent Mono username, separate editable Minecraft player
  name, the player UUID derived from that Minecraft name, optional custom skin
  PNG/model and optional custom cape PNG, friends, messages and host address; no
  password or password hash is stored. A saved skin or cape is publicly readable
  from `GET /skins/:name` or `GET /capes/:name` (Mono username or Minecraft name)
  so other Mono players and FriendsMod can display them in game. `POST /me/skin`
  accepts only a base64 64x64 PNG up to 128 KB and a `classic` or `slim` model;
  `POST /me/cape` accepts only a base64 64x32 PNG up to 128 KB; the matching
  `DELETE` routes remove them. `POST /me/minecraft`
  changes only the Minecraft name and rejects names already used by another
  Mono user as either their Mono username or Minecraft name (case-insensitive),
  with uniqueness also enforced in the database. Only SHA-256 hashes of session
  tokens are stored in the database and sessions last 30 days. The active
  session token lives in Rust memory while the launcher runs and is stored in
  the OS keychain between restarts; signing out removes it.
- **Google sign-in** uses `GET /config` and `POST /auth/google/exchange` on the
  backend with a loopback browser OAuth flow in the launcher. It stays disabled
  with a clear message until `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` from a
  Google Cloud Desktop app OAuth client are configured on the backend.
- **FriendsMod in game** receives the account token, backend URL, permanent Mono
  username and a random loopback control-bridge port/token through JVM
  properties at launch. Minecraft itself launches with the account's Minecraft
  player name and its offline UUID. When a custom skin or cape is cached, the
  launcher also passes `-Dfriendsmod.minecraftName`, `-Dfriendsmod.skin` (local
  PNG path), `-Dfriendsmod.skinModel` and `-Dfriendsmod.cape`; FriendsMod renders
  them for the local player and fetches other players' skins and capes from
  `GET /skins/:name` and `GET /capes/:name`. The in-game Skin tab can upload or
  remove the skin/cape through the same backend endpoints or apply them locally
  when signed out; FriendsMod keeps its own copy in the instance's
  `config/friendsmod-skin.png` and `config/friendsmod-cape.png` (with model
  sidecars and clear markers) so local changes persist across launches, and Mono
  Launcher syncs its cached `skins/<account-id>.png` and `capes/<account-id>.png`
  from the public endpoints when the game exits or the window regains focus. The
  launcher passes the account token to the game process in memory as a JVM system
  property so FriendsMod can use the same account for friends, messages, `/host`, `/unhost`
  and `/joinf`; its token is never saved to the mod's config file.
- **Messages** are stored temporarily (text up to 4000 characters; voice notes
  up to 1.2 MB / 2 minutes) for up to 30 days. Unread counts and read receipts
  sync across devices. Legacy mod text messages are also queued in the mod's
  destructive inbox for in-game delivery.
- **World hosting** stores the direct host address (`IP:port`) on the backend
  while you host; accepted friends see it in their friend list. Joining connects
  the friend's Minecraft client straight to the host — no Durable Object or
  WebSocket relay is involved. The address is cleared when you stop hosting or
  log out. The host may need router TCP port forwarding or another reachable
  address.

Deploying your own backend, including D1 migrations and Google OAuth secrets, is
documented in [`services/accounts-api/README.md`](services/accounts-api/README.md).

## Bundled mods

Both mods live under `monolauncherfriendmod/`, target Minecraft 1.21.1, Fabric
Loader 0.16.5 and Java 21, and require Fabric API (bundled as
`src-tauri/resources/fabric-api.jar`). FriendsMod provides the in-game Mono UI
(menu + first-run appearance setup + optional corner HUD) and exposes its API to
the launcher's UI and in-game commands; MonoOptimise stays a small launch-time
settings mod.

The launcher passes the bundled jars with `-Dfabric.addMods=<jar><sep><jar>...`
and supplies FriendsMod with `-Dfriendsmod.backend`,
`-Dfriendsmod.token`, `-Dfriendsmod.username`, `-Dfriendsmod.controlPort`,
`-Dfriendsmod.controlToken` and optional `-Dfriendsmod.autoJoin`; when Mono Boost
is enabled MonoOptimise receives `-Dmonooptimise.autoBoost=true`, plus
`-Dmonooptimise.viewDistance=<chunks>` and
`-Dmonooptimise.simulationDistance=<chunks>` from the instance (defaults 16 and
12). A bundled mod is skipped when the instance's `mods` folder already provides
its id (`fabric-api`, `friendsmod`, `monooptimise`), avoiding Fabric
duplicate-mod errors. Mods in the instance's `mods` folder (including the
Optimized modpack) load alongside the bundled mods. Vanilla 1.21.1 instances get
a launch-time Fabric layer without changing their files on disk; Forge, NeoForge
and other Minecraft versions launch without the bundled mods and print an
explanation to the game log.

In game, FriendsMod adds `/acc`, `/friend`, `/dm`, `/host`, `/unhost`, `/joinf`,
`/mono ui` and `/mono intro` commands plus the Right Shift menu keybind (rebindable
under Controls → Mono) and optional corner HUD; MonoOptimise adds `/mono boost` and
`/mono restore` (also in the menu's Boost tab).

## Project layout

```
src/                  React UI (pages are lazy-loaded)
  lib/                typed command wrappers, launch state, formatting
  components/         titlebar, dialogs, onboarding, toasts, avatar, error boundary
src-tauri/src/        Rust core
  launch.rs           Java, loader, mod injection, assets, process lifecycle
  clientpack.rs       OneClient modpack staging for Mono instances
  boost.rs            Mono Boost JVM flags and instance tuning
  modpack.rs          Optimized modpack creation and progress events
  modrinth.rs         Modrinth resolution for curated performance mods
  content.rs          Mono .zip and Modrinth .mrpack import/export
  instances.rs        instance model, validation, isolation
  accounts.rs         hosted accounts, sessions, Google sign-in
  friends.rs          friends, presence, chat/voice history and unread sync
  world.rs            loopback control for FriendsMod hosting/joining
  net.rs              streamed verified downloads
  settings.rs         global launcher settings
  updates.rs          Tauri updater + release-page fallback
monolauncherfriendmod/
  friendsmod/         bundled FriendsMod mod + canonical Node backend
  monooptimise/       bundled MonoOptimise mod
services/accounts-api/  Cloudflare Worker + D1 FriendsMod-compatible backend
website/              static landing page (GitHub Pages)
docs/PUBLISHING.md    release + website checklist
PRIVACY.md            privacy policy (also website/privacy.html)
website/terms.html    terms of service for the launcher, website and hosted backend
LICENSE               Creative Commons Attribution 4.0 International
```

## Limitations

- **FriendsMod and MonoOptimise are Minecraft 1.21.1 mods** and load on
  Vanilla, Fabric, Quilt and Mono instances for 1.21.1. Every other Minecraft
  version and Forge/NeoForge launch normally; the launcher writes an explanation
  to the game log. Friend lists, requests, presence, text chat and voice notes
  work from the launcher on every version, and Mono instances load the OneClient
  modpack for their Minecraft version (from `oneclientstuff/` or Modrinth), but
  in-game FriendsMod world hosting/joining still requires 1.21.1. Matching
  FriendsMod/MonoOptimise builds would be needed to extend that in-game support.
- **Optimized modpack targets Fabric 1.21.1 and needs internet.** The curated
  mod list is resolved from Modrinth's API when you create the pack; if Modrinth
  is unreachable the dialog reports the error and leaves no partial instance
  behind. `.mrpack` import and export likewise need the loader metadata services
  for the pack's loader version.
- **Hosted accounts are first-party offline profiles.** Microsoft/Mojang
  sign-in is not implemented, so official skins, capes, Realms and online-mode
  servers are not available. Offline UUIDs match Java's offline UUID algorithm
  and are derived from the Minecraft player name; changing the Minecraft name
  changes the offline UUID.
- **Social features use Mono's backend; hosted worlds connect directly.** World
  hosting publishes the host's address to accepted friends, and Minecraft
  gameplay traffic connects directly between the two players. Mono does not
  relay, store or inspect gameplay traffic, but the host's network must be
  reachable (port forwarding or a tunnel may be required). See
  [`PRIVACY.md`](PRIVACY.md).
- **Google sign-in requires configuration.** The UI is present, but sign-in
  shows a clear message until Google OAuth credentials are added to the backend.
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
Pages and the post-release checklist.

## License

Mono Launcher is open source under the
[Creative Commons Attribution 4.0 International License](LICENSE)
(SPDX: `CC-BY-4.0`), with credit to **Tukkoez**. You may share and adapt the
project for any purpose, including commercially, as long as you give appropriate
credit to Tukkoez and link to the license.

Mono is not affiliated with Mojang or Microsoft. Minecraft is a trademark of
Mojang AB.
