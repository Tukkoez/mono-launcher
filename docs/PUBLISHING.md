# Publishing Mono Launcher

This is the end-to-end checklist for putting Mono on GitHub: the repository, the
landing page, release installers, update checks and the optional skin server.

Mono publishes in two independent tracks:

| Track | What | Where |
| --- | --- | --- |
| Releases | `.msi`/`.exe`, `.dmg`, `.AppImage`/`.deb`/`.rpm`, Arch/CachyOS `.pkg.tar.zst` | GitHub Releases |
| Website | Welcome, downloads, changelog | GitHub Pages (`website/`) |

Both are automated by GitHub Actions. A release is triggered by a version tag; the
website is deployed from `main` when `website/` changes.

---

## 1. Create the repository

The project is not a git repository yet.

```bash
cd "MONO Launcher"
git init -b main
git add .
git commit -m "Mono Launcher v0.1.0"
```

Create an empty repository on GitHub named `mono-launcher` (public, no README),
then:

```bash
git remote add origin https://github.com/Tukkoez/mono-launcher.git
git push -u origin main
```

After the first push, open **Settings → Actions → General** and make sure
workflows are allowed. Under **Workflow permissions**, "Read and write
permissions" is required so the release job can create releases.

## 2. Repository URLs

This checkout is already configured for `Tukkoez/mono-launcher` with the website
at `https://tukkoez.github.io/mono-launcher/`. If you rename the repository or add
a custom domain, update these files:

| File | What to change |
| --- | --- |
| `website/app.js` | `FALLBACK_REPO` → `"owner/mono-launcher"` |
| `src/lib/links.ts` | `LINKS.website`, `LINKS.github`, `LINKS.releases`, `LINKS.skinServer` |
| `src-tauri/src/updates.rs` | Fallback repo, used when `MONO_GITHUB_REPO` is not set at build time |
| `README.md` | Release link in the header |
| `services/skin-api/wrangler.toml` | KV namespace id, only if you deploy the skin server |

`website/app.js` can also infer `owner/repo` from a `*.github.io` URL, so the
deployed site works from GitHub Pages without any extra configuration. Editing
`FALLBACK_REPO` keeps local previews and custom domains correct.

Current `src/lib/links.ts`:

```ts
export const LINKS = {
  website: "https://tukkoez.github.io/mono-launcher/",
  github: "https://github.com/Tukkoez/mono-launcher",
  releases: "https://github.com/Tukkoez/mono-launcher/releases",
  skinServer: "https://github.com/Tukkoez/mono-launcher/tree/main/services/skin-api",
};
```

Commit and push any URL changes before tagging a release.

## 3. Enable GitHub Pages

1. Open **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Push a change under `website/`, or run **Actions → Website → Run workflow**.
4. The site appears at `https://tukkoez.github.io/mono-launcher/`.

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
`CNAME` record. The workflow does not need changes. Keep `LINKS.website` in sync.

## 4. Bump the version

Three files must agree:

| File | Field |
| --- | --- |
| `package.json` | `"version"` |
| `src-tauri/tauri.conf.json` | `"version"` |
| `src-tauri/Cargo.toml` | `[package] version` |

The tag must match the version with a `v` prefix. For example, version `0.2.0`
needs tag `v0.2.0`.

```bash
# edit the three files, then:
git add package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml
git commit -m "Release v0.2.0"
git push
```

`src-tauri/Cargo.lock` is updated by the next build and can be committed with the
release.

## 5. Tag and publish

```bash
git tag v0.2.0
git push origin v0.2.0
```

The **Release** workflow (`.github/workflows/release.yml`) now:

1. Builds on `ubuntu-22.04`, `windows-latest`, `macos-latest` and an
   `archlinux:base-devel` container in parallel.
2. Produces Linux `.AppImage`/`.deb`/`.rpm`, Windows `.msi`/`.exe`, a universal
   macOS `.dmg` (`--target universal-apple-darwin`), and an Arch/CachyOS
   `.pkg.tar.zst` built with `makepkg` inside the Arch container.
3. Creates the GitHub Release `Mono Launcher v0.2.0` and uploads all bundles
   (the Arch job waits for the release to exist, then uploads its package).
4. Compiles the launcher with `MONO_GITHUB_REPO=<owner>/<repo>` so
   **Settings → Check for updates** works in that build.

Watch progress under **Actions → Release**. The first build takes longer because
the Rust cache is cold. When it finishes, open the release, verify every asset is
present, and edit the notes if the auto-generated body needs more detail.

### If a build fails

- **Linux:** the job installs `libwebkit2gtk-4.1-dev`, `libappindicator3-dev`,
  `librsvg2-dev`, `patchelf` and `rpm`. If a dependency is renamed on a future
  runner image, update the apt step.
