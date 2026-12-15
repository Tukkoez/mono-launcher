/*
 * Mono Launcher website — plain static JS, no dependencies.
 *
 * Set FALLBACK_REPO to "owner/repo" for local previews and custom domains.
 * On GitHub Pages the owner/repo can also be inferred from the URL.
 */
const FALLBACK_REPO = "Tukkoez/mono-launcher";
const ASSET_EXT = {
  windows: [".msi", ".exe"],
  macos: [".dmg"],
  linux: [".AppImage", ".deb", ".rpm"],
  arch: [".pkg.tar.zst"],
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function repoName() {
  const configured = FALLBACK_REPO;
  if (!configured.includes("YOUR_GITHUB_USER")) return configured;
  const host = location.hostname;
  if (host.endsWith(".github.io")) {
    const owner = host.split(".")[0];
    const parts = location.pathname.split("/").filter(Boolean);
    const repo = parts[0] || `${owner}.github.io`;
    return `${owner}/${repo}`;
  }
  return configured;
}

const REPO = repoName();
const CONFIGURED = !REPO.includes("YOUR_GITHUB_USER");
const RELEASES_URL = `https://github.com/${REPO}/releases`;
const LATEST_URL = `${RELEASES_URL}/latest`;
const API_URL = `https://api.github.com/repos/${REPO}/releases?per_page=4`;

/* ---------- Platform detection ---------- */

function detectPlatform() {
  const ua = navigator.userAgent.toLowerCase();
  const platform = (navigator.userAgentData && navigator.userAgentData.platform || navigator.platform || "").toLowerCase();
  if (ua.includes("windows") || platform.includes("win")) return "windows";
  if (ua.includes("mac") || platform.includes("mac")) return "macos";
  if (ua.includes("cachyos") || ua.includes("arch linux")) return "arch";
  return "linux";
}

const PLATFORM_LABEL = { windows: "Windows", macos: "macOS", linux: "Linux", arch: "Arch / CachyOS" };
const platform = detectPlatform();

function markPlatform() {
  $("#platform-name").textContent = PLATFORM_LABEL[platform];
  const card = document.querySelector(`[data-platform="${platform}"]`);
  if (card) card.classList.add("detected");
  const link = card && card.querySelector(".platform-link");
  if (link) {
    link.textContent = platform === "windows"
      ? ".msi / .exe"
      : platform === "macos"
        ? ".dmg"
        : platform === "arch"
          ? ".pkg.tar.zst"
          : ".AppImage / .deb / .rpm";
  }
}

/* ---------- Links ---------- */

function applyLinks() {
  const github = `https://github.com/${REPO}`;
  const map = {
    "github-link": github,
    "source-btn": github,
    "closing-github": github,
    "nav-download": CONFIGURED ? LATEST_URL : "#download",
    "download-btn": CONFIGURED ? LATEST_URL : "#download",
    "closing-download": CONFIGURED ? LATEST_URL : "#download",
    "all-releases": RELEASES_URL,
    "footer-github": github,
    "footer-releases": RELEASES_URL,
    "footer-issues": `${github}/issues`,
    "skin-guide": `${github}/tree/main/services/skin-api`,
  };
  for (const [id, href] of Object.entries(map)) {
    const el = document.getElementById(id);
    if (el) el.href = href;
  }
  $$(".platform-link").forEach((a) => { a.href = CONFIGURED ? LATEST_URL : "#download"; });
}

/* ---------- Theme ---------- */

function initTheme() {
  const stored = localStorage.getItem("mono-theme");
  const prefersLight = window.matchMedia("(prefers-color-scheme: light)").matches;
  document.documentElement.dataset.theme = stored || (prefersLight ? "light" : "dark");
  const toggle = $("#theme-toggle");
  toggle.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("mono-theme", next);
  });
}

/* ---------- Scroll effects ---------- */

