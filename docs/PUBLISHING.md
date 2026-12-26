# Publishing Mono Launcher

This is the end-to-end checklist for putting Mono on GitHub: the repository, the
landing page, release installers, signed updates and the hosted services.

Mono publishes in two independent tracks:

| Track | What | Where |
| --- | --- | --- |
| Releases | `.msi`/`.exe`, `.dmg`, `.AppImage`/`.deb`/`.rpm`, Arch/CachyOS `.pkg.tar.zst`, signed updater artifacts and `latest.json` | GitHub Releases |
| Website | Welcome, downloads, changelog, privacy policy | GitHub Pages (`website/`) |

Both are automated by GitHub Actions. A release is triggered by a version tag; the
website is deployed from `main` when `website/` changes.

---

## 1. Repository setup

The repository is already published at `Tukkoez/mono-launcher` with `main` as the
default branch. If you fork or rename it, update the URLs in section 2.

Workflows need **Settings → Actions → General → Workflow permissions → Read and
write permissions** so the release job can create releases and upload assets.
For protected branches, allow the release workflow to run on `v*` tags.

## 2. Repository URLs

This checkout is configured for `Tukkoez/mono-launcher` with the website at
`https://tukkoez.github.io/mono-launcher/`. If you rename the repository or add a
custom domain, update these files:

| File | What to change |
| --- | --- |
| `website/app.js` | `FALLBACK_REPO` → `"owner/mono-launcher"` |
| `src/lib/links.ts` | `LINKS.website`, `LINKS.github`, `LINKS.releases`, `LINKS.privacy`, `LINKS.license` |
| `src-tauri/src/updates.rs` | Fallback repo, used when `MONO_GITHUB_REPO` is not set at build time |
| `src-tauri/src/accounts.rs` | `DEFAULT_ACCOUNTS_API` (or set `MONO_ACCOUNTS_API` at build time) |
| `README.md` | Release link in the header |
| `services/accounts-api/wrangler.toml` | D1 database id/name, only if you deploy your own accounts backend |

Current `src/lib/links.ts`:

```ts
export const LINKS = {
  website: "https://tukkoez.github.io/mono-launcher/",
  github: "https://github.com/Tukkoez/mono-launcher",
  releases: "https://github.com/Tukkoez/mono-launcher/releases",
  privacy: "https://tukkoez.github.io/mono-launcher/privacy.html",
  terms: "https://tukkoez.github.io/mono-launcher/terms.html",
  license: "https://github.com/Tukkoez/mono-launcher/blob/main/LICENSE",
};
```

Commit and push any URL changes before tagging a release. To use a self-hosted
backend, build with `MONO_ACCOUNTS_API=https://your-backend`.

## 3. Enable GitHub Pages

1. Open **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Push a change under `website/`, or run **Actions → Website → Run workflow**.
4. The site appears at `https://tukkoez.github.io/mono-launcher/` (verify
   `/privacy.html`, `/terms.html` and the Privacy / Terms / CC BY 4.0 footer links).

The workflow uploads the `website/` folder as-is. There is no build step, so the
page is fast and has no dependency supply chain. Preview it locally with:

```bash
python3 -m http.server 8080 --directory website
# http://localhost:8080
```

The changelog section calls the public GitHub Releases API in the browser. If the
repository is private, the call fails and the page shows a fallback message.

### Custom domain (optional)

In **Settings → Pages → Custom domain**, enter your domain and create the shown
`CNAME` record. The workflow does not need changes. Keep `LINKS.website` and the
privacy link in sync.

## 4. Bump the version

The app version and both mod versions should agree:

| File | Field |
| --- | --- |
| `package.json` | `"version"` |
| `src-tauri/tauri.conf.json` | `"version"` |
| `src-tauri/Cargo.toml` | `[package] version` |
| `monolauncherfriendmod/friendsmod/gradle.properties` | `mod_version` |
| `monolauncherfriendmod/monooptimise/gradle.properties` | `mod_version` |