- **Arch/CachyOS:** the job runs inside `archlinux:base-devel` with
  `webkit2gtk-4.1`, `gtk3`, `librsvg`, `rust`, `nodejs`, `npm` and `github-cli`.
  Tauri's `pacman` target creates the payload archive and `PKGBUILD`; the job
  runs `makepkg --noconfirm` as a non-root user to produce the installable
  `.pkg.tar.zst`, then uploads it once the release exists. If `makepkg` complains
  about root ownership, make sure the workspace was chowned to the builder user.
- **macOS universal:** both `aarch64-apple-darwin` and `x86_64-apple-darwin` must
  be installed; the workflow does this. A missing target fails the bundle step.
- **Windows:** the runner needs no extra setup for MSI/NSIS.
- **Release already exists:** delete the release and the tag, then push the tag
  again. Do not reuse a tag for different code.

## 6. How update checks work

`src-tauri/src/updates.rs` calls:

```
GET https://api.github.com/repos/<owner>/<repo>/releases/latest
```

It compares the tag with `CARGO_PKG_VERSION` and returns the release page URL and
notes. Mono never downloads or installs an update by itself; the button opens the
release page.

`MONO_GITHUB_REPO` is read at **compile time** with `option_env!`. Local builds
without it fall back to `Tukkoez/mono-launcher`; CI passes the real value
automatically. Until the first published release exists, the check reports that
GitHub has no latest release.

### Adding silent updates later

The project intentionally ships without the Tauri updater plugin. To add it:

1. Add `tauri-plugin-updater` to `src-tauri/Cargo.toml` and the JS package.
2. Generate a key with `npm run tauri signer generate`.
3. Configure `plugins.updater.endpoints` and `pubkey` in `tauri.conf.json`.
4. Set `bundle.createUpdaterArtifacts` to `true`.
5. Add `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` to
   repository secrets, and pass them to `tauri-action`.
6. Keep the release workflow's tag trigger; the updater reads the same releases.

Do this only after the manual release flow is stable. Losing the signing key
means existing installs cannot verify future updates.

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

## 8. Skin server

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
- CustomSkinLoader is downloaded automatically on launch when **Skin support**
  is enabled. Modded instances add it to their loader; vanilla instances launch
  Fabric + CustomSkinLoader only for skins, keeping their mods and saves
  untouched, and fall back to plain vanilla if unavailable.
- The `Tukkoez/mono-launcher` Worker is `mono-skin-api` under the Cloudflare
  account that owns KV namespace `cb7454d3e0ce47ec956640b4251dd386`.
- Mojang/Microsoft skins are not provided by this service.
- If the worker is deleted, already-uploaded skins stop resolving but local
  `LocalSkin` textures keep working.

## 9. Post-release checklist

- [ ] Release page lists installers for Windows, macOS and Linux, including the Arch/CachyOS `.pkg.tar.zst`.
- [ ] `Mono Launcher vX.Y.Z` opens and the version matches the tag.
- [ ] **Settings → Check for updates** says the build is current.
- [ ] Website loads, the version pill and changelog show the new release.
- [ ] Download buttons resolve to the right asset per platform (including Arch/CachyOS `.pkg.tar.zst`).
- [ ] On CachyOS/Arch, `sudo pacman -U <package>.pkg.tar.zst` installs a launchable app with a desktop entry.
- [ ] Instances and skins survive replacing the previous build.
- [ ] A fresh Mono Account can create an instance and launch.
- [ ] A password-protected Mono Account asks for its password when switching, launching and being removed.
- [ ] Importing an `.mrpack` pins the expected loader version.
- [ ] **Mono Boost** on a supported instance installs optimization mods and updates JVM arguments; an unsupported version reports a clear error.
- [ ] **Host worlds for friends** shows the Open to LAN/e4mc instructions, or a clear unsupported-version error for versions without an e4mc build.
- [ ] If skin sharing is configured, a second account sees the uploaded skin.

## 10. Troubleshooting

| Symptom | Fix |
| --- | --- |
| Release workflow does not run | Tag must match `v*`; Actions must be enabled. |
| "Resource not accessible by integration" | Workflow permissions need read/write. |
| Website 404 after enabling Pages | Source must be **GitHub Actions**, and the workflow must run on `main`. |
| Website changelog is empty | Private repo, API rate limit, or no published releases. |
| Update check cannot find a release | Publish a release first, or build with `MONO_GITHUB_REPO=owner/repo`. |
| Skin upload returns 401 | `MONO_KEY` and the key in Settings differ. |
| Skin upload returns 400/415 | File is not a valid PNG or exceeds 8 MB/4096 px. |
| Manifest returns 404 | Upload `skin.png` first; names are case-sensitive. |
| macOS app is damaged | Unsigned build; right-click → Open or clear quarantine. |

## 11. Before a wider launch

- Add a `LICENSE` file. No license has been chosen yet; without one, others may
  not legally redistribute the code.
- Add screenshots or a short GIF to the README and website hero.
- Create issue templates and a short contributing guide.
- Consider a `CHANGELOG.md` if release notes become long.
- Review the CSP in `src-tauri/tauri.conf.json` whenever a new remote image host
  or API is added.
- Keep the skin API key out of the repository and out of screenshots.
