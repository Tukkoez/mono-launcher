# Mono Launcher

A monochrome Minecraft launcher that stays out of the way.

Tauri 2 (Rust) · React · TypeScript · `skinview3d`

[Website](website/) · [Publishing guide](docs/PUBLISHING.md) · [Skin server](services/skin-api/) · [Releases](https://github.com/Tukkoez/mono-launcher/releases)

> **Status:** early public beta. Linux (including Arch/CachyOS) is the main
> development platform; Windows, macOS and Arch/CachyOS installers are built by
> GitHub Actions. Expect rough edges, and back up worlds before testing new
> modpacks.

## What it does

- **Instances are truly isolated.** Each one lives in its own
  `<data>/instances/<id>/.minecraft` folder with its own mods, configs, worlds,
  resource packs, shaders, Java path, JVM args, RAM limit and download manifest.
  Duplicate, export or delete one without touching the others.
- **Modpacks keep their exact loader.** Import a Modrinth `.mrpack` (or a Mono
  `.zip` backup), and Mono pins the pack's Minecraft version and Fabric, Quilt,
  Forge or NeoForge build instead of silently upgrading it. Browse Modrinth packs
  on the Mods page, choose a version, and get a new instance.
- **Mods, resource packs and shaders from Modrinth.** Search, install with
  dependency resolution, update and remove content per instance. Every file is
  verified with SHA-1/SHA-512 before it is installed.
- **A real launch pipeline.** Java discovery or managed runtime install, loader
  setup, native extraction, asset indexing, classpath construction, live logs,
  stop/cancel, and clean process-tree shutdown.
- **Skins that other Mono players can see.** Local textures are written into
  CustomSkinLoader's `LocalSkin` folder on every launch. Mono's hosted skin
  server is preconfigured, so publish your skin and other players using Mono see
  it in-game, even with a Mono Account. Works on both modded and vanilla instances.
- **Mono Accounts with optional passwords.** Local profiles work without a
  password, or can be locked with an Argon2id-hashed password. Protected accounts
  ask for their password when switching, launching, changing protection or being
  removed. Names are validated and player UUIDs match Java's offline-mode
  algorithm, `UUID.nameUUIDFromBytes("OfflinePlayer:<name>")`.
- **Mono Boost performance profile.** One click installs a curated,
  Sodium-compatible optimization stack from Modrinth for the instance's loader
  and Minecraft version, then applies tuned G1GC JVM flags. Existing mods stay
  untouched, and unsupported individual projects are skipped while the rest are
  still applied.
- **Host worlds for friends.** Turn on **Host worlds for friends** and Mono
  installs e4mc automatically on launch (plus a Fabric layer on vanilla
  instances). Load a world, press **Esc → Open to LAN**, and share the e4mc
  domain shown in chat — friends can join from vanilla or modded Minecraft
  without installing anything extra.
- **Small by design.** Networking, caching, hashing and filesystem work live in
  Rust. Downloads stream to `.part` files with incremental hashing. Heavy pages
  and the 3D skin viewer are lazy-loaded, and the UI keeps no large JSON in the
  webview.
- **Monochrome UI, customizable.** Dark and light themes, four optional accent
  palettes (Mono Green, Aqua, Violet, Amber) or strict monochrome, a custom
  themed title bar with a quick theme switch, Minecraft Ten/Five typography, a
  Minecraft news feed, an error boundary and keyboard focus states.

## Requirements

- Node.js 20+
- Rust stable
- Tauri 2 system dependencies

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

## Build installers

```bash
npm run tauri build
```

Bundles land in `src-tauri/target/release/bundle/`. The GitHub release workflow
builds `.msi`/`.exe` on Windows, a universal `.dmg` on macOS,
`.AppImage`/`.deb`/`.rpm` on Ubuntu, and a native Arch/CachyOS `.pkg.tar.zst`
package on Arch Linux.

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
accounts.json          Mono Accounts and cached profile textures
settings.json          skin server URL/key, welcome state
instances/<id>/        per-instance metadata and .minecraft
shared/                Minecraft versions, libraries, assets, runtimes
cache/                 Modrinth/news metadata
```

The real library is never touched by tests; test fixtures use temporary folders.

## Skin sharing

Local skins work immediately with no server:

1. Open **Skins**, choose a classic/slim texture and a cape.
2. Apply it to the active instance.
3. Mono writes `CustomSkinLoader/LocalSkin/{skins,capes}/<Player>.png` and keeps
   `CustomSkinLoader.json` ordered as `LocalSkin` → shared Mono API → Mojang.

For skins that other players can see:

1. Mono points at its hosted skin server by default. Viewing shared skins needs
   no setup; to publish from a PC, paste the upload key in **Settings → Skin
   sharing** (leave it empty for read-only viewing).
2. On **Skins**, enable **Share with other Mono players** (on by default when an
   upload key is set) before applying.
3. Applying uploads the active account's skin and cape under its player name.

The upload key can overwrite any player's texture on the shared server, so only
share it with people you trust. To run your own server instead, deploy the
Cloudflare Worker in [`services/skin-api`](services/skin-api/) and paste its URL
and key into **Settings → Skin sharing**.

Skin support works on both modded and vanilla instances. Everyone who wants to
see shared skins needs CustomSkinLoader, so when an instance's **Skin support**
setting is on Mono installs it automatically on launch:

- **Modded instances** (Fabric, Quilt, Forge, NeoForge): CustomSkinLoader is
  added to that loader.
- **Vanilla instances**: Mono launches the game with Fabric plus CustomSkinLoader
  only for skin support. The instance stays free of content mods and can still
  join vanilla servers; if Fabric or CustomSkinLoader is unavailable for that
  Minecraft version, Mono falls back to a plain vanilla launch.

Plain vanilla clients outside Mono still cannot display custom skins — that is a
Minecraft limitation. Players using Mono (or another CustomSkinLoader setup)
with the same skin server URL see each other's skins.

> CustomSkinLoader is a third-party mod. Mono only downloads and configures it;
> it is not bundled into the installer.

## Mono Boost and friend world hosting

Both features live on the active instance's **Settings** page.

**Mono Boost** installs a loader-appropriate optimization stack and updates the
instance's JVM arguments. It never bundles third-party jars in the installer;
mods are resolved from Modrinth with their required dependencies, verified and
recorded in the instance manifest like any other content.

| Effective loader | Mods in the profile |
| --- | --- |
| Fabric / Quilt / Vanilla (Fabric layer) | Sodium, Lithium, FerriteCore, ImmediatelyFast, EntityCulling, Dynamic FPS, ModernFix, Noisium |
| NeoForge | Sodium, Lithium, FerriteCore, ImmediatelyFast, EntityCulling, Dynamic FPS, ModernFix |
| Forge | Embeddium, Radium, Saturn, FerriteCore, ImmediatelyFast, EntityCulling, ModernFix |

The stack is built around Sodium-compatible rendering on every loader and
leaves room for other mods you add. Projects without a build for the exact
Minecraft version are skipped and reported; if none match, Mono leaves the JVM
arguments unchanged and shows the error. The profile itself is a managed set of
Modrinth mods plus tuned flags rather than a custom compiled jar, so it works
with Sodium and other mods and can be refreshed as Modrinth builds update.

**Host worlds for friends** uses [e4mc](https://modrinth.com/mod/e4mc), resolved
from Modrinth on the first launch after enabling it (its required dependencies,
such as Fabric API, are installed too). Vanilla instances launch with a Fabric
layer while hosting or the performance profile is on, and keep their saves and
mods untouched. If e4mc has no build for the exact Minecraft version and loader,
the launch stops with a clear message instead of starting without hosting.

## Project layout

```
src/                  React UI (pages are lazy-loaded)
  lib/                typed command wrappers, launch state, formatting
  components/         titlebar, dialogs, toasts, 3D preview, error boundary
src-tauri/src/        Rust core
  launch.rs           Java, loader, assets, process lifecycle
  boost.rs            Mono Boost performance profile + e4mc friend hosting
  content.rs          Modrinth installs and .mrpack import/export
  instances.rs        instance model, validation, isolation
  accounts.rs         Mono Accounts, UUIDs and Argon2id password locks
  csl.rs              CustomSkinLoader local + shared sources
  skinshare.rs        upload to a CustomSkinAPI server
  net.rs              streamed verified downloads
  settings.rs         global launcher settings
  updates.rs          GitHub Releases check
website/              static landing page (GitHub Pages)
services/skin-api/    Cloudflare Worker template
docs/PUBLISHING.md    release + website checklist
```

## Limitations

- **Mono Accounts are local only.** Microsoft/Mojang sign-in is not implemented,
  so official skins, capes, Realms and online-mode servers are not available yet.
  Mono Accounts work on servers that allow offline mode. Passwords hash with
  Argon2id and gate switching, launching, changing protection and removing an
  account inside Mono; they are a local profile lock, not online authentication
  and not disk encryption for instances or saves.
- **Friend hosting depends on e4mc builds.** e4mc supports many Fabric, Quilt,
  NeoForge and select Forge versions, but not every Minecraft version. The
  launcher reports an unsupported combination before starting the game.
- **Mono Boost needs Modrinth builds.** Projects unavailable for an exact
  Minecraft version are skipped; the JVM flags are left alone if nothing can be
  installed. Upstream mods and e4mc are third-party and not bundled in the
  installer.
- **CurseForge is not connected.** Modrinth covers mods, packs, resource packs
  and shaders. A CurseForge API key would be needed.
- **No silent auto-updater.** Settings checks GitHub Releases and opens the
  release page. Replace the app manually; your instances stay in place.
- **Builds are unsigned.** Windows SmartScreen and macOS Gatekeeper will warn
  until signing/notarization certificates are configured.
- **Cross-platform CI, Linux-first testing.** Windows and macOS builds are
  produced on every release but receive less manual testing.

## Publishing

Everything needed to publish is in [`docs/PUBLISHING.md`](docs/PUBLISHING.md):
creating the repository, replacing URL placeholders, tagging a release, enabling
GitHub Pages, deploying the skin server and signing builds.

Mono is not affiliated with Mojang or Microsoft. Minecraft is a trademark of
Mojang AB.