The tag must match the version with a `v` prefix. For example, version `0.3.0`
needs tag `v0.3.0`.

```bash
# edit the files above, then:
git add package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml \
  monolauncherfriendmod/friendsmod/gradle.properties \
  monolauncherfriendmod/monooptimise/gradle.properties
git commit -m "Release v0.3.0"
git push
```

`src-tauri/Cargo.lock` is updated by the next build and should be committed with
the release. Rebuild both bundled jars and copy them to
`src-tauri/resources/friendsmod.jar` and `src-tauri/resources/monooptimise.jar`;
the release workflow also rebuilds and copies them automatically before each
Tauri build. The workflows and README copy exact jar names
(`friendsmod-1.0.0.jar`, `monooptimise-1.0.0.jar`) — if `mod_version` changes,
update those copy commands too (never glob `*-sources.jar` into the resources).

## 5. Tag and publish

```bash
git tag v0.3.0
git push origin v0.3.0
```

The **Release** workflow (`.github/workflows/release.yml`) now:

1. Builds FriendsMod and MonoOptimise with JDK 21 and their Gradle wrappers,
   copies `friendsmod-1.0.0.jar` and `monooptimise-1.0.0.jar` into
   `src-tauri/resources/friendsmod.jar` and `monooptimise.jar`, and downloads
   Fabric API `0.105.0+1.21.1` into `src-tauri/resources/fabric-api.jar` before
   packaging.
2. Builds on `ubuntu-22.04`, `windows-latest`, `macos-latest` and an
   `archlinux:base-devel` container in parallel.
3. Produces Linux `.AppImage`/`.deb`/`.rpm`, Windows `.msi`/`.exe`, a universal
   macOS `.dmg` (`--target universal-apple-darwin`), and an Arch/CachyOS
   `.pkg.tar.zst` built with `makepkg` inside the Arch container.
4. Creates the GitHub Release `Mono Launcher v0.3.0` and uploads all bundles,
   updater artifacts (`.tar.gz`/`.zip` + `.sig`) and the merged `latest.json`
   used by the in-app updater. The Arch job waits for the release to exist, then
   uploads its package.
5. Compiles the launcher with `MONO_GITHUB_REPO=<owner>/<repo>` and the updater
   signing key so **Settings → Check for updates** and in-app updates work in
   that build.

Watch progress under **Actions → Release**. When it finishes, open the release,
verify every installer, updater artifact and `latest.json` are present, and edit
the notes if the auto-generated body needs more detail.

### If a build fails

- **Mod build:** the workflows install Temurin JDK 21 and use the Gradle wrappers
  in `monolauncherfriendmod/friendsmod/` and `monolauncherfriendmod/monooptimise/`.
  Fabric Loom needs network access to `maven.fabricmc.net`, `mavenCentral()` and
  the Gradle distribution host; check the Gradle log if dependency resolution
  fails. Both mods build separately and declare Fabric API as a dependency.
- **Mod jar copy:** use the exact output names above. Globbing `*.jar` also
  matches the `-sources.jar` produced by `withSourcesJar()` and breaks the copy.
- **Linux:** the job installs `libwebkit2gtk-4.1-dev`, `libappindicator3-dev`,
  `librsvg2-dev`, `patchelf` and `rpm`. If a dependency is renamed on a future
  runner image, update the apt step.
- **Arch/CachyOS:** the job runs inside `archlinux:base-devel` with
  `webkit2gtk-4.1`, `gtk3`, `librsvg`, `rust`, `nodejs`, `npm`, `jdk21-openjdk`,
  `gradle` and `github-cli`. Tauri's `pacman` target creates the payload archive
  and `PKGBUILD`; the job runs `makepkg --noconfirm` as a non-root user to
  produce the installable `.pkg.tar.zst`, then uploads it once the release
  exists.
