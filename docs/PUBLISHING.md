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
| `src/lib/links.ts` | `LINKS.website`, `LINKS.github`, `LINKS.releases`, `LINKS.privacy`, `LINKS.license`, `LINKS.skinServer` |
| `src-tauri/src/updates.rs` | Fallback repo, used when `MONO_GITHUB_REPO` is not set at build time |
| `README.md` | Release link in the header |
| `services/skin-api/wrangler.toml` | KV namespace id, only if you deploy your own skin server |
| `services/accounts-api/wrangler.toml` | D1 database id/name, only if you deploy your own accounts API |

Current `src/lib/links.ts`:

```ts
export const LINKS = {
  website: "https://tukkoez.github.io/mono-launcher/",
  github: "https://github.com/Tukkoez/mono-launcher",
  releases: "https://github.com/Tukkoez/mono-launcher/releases",
  skinServer: "https://github.com/Tukkoez/mono-launcher/tree/main/services/skin-api",
  privacy: "https://tukkoez.github.io/mono-launcher/privacy.html",
  license: "https://github.com/Tukkoez/mono-launcher/blob/main/LICENSE",
};
```

Commit and push any URL changes before tagging a release.

## 3. Enable GitHub Pages

1. Open **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Push a change under `website/`, or run **Actions → Website → Run workflow**.
4. The site appears at `https://tukkoez.github.io/mono-launcher/` (verify
   `/privacy.html` and the Privacy / CC BY 4.0 footer links).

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

Four files must agree:

| File | Field |
| --- | --- |
| `package.json` | `"version"` |
| `src-tauri/tauri.conf.json` | `"version"` |
| `src-tauri/Cargo.toml` | `[package] version` |
| `mono-mod/gradle.properties` | `mod_version` |

The tag must match the version with a `v` prefix. For example, version `0.3.0`
needs tag `v0.3.0`.

```bash
# edit the files above, then:
git add package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml mono-mod/gradle.properties
git commit -m "Release v0.3.0"
git push
```

`src-tauri/Cargo.lock` is updated by the next build and should be committed with
the release. Rebuild the bundled mod jar (`mono-mod/build/libs/mono-mod-<version>.jar`)
and copy it to `src-tauri/resources/mono-mod.jar`; the release workflow also
rebuilds and copies it automatically before each Tauri build.

## 5. Tag and publish

```bash
git tag v0.3.0
git push origin v0.3.0
```

The **Release** workflow (`.github/workflows/release.yml`) now:

1. Builds the bundled Mono mod with JDK 21 and Gradle, copying
   `mono-mod/build/libs/mono-mod-*.jar` to `src-tauri/resources/mono-mod.jar`
   before packaging.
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

- **Mod build:** the workflows install Temurin JDK 21 and Gradle (or use the
  system `java21-openjdk`/`gradle` in the Arch container). Fabric Loom needs
  network access to `maven.fabricmc.net` and `mavenCentral()`; check the Gradle
  log if dependency resolution fails.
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
  be installed; the workflow does this. If `macos-latest` runners are
  unavailable, use the manual **macOS DMG** workflow to attach the `.dmg` to the
  existing release.