function initScroll() {
  const nav = $("#nav");
  const onScroll = () => nav.classList.toggle("scrolled", window.scrollY > 8);
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  if (!("IntersectionObserver" in window)) return;
  const targets = $$(".section-head, .feature, .step, .platform, .stat, .skin-cta, .download-note");
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("visible");
      observer.unobserve(entry.target);
    }
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.05 });
  targets.forEach((el, i) => {
    el.classList.add("reveal");
    el.style.transitionDelay = `${Math.min(i % 6, 5) * 45}ms`;
    observer.observe(el);
  });
}

/* ---------- Releases ---------- */

const escapeHtml = (value) => value.replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));

function plainNotes(body) {
  if (!body) return "No notes for this release.";
  const text = body
    .replace(/\r/g, "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/\*\*|__|`/g, "")
    .replace(/^\s*[-*]\s+/gm, "· ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text.length > 900 ? `${text.slice(0, 900).trimEnd()}…` : text;
}

function renderReleases(releases) {
  const list = $("#releases");
  if (!releases.length) {
    list.innerHTML = `<div class="release"><span class="release-version">No releases yet</span>
      <p class="release-error">The first build is still on its way. Watch the repository to hear about it.</p></div>`;
    return;
  }
  list.innerHTML = releases.map((release) => {
    const tag = escapeHtml(release.tag_name || "release");
    const name = escapeHtml(release.name || release.tag_name || "Release");
    const date = release.published_at
      ? new Date(release.published_at).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
      : "unpublished";
    const notes = escapeHtml(plainNotes(release.body));
    return `<article class="release">
      <div class="release-head">
        <span class="release-version">${name}</span>
        <span class="release-date">${date}</span>
        <a class="release-tag" href="${escapeHtml(release.html_url || RELEASES_URL)}">${tag} →</a>
      </div>
      <p>${notes}</p>
    </article>`;
  }).join("");
}

function wireAssets(release) {
  if (!release || !Array.isArray(release.assets)) return;
  const assets = release.assets;
  for (const [name, extensions] of Object.entries(ASSET_EXT)) {
    const asset = assets.find((a) => extensions.some((ext) => a.name.endsWith(ext)));
    if (!asset) continue;
    const card = document.querySelector(`[data-platform="${name}"]`);
    const link = card && card.querySelector(".platform-link");
    if (link) {
      link.href = asset.browser_download_url;
      link.textContent = asset.name.length > 34 ? `${asset.name.slice(0, 31)}…` : asset.name;
    }
    if (name === platform) {
      for (const id of ["download-btn", "closing-download", "nav-download"]) {
        const link = document.getElementById(id);
        if (link) link.href = asset.browser_download_url;
      }
    }
  }
}

async function initReleases() {
  if (!CONFIGURED) {
    const pill = $("#version-pill");
    if (pill) pill.textContent = "0.2.0";
    return;
  }
  try {
    const response = await fetch(API_URL, { headers: { Accept: "application/vnd.github+json" } });
    if (!response.ok) throw new Error(`GitHub returned ${response.status}`);
    const releases = (await response.json()).filter((r) => !r.draft);
    const latest = releases.find((r) => !r.prerelease) || releases[0];
    if (latest) {
      const version = (latest.tag_name || "").replace(/^v/i, "");
      if (version) $("#version-pill").textContent = version;
      if (latest.published_at) {
        $("#release-date").textContent = `updated ${new Date(latest.published_at).toLocaleDateString(undefined, {
          year: "numeric", month: "short", day: "numeric",
        })}`;
      }
      wireAssets(latest);
    }
    renderReleases(releases);
  } catch (error) {
    const list = $("#releases");
    if (list) {
      list.innerHTML = `<div class="release">
        <span class="release-version">Changelog unavailable</span>
        <p class="release-error">GitHub could not be reached right now. Open the releases page for the full history.</p>
      </div>`;
    }
    console.warn("Mono: could not load releases", error);
  }
}

/* ---------- Start ---------- */

markPlatform();
applyLinks();
initTheme();
initScroll();
initReleases();