- **macOS universal:** both `aarch64-apple-darwin` and `x86_64-apple-darwin` must
  be installed; the workflow does this. If `macos-latest` arm64 runners are
  unavailable, run the manual **macOS DMG** workflow from `main` with
  `runner=macos-15-intel` (or `macos-26-intel`). It builds the universal `.dmg`,
  uploads it with the signed `.app.tar.gz` updater artifact, and adds
  `darwin-aarch64`/`darwin-x86_64` entries to `latest.json`.
- **Windows:** the runner needs no extra setup for MSI/NSIS.
- **Updater signing fails:** confirm the `TAURI_SIGNING_PRIVATE_KEY` repository
  secret is present (and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` if the key has a
  password). Never commit the private key.
- **Release already exists:** rerunning a beta tag is allowed: move the tag to
  the new commit (`git push --force origin vX.Y.Z`), then re-run the Release
  workflow. `tauri-action` updates the existing release in place and the Arch
  job uploads its package with `--clobber`. For a final release, prefer bumping
  the version instead of moving the tag.

## 6. How updates work

`src-tauri/src/updates.rs` uses the Tauri updater plugin with endpoints:

```
https://github.com/Tukkoez/mono-launcher/releases/latest/download/latest.json
```

The embedded public key verifies minisign signatures before anything is
installed. AppImage, `.deb`, `.rpm`, NSIS and macOS `.app` bundles can download,
verify, install and restart in place. Arch/CachyOS pacman packages, MSI installs
and unknown formats cannot replace themselves safely, so Settings detects newer
releases through the GitHub Releases API and opens the release page instead.
The sidebar also shows an update notice when a newer release is detected.

`MONO_GITHUB_REPO` is read at **compile time** with `option_env!`. Local builds
without it fall back to `Tukkoez/mono-launcher`; CI passes the real value
automatically.

### Signing keys

The updater keypair is minisign. The public key lives in `src-tauri/tauri.conf.json`
(`plugins.updater.pubkey`). The private key is stored only in the
`TAURI_SIGNING_PRIVATE_KEY` GitHub Actions secret (and a secure offline backup).
Losing the private key means existing installs cannot verify future updates; the
key must never be committed or shared.

## 7. Code signing and first-launch warnings

Current builds are unsigned.

- **Windows:** SmartScreen may show "Windows protected your PC". Users can choose
  **More info → Run anyway**. A code-signing certificate removes the warning;
  configure `bundle.windows` and certificate secrets in the workflow.
- **macOS:** Gatekeeper may block the app. Users can right-click → **Open**, or run
  `xattr -dr com.apple.quarantine "/Applications/Mono Launcher.app"`. Proper
  distribution needs an Apple Developer ID, hardened runtime and notarization.
  Add `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`,
  `APPLE_ID`, `APPLE_PASSWORD` and `APPLE_TEAM_ID` secrets, then let `tauri-action`
  sign and notarize.
- **Linux:** no per-package signing is expected for AppImage/deb/rpm/Arch `.pkg.tar.zst`.

Tauri's distribution guide:
<https://v2.tauri.app/distribute/>.

## 8. Hosted accounts / FriendsMod backend Worker

Mono's hosted accounts, friends, messages, presence, Google sign-in and direct
host-address publishing live in [`services/accounts-api`](../services/accounts-api/).
The project deployment is `https://mono-accounts-api.skin-api.workers.dev` with
D1 database `mono-accounts`. There is no Durable Object relay and no `MOD_SECRET`.

The Worker implements FriendsMod's Google-only account contract plus
non-destructive chat history, unread/read, `/me`, `/me/minecraft`,
`POST/DELETE /me/skin`, public `GET /skins/:name`, `POST/DELETE /me/cape`,
public `GET /capes/:name` and Google routes. Mono
usernames are permanent; Minecraft player names are separate and editable but
cannot collide with another Mono user's username or Minecraft name. `0005_minecraft_names.sql` adds `minecraft_name`/`minecraft_name_lower`
(backfilling existing accounts to their username) and a unique index.
`0006_skins.sql` adds `skin_png`, `skin_model` and `skin_updated_at` for custom
64x64 classic/slim skins; `0007_capes.sql` adds `cape_png` and `cape_updated_at`
for optional 64x32 capes. The canonical Node backend is
[`monolauncherfriendmod/friendsmod/backend/server.js`](../monolauncherfriendmod/friendsmod/backend/server.js)
and the same changes must keep both in sync. Password routes (`POST /register`,
`POST /login`, `POST /password`) return `410 Gone`; migration
`0004_google_only.sql` drops the password hash column and login-throttle table,
clears sessions and removes old password-only accounts.

To deploy your own (or redeploy):

```bash
cd services/accounts-api
npx wrangler d1 migrations apply mono-accounts --remote
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler deploy
```

The Worker's routes and request/response shapes are listed at the top of
`src/index.js`; checks run with:

```bash
node --check services/accounts-api/src/index.js
node services/accounts-api/test.mjs
node --check monolauncherfriendmod/friendsmod/backend/server.js
node monolauncherfriendmod/friendsmod/backend/test.mjs
```

Google sign-in requires a Google Cloud OAuth client of type **Desktop app**
(enable the consent screen; add test users while in Testing or publish the app).
The launcher opens Google with a random loopback redirect
(`http://127.0.0.1:<port>/callback`), which Desktop clients allow automatically,
and the backend exchanges the code and verifies the ID token. Until
`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set on the Worker, the Accounts
page shows a clear "not configured yet" message. Never commit Worker secrets or
OAuth secrets.

The privacy policy in `PRIVACY.md` / `website/privacy.html` documents local data,
hosted account fields, Google data, message retention (30 days), direct world
hosting (host address publishing only; gameplay traffic does not pass through
Mono) and Modrinth API/CDN traffic when the user creates or imports/exports a
modpack. Update both when data handling changes.

## 9. Post-release checklist

- [ ] Release page lists installers for Windows, macOS and Linux, including the Arch/CachyOS `.pkg.tar.zst`, plus signed updater artifacts and `latest.json`.
- [ ] `Mono Launcher vX.Y.Z` opens, shows the first-run onboarding, and version matches the tag.
- [ ] **Settings → Check for updates** says the build is current; the sidebar notice appears for a newer signed release.
- [ ] Website loads, the version pill and changelog show the new release, and Privacy / CC BY 4.0 links work.
- [ ] Download buttons resolve to the right asset per platform (including Arch/CachyOS `.pkg.tar.zst`).
- [ ] On CachyOS/Arch, `sudo pacman -U <package>.pkg.tar.zst` installs a launchable app with a desktop entry.
- [ ] Instances, worlds and settings survive replacing the previous build; old local v0.2 profiles are archived/read-only and do not leave anyone logged in.
- [ ] A new Google sign-in creates a hosted Mono Account; the browser callback only says complete after the account is saved, and returning to Mono immediately shows the account.
- [ ] Once an account exists, Continue with Google is hidden in Accounts and adding another uses the plus icon; cancelling or failing a pending sign-in resets the busy state, shows the error, and refreshes the account store.
- [ ] A Mono username cannot be changed anywhere in the UI; a separate Minecraft player name can be edited while signed in, cannot match another Mono user's username or Minecraft name (case-insensitive, checked by the backend too), and launching injects the Minecraft name/UUID while FriendsMod keeps the Mono username.
- [ ] Signing out forgets the session on this PC; a saved account can be selected and signed in again with the matching Google account.
- [ ] Password routes (`POST /register`, `POST /login`, `POST /password`) return `410 Gone`; the Accounts UI has no password fields or password-change modal.
- [ ] Legacy local profiles can move through Google sign-in with the same Mono username and UUID when available.
- [ ] Google sign-in either completes or shows the clear "not configured yet" notice (including when `GET /config` has `googleEnabled:false`).
- [ ] Two accepted friends can add each other, chat, send a voice note, see unread counts and presence sync.
- [ ] On Minecraft 1.21.1 Vanilla/Fabric/Quilt/Mono, launch injects the bundled FriendsMod, MonoOptimise and Fabric API via `-Dfabric.addMods` (unless the instance already provides the same mod id); a loaded singleplayer world can be hosted from Friends and a friend joins by username over the direct host address. Launch a Forge/NeoForge or non-1.21.1 instance to confirm it starts normally and logs why bundled mods were skipped.
- [ ] Create a Mono instance for Minecraft 26.3: launch stages OneClient mods, shaderpacks and config from a matching local `oneclientstuff/` folder or the Modrinth OneClient pack, downloads Java 25 when needed, extracts 26.x native libraries into the natives subdirectories and reaches the OneClient welcome screen.
- [ ] **Optimized modpack** resolves the curated Fabric 1.21.1 mod list from Modrinth, downloads every jar with SHA-1 verification into the new instance's `mods` folder, writes `modpack.json`, sets the tuned JVM args, and keeps render/simulation distances at the chosen values (default 16/12). Confirm no partial instance remains if the download fails (for example offline), and export/import both `.zip` and `.mrpack`.
- [ ] **Mono Boost** updates JVM arguments, enables MonoOptimise auto-boost with `viewDistance`/`simulationDistance` properties (default 16/12) and reports its summary; launching without a Mono session keeps mod features disabled. Boost itself downloads no mods.
- [ ] Bundled jar metadata and license (`LICENSE`, mod `fabric.mod.json` authors/license) are present.

## 10. Troubleshooting

| Symptom | Fix |
| --- | --- |
| Release workflow does not run | Tag must match `v*`; Actions must be enabled. |
| "Resource not accessible by integration" | Workflow permissions need read/write. |
| Website 404 after enabling Pages | Source must be **GitHub Actions**, and the workflow must run on `main`. |
| Website changelog is empty | Private repo, API rate limit, or no published releases. |
| Update check cannot find a release | Publish a release with `latest.json` and updater artifacts first, or build with `MONO_GITHUB_REPO=owner/repo`. |
| Update fails signature verification | The artifact was not signed with the key matching `plugins.updater.pubkey`; check `TAURI_SIGNING_PRIVATE_KEY`. |
| Account sign-in fails with network error | Check the hosted Worker deployment, D1 migrations and the backend URL (`MONO_ACCOUNTS_API` if self-hosting). |
| Google sign-in says not configured | Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (Desktop app OAuth client) on the backend, redeploy, and check `GET /config`. |
| Google sign-in says access blocked | Add your Google account as a test user on the OAuth consent screen while it is in Testing, or publish the app. |
| World hosting has no address / says to open a world | Start Minecraft through Mono Launcher, open a singleplayer world, stay signed in and keep the game running while hosting. |
| Friend cannot connect to a hosted world | The connection is direct: make sure the host's TCP port is reachable (router port forwarding/firewall) and the published address is correct. |
| Mod copy fails in CI | Copy exact jar names (`friendsmod-1.0.0.jar`, `monooptimise-1.0.0.jar`), not `*.jar`; update workflow names if `mod_version` changes. |
| macOS app is damaged | Unsigned build; right-click → Open or clear quarantine. |

## 11. Before a wider launch

- Add screenshots or a short GIF to the README and website hero.
- Create issue templates and a short contributing guide.
- Consider `CHANGELOG.md` if release notes become long.
- Review the CSP in `src-tauri/tauri.conf.json` whenever a new remote image host or API is added.
- Keep backend secrets, Google OAuth credentials and the updater private key out of the repository and screenshots.
- Keep `PRIVACY.md` and `website/privacy.html` aligned with the hosted services.
