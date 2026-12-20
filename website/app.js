/*
 * Mono Launcher website — plain static JS, no dependencies.
 *
 * Set FALLBACK_REPO to "owner/repo" for local previews and custom domains.
 * On GitHub Pages the owner/repo can also be inferred from the URL.
 */
const FALLBACK_REPO = "Tukkoez/mono-launcher";
const ASSET_EXT = {
  windows: [".exe", ".msi"],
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
  const name = $("#platform-name");
  if (name) name.textContent = PLATFORM_LABEL[platform];
  const card = document.querySelector(`[data-platform="${platform}"]`);
  if (card) card.classList.add("detected");
}

/* ---------- Links ---------- */

function applyLinks() {
  const github = `https://github.com/${REPO}`;
  const map = {
    "github-link": github,
    "source-btn": github,
    "nav-download": CONFIGURED ? LATEST_URL : "#download",
    "download-btn": CONFIGURED ? LATEST_URL : "#download",
    "all-releases": RELEASES_URL,
    "footer-github": github,
    "footer-releases": RELEASES_URL,
    "footer-issues": `${github}/issues`,
  };
  for (const [id, href] of Object.entries(map)) {
    const el = document.getElementById(id);
    if (el) el.href = href;
  }
  $$(".platform-link").forEach((a) => { a.href = CONFIGURED ? LATEST_URL : "#download"; });
}

/* ---------- Theme ---------- */

function initTheme() {
  const toggle = $("#theme-toggle");
  if (!toggle) return;
  toggle.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("mono-theme", next); } catch { /* storage blocked */ }
  });
}

/* ---------- Scroll effects ---------- */

function initScroll() {
  const nav = $("#nav");
  if (!nav) return;
  const onScroll = () => nav.classList.toggle("scrolled", window.scrollY > 8);
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
}

/* ---------- Info tooltips ---------- */

function initTips() {
  const layer = $("#tip-layer");
  const buttons = $$(".info");
  if (!layer || !buttons.length) return;

  let active = null;
  let pinned = false;

  function place(btn) {
    const pad = 12;
    const gap = 10;
    const rect = btn.getBoundingClientRect();
    const width = layer.offsetWidth;
    const height = layer.offsetHeight;
    let left = rect.left + rect.width / 2 - width / 2;
    left = Math.max(pad, Math.min(left, window.innerWidth - width - pad));
    let top = rect.top - height - gap;
    let below = false;
    if (btn.dataset.tipPlacement === "below" || top < pad) {
      top = rect.bottom + gap;
      below = true;
    }
    top = Math.max(pad, Math.min(top, window.innerHeight - height - pad));
    layer.style.left = `${Math.round(left)}px`;
    layer.style.top = `${Math.round(top)}px`;
    layer.classList.toggle("below", below);
    const arrow = Math.max(12, Math.min(width - 12, rect.left + rect.width / 2 - left));
    layer.style.setProperty("--arrow", `${Math.round(arrow)}px`);
  }

  function show(btn, pin = false) {
    const text = btn.dataset.tip;
    if (!text) return;
    if (active && active !== btn) active.setAttribute("aria-expanded", "false");
    active = btn;
    pinned = pin;
    btn.setAttribute("aria-expanded", "true");
    layer.textContent = text;
    layer.style.left = "-9999px";
    layer.style.top = "0px";
    layer.classList.add("visible");
    layer.setAttribute("aria-hidden", "false");
    place(btn);
  }

  function hide() {
    if (active) active.setAttribute("aria-expanded", "false");
    active = null;
    pinned = false;
    layer.classList.remove("visible", "below");
    layer.setAttribute("aria-hidden", "true");
  }

  for (const btn of buttons) {
    btn.setAttribute("aria-controls", "tip-layer");
    btn.addEventListener("mouseenter", () => {
      if (active !== btn) show(btn);
    });
    btn.addEventListener("mouseleave", () => {
      if (pinned) return;
      if (document.activeElement === btn && btn.matches(":focus-visible")) return;
      if (active === btn) hide();
    });
    btn.addEventListener("focus", () => {
      if (active !== btn || pinned) show(btn);
    });
    btn.addEventListener("blur", () => {
      if (active === btn) hide();
    });
    btn.addEventListener("click", () => {
      if (active === btn && pinned) {
        hide();
        return;
      }
      show(btn, true);
    });
  }

  document.addEventListener("pointerdown", (event) => {
    if (active && !event.target.closest(".info")) hide();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !active) return;
    const current = active;
    hide();
    current.blur();
  });
  window.addEventListener("scroll", () => {
    if (!active) return;
    const focused = document.activeElement === active && active.matches(":focus-visible");
    if (!pinned && !focused) {
      hide();
      return;
    }
    const rect = active.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > window.innerHeight) {
      hide();
      return;
    }
    place(active);
  }, { passive: true });
  window.addEventListener("resize", hide);
}