- **Windows:** the runner needs no extra setup for MSI/NSIS.
- **Updater signing fails:** confirm the `TAURI_SIGNING_PRIVATE_KEY` repository
  secret is present (and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` if the key has a
  password). Never commit the private key.
- **Release already exists:** delete the release and the tag, then push the tag
  again. Do not reuse a tag for different code.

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

## 8. Hosted accounts and world relay Worker

Mono's hosted accounts, friends, messages, mod tokens, Google sign-in and world
relay live in [`services/accounts-api`](../services/accounts-api/). The project
deployment is `https://mono-accounts-api.skin-api.workers.dev` with D1 database
`mono-accounts` and a `RelayRoom` Durable Object.

To deploy your own (or redeploy):

```bash
cd services/accounts-api
npx wrangler d1 migrations apply mono-accounts --remote
npx wrangler secret put MOD_SECRET          # signs short-lived mod tokens
# Optional Google sign-in:
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler deploy
```

The Worker's routes and request/response shapes are listed at the top of
`src/index.js`; unit checks run with:

```bash
node --check services/accounts-api/src/index.js
node services/accounts-api/test.mjs
```

Google sign-in uses the Worker env values above and a loopback OAuth redirect in
the launcher. Until those credentials and an authorized redirect URI are
configured, the Accounts page shows a clear "not configured yet" message. Never
commit Worker secrets or OAuth secrets.

The privacy policy in `PRIVACY.md` / `website/privacy.html` documents local data,
hosted account fields, Google data, message retention (30 days), public shared
skins and transient world relay handling. Update both when the Worker's data
handling changes.

## 9. Skin server

Local skins need no server. Mono defaults to the project-hosted Worker at
`https://mono-skin-api.skin-api.workers.dev`; viewing shared skins requires no
setup. Publishing from another PC needs the `MONO_KEY` upload key entered in
**Settings → Skin sharing**. The upload key can overwrite any player's texture,
so only share it with people you trust.

To host your own server instead:

```bash
cd services/skin-api
npm install -g wrangler
wrangler login
wrangler kv namespace create SKINS     # copy the id into wrangler.toml
wrangler secret put MONO_KEY           # long random upload key
wrangler deploy
```

Paste the printed worker URL and key into **Settings → Skin sharing**. The full
contract and `curl` checks are in [`services/skin-api/README.md`](../services/skin-api/README.md).

Notes:

- The server is read-public and write-protected by `MONO_KEY`.
- Mono stages textures into the instance's `config/mono/{skins,capes}` folder and
  the bundled Mono mod loads them on Minecraft 1.21.1 Vanilla/Fabric/Quilt.
  Shared textures are fetched from the configured service only while a validated
  Mono session is active and only for accepted Mono friends.
- The `Tukkoez/mono-launcher` Worker is `mono-skin-api` under the Cloudflare
  account that owns KV namespace `cb7454d3e0ce47ec956640b4251dd386`.
- Mojang/Microsoft skins are not provided by this service.
- If the worker is deleted, already-uploaded skins stop resolving but local
  staged textures keep working.

## 10. Post-release checklist

- [ ] Release page lists installers for Windows, macOS and Linux, including the Arch/CachyOS `.pkg.tar.zst`, plus signed updater artifacts and `latest.json`.
- [ ] `Mono Launcher vX.Y.Z` opens, shows the first-run onboarding, and version matches the tag.
- [ ] **Settings → Check for updates** says the build is current; the sidebar notice appears for a newer signed release.
- [ ] Website loads, the version pill and changelog show the new release, and Privacy / CC BY 4.0 links work.
- [ ] Download buttons resolve to the right asset per platform (including Arch/CachyOS `.pkg.tar.zst`).
- [ ] On CachyOS/Arch, `sudo pacman -U <package>.pkg.tar.zst` installs a launchable app with a desktop entry.
- [ ] Instances, worlds and skins survive replacing the previous build; old local v0.2 profiles are archived/read-only and do not leave anyone logged in.
- [ ] A new hosted Mono Account can register, sign in, sync to a second PC, and requires the password again after restart.
- [ ] A wrong password is rejected and repeated failures are throttled; password change and lock/logout work.
- [ ] Google sign-in either completes or shows the clear "not configured yet" notice.
- [ ] Two accepted friends can add each other, chat, send a voice note, see unread counts and presence sync.
- [ ] On Minecraft 1.21.1 Vanilla/Fabric/Quilt, launch injects the bundled Mono mod, F8 opens the Mono screen, and hosting/joining an `ABCD-1234` code connects both players.
- [ ] An unsupported version or Forge/NeoForge launches without the Mono mod and logs why; no third-party mods are downloaded.
- [ ] **Mono Boost** updates JVM arguments and reports its summary; launching without a Mono session keeps mod features disabled.
- [ ] If skin sharing is configured, a signed-in second account sees the uploaded skin through the bundled mod.
- [ ] Bundled jar license/attribution (`mono-mod/LICENSE`, `LICENSE`) is present.

## 11. Troubleshooting

| Symptom | Fix |
| --- | --- |
| Release workflow does not run | Tag must match `v*`; Actions must be enabled. |
| "Resource not accessible by integration" | Workflow permissions need read/write. |
| Website 404 after enabling Pages | Source must be **GitHub Actions**, and the workflow must run on `main`. |
| Website changelog is empty | Private repo, API rate limit, or no published releases. |
| Update check cannot find a release | Publish a release with `latest.json` and updater artifacts first, or build with `MONO_GITHUB_REPO=owner/repo`. |
| Update fails signature verification | The artifact was not signed with the key matching `plugins.updater.pubkey`; check `TAURI_SIGNING_PRIVATE_KEY`. |
| Account sign-in fails with network error | Check the hosted Worker deployment, D1 migrations and `MOD_SECRET`. |
| Google sign-in says not configured | Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` on the Worker and authorize the loopback redirect URI. |
| Skin upload returns 401 | `MONO_KEY` and the key in Settings differ. |
| Skin upload returns 400/415 | File is not a valid PNG or exceeds 8 MB/4096 px. |
| Manifest returns 404 | Upload `skin.png` first; names are case-sensitive. |
| World code rejected | Use an 8-character Mono code like `ABCD-1234`; hosting requires Minecraft 1.21.1 Vanilla/Fabric/Quilt and an active Mono session. |
| macOS app is damaged | Unsigned build; right-click → Open or clear quarantine. |

## 12. Before a wider launch

- Add screenshots or a short GIF to the README and website hero.
- Create issue templates and a short contributing guide.
- Consider `CHANGELOG.md` if release notes become long.
- Review the CSP in `src-tauri/tauri.conf.json` whenever a new remote image host or API is added.
- Keep the skin API key, accounts Worker secrets and updater private key out of the repository and screenshots.
- Keep `PRIVACY.md` and `website/privacy.html` aligned with the hosted services.