/* ---------- Releases ---------- */

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));

function formatDate(value) {
  if (!value) return "unpublished";
  return new Date(value).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function renderReleases(releases) {
  const list = $("#releases");
  if (!list) return;
  if (!releases.length) {
    list.innerHTML = `<div class="release release-error">No releases yet. <a href="${escapeHtml(RELEASES_URL)}">Watch the repository →</a></div>`;
    return;
  }
  list.innerHTML = releases.map((release) => {
    const name = escapeHtml(release.name || release.tag_name || "Release");
    const date = escapeHtml(formatDate(release.published_at));
    const href = escapeHtml(release.html_url || RELEASES_URL);
    return `<a class="release" href="${href}">
      <span class="release-version">${name}</span>
      <span class="release-date">${date}</span>
      <span class="release-arrow" aria-hidden="true">→</span>
    </a>`;
  }).join("");
}

function wireAssets(release) {
  if (!release || !Array.isArray(release.assets)) return;
  const assets = release.assets;
  for (const [name, extensions] of Object.entries(ASSET_EXT)) {
    let asset = null;
    for (const extension of extensions) {
      asset = assets.find((a) => a.name.endsWith(extension));
      if (asset) break;
    }
    if (!asset) continue;
    const card = document.querySelector(`[data-platform="${name}"]`);
    const link = card && card.querySelector(".platform-link");
    if (link) {
      link.href = asset.browser_download_url;
      link.title = asset.name;
      link.setAttribute("aria-label", `Download for ${PLATFORM_LABEL[name] || name}`);
    }
    if (name === platform) {
      for (const id of ["download-btn", "nav-download"]) {
        const el = document.getElementById(id);
        if (el) {
          el.href = asset.browser_download_url;
          el.title = asset.name;
        }
      }
    }
  }
}

async function initReleases() {
  if (!CONFIGURED) return;
  try {
    const response = await fetch(API_URL, { headers: { Accept: "application/vnd.github+json" } });
    if (!response.ok) throw new Error(`GitHub returned ${response.status}`);
    const releases = (await response.json()).filter((r) => !r.draft);
    const latest = releases.find((r) => !r.prerelease) || releases[0];
    if (latest) {
      const version = (latest.tag_name || "").replace(/^v/i, "");
      const pill = $("#version-pill");
      if (pill && version) pill.textContent = version;
      const date = $("#release-date");
      if (date && latest.published_at) date.textContent = formatDate(latest.published_at);
      wireAssets(latest);
    }
    renderReleases(releases);
  } catch (error) {
    const list = $("#releases");
    if (list) {
      list.innerHTML = `<div class="release release-error">Changelog unavailable. <a href="${escapeHtml(RELEASES_URL)}">Open releases →</a></div>`;
    }
    console.warn("Mono: could not load releases", error);
  }
}

/* ---------- Start ---------- */

markPlatform();
applyLinks();
initTheme();
initScroll();
initTips();
initReleases();
