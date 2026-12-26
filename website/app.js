  
                                                            
  
                                                                           
                                                                    
   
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

                                 

function initTheme() {
  const toggle = $("#theme-toggle");
  if (!toggle) return;
  toggle.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("mono-theme", next); } catch {                       }
    document.dispatchEvent(new CustomEvent("mono-theme-change", { detail: next }));
  });
}

                                          

function initScroll() {
  const nav = $("#nav");
  if (!nav) return;
  const onScroll = () => nav.classList.toggle("scrolled", window.scrollY > 8);
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
}

                                         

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


                                                        

function initPreview() {
  const mock = $("#launcher-preview");
  if (!mock) return;

  const q = (sel) => mock.querySelector(sel);
  const qa = (sel) => Array.from(mock.querySelectorAll(sel));

  const INSTANCES = {
    fabric: {
      name: "Mono Fabric",
      sub: "Minecraft 1.21.1 · Fabric",
      ram: "4 GB",
      loader: "Fabric",
      detail: "Fabric 1.21.1 · 4 GB · FriendsMod bundled",
      tags: ["Fabric", "4 GB", "FriendsMod + MonoOptimise", "Optimized pack · 16 chunks"],
    },
    vanilla: {
      name: "Mono Vanilla",
      sub: "Minecraft 1.21.1 · Vanilla",
      ram: "2 GB",
      loader: "Vanilla",
      detail: "Vanilla 1.21.1 · 2 GB · FriendsMod bundled",
      tags: ["Vanilla", "2 GB", "FriendsMod + MonoOptimise", "Mono Boost · 12 chunks"],
    },
    skyblock: {
      name: "Skyblock",
      sub: "Minecraft 1.20.1 · Fabric",
      ram: "3 GB",
      loader: "Fabric",
      detail: "Fabric 1.20.1 · 3 GB · launcher friends only",
      tags: ["Fabric", "3 GB", "FriendsMod needs 1.21.1", "8 chunks"],
    },
  };

  const FRIENDS = {
    tofu: {
      name: "Tofu",
      status: "Hosting a world · MC 1.21.1 Fabric",
      hosting: true,
      messages: [
        { from: "them", text: "World's open — join whenever you're ready." },
        { from: "them", text: "Voice note · 0:04", voice: true },
        { from: "me", text: "Nice, launching now." },
      ],
    },
    alex: {
      name: "Alex",
      status: "Online",
      hosting: false,
      messages: [
        { from: "them", text: "Did you see the new Skin tab? The 3D preview is so smooth." },
        { from: "me", text: "Yes! Cape synced to FriendsMod too." },
      ],
    },
    steve: {
      name: "Steve",
      status: "Offline",
      hosting: false,
      messages: [{ from: "them", text: "gg, catch you tomorrow." }],
    },
  };

  const PRESETS = {
    mono: { base: "dark", style: "mono", accent: "mono", label: "Mono B&W" },
    "polyglass-dark": { base: "dark", style: "monoglass", accent: "blue", label: "PolyGlass Blue" },
    "mono-light": { base: "light", style: "mono", accent: "mono", label: "Mono Light" },
    "polyglass-light": { base: "light", style: "monoglass", accent: "blue", label: "PolyGlass Light" },
  };
  const ACCENTS = ["mono", "blue", "green", "aqua", "violet", "amber", "rose", "orange"];

  const state = {
    tab: "home",
    instance: "fabric",
    signedIn: true,
    launch: "ready",
    launchTimer: 0,
    friend: "tofu",
    joined: false,
    messages: Object.fromEntries(
      Object.entries(FRIENDS).map(([id, f]) => [id, f.messages.map((m) => ({ ...m }))]),
    ),
    yaw: 28,
    pitch: -6,
    slim: false,
    cape: true,
    preset: "mono",
    accent: "mono",
  };

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function setTab(name) {
    const tabs = qa("[data-pv-tab]");
    const tabBtn = tabs.find((b) => b.dataset.pvTab === name);
    if (!tabBtn) return;
    state.tab = name;
    for (const btn of tabs) {
      const on = btn === tabBtn;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
      btn.tabIndex = on ? 0 : -1;
    }
    for (const panel of qa(".mock-panel")) {
      const on = panel.id === `pv-${name}`;
      panel.classList.toggle("is-active", on);
      panel.hidden = !on;
    }
    const crumb = q("#pv-crumb");
    if (crumb) crumb.textContent = `/ ${name.toUpperCase()}`;
    if (name === "friends") renderChat();
    if (name === "skin") updateSkin();
  }

  for (const btn of qa("[data-pv-tab]")) {
    btn.addEventListener("click", () => setTab(btn.dataset.pvTab));
    btn.addEventListener("keydown", (event) => {
      const tabs = qa("[data-pv-tab]");
      const idx = tabs.indexOf(btn);
      let next = -1;
      if (event.key === "ArrowDown" || event.key === "ArrowRight") next = (idx + 1) % tabs.length;
      else if (event.key === "ArrowUp" || event.key === "ArrowLeft") next = (idx - 1 + tabs.length) % tabs.length;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = tabs.length - 1;
      if (next < 0) return;
      event.preventDefault();
      const target = tabs[next];
      setTab(target.dataset.pvTab);
      target.focus();
    });
  }

  mock.addEventListener("click", (event) => {
    const goto = event.target.closest("[data-pv-goto]");
    if (goto && mock.contains(goto)) setTab(goto.dataset.pvGoto);
  });

                         
  function selectInstance(id) {
    const info = INSTANCES[id];
    if (!info) return;
    state.instance = id;
    if (state.launch !== "ready") {
      window.clearTimeout(state.launchTimer);
      state.launch = "ready";
    }
    for (const row of qa("[data-pv-instance]")) {
      const on = row.dataset.pvInstance === id;
      row.classList.toggle("is-active", on);
      row.setAttribute("aria-selected", on ? "true" : "false");
      const pick = row.querySelector(".pv-pick");
      if (pick) pick.textContent = on ? "Active" : "Use";
    }
    const name = q("#pv-active-name");
    if (name) name.textContent = info.name;
    const sub = q("#pv-active-sub");
    if (sub) sub.textContent = info.sub;
    const tags = q("#pv-active-tags");
    if (tags) {
      tags.replaceChildren(...info.tags.map((text, i) => {
        const span = document.createElement("span");
        span.className = i === info.tags.length - 1 ? "pv-tag pv-tag-accent" : "pv-tag";
        span.textContent = text;
        return span;
      }));
    }
    const ram = q("#pv-stat-ram");
    if (ram) ram.textContent = info.ram;
    const loader = q("#pv-stat-loader");
    if (loader) loader.textContent = info.loader;
    const detailName = q("#pv-instance-detail-name");
    if (detailName) detailName.textContent = info.name;
    const detailSub = q("#pv-instance-detail-sub");
    if (detailSub) detailSub.textContent = info.detail;
    updateLaunch();
  }
  for (const row of qa("[data-pv-instance]")) {
    row.addEventListener("click", () => selectInstance(row.dataset.pvInstance));
  }

                            
  function updateLaunch() {
    const btn = q("#pv-launch-btn");
    if (!btn) return;
    const instance = INSTANCES[state.instance];
    const label = q("#pv-launch-label");
    const sub = q("#pv-launch-sub");
    const note = q("#pv-launch-note");
    const noteText = q("#pv-launch-note-text");
    const orb = q("#pv-launch-orb");

    if (!state.signedIn) {
      btn.dataset.state = "signed-out";
      btn.disabled = false;
      label.textContent = "Sign in to launch";
      sub.textContent = "Google account needed";
      note.classList.remove("is-ok");
      noteText.textContent = "Sign in with Google to launch";
      orb.textContent = "→";
      return;
    }

    btn.disabled = state.launch === "launching";
    btn.dataset.state = state.launch;
    if (state.launch === "launching") {
      label.textContent = "Launching…";
      sub.textContent = `Preparing ${instance.name}`;
      note.classList.remove("is-ok");
      noteText.textContent = "Checking Java 21 · bundling mods";
      orb.textContent = "…";
    } else if (state.launch === "running") {
      label.textContent = "Game running";
      sub.textContent = "Click to stop preview";
      note.classList.add("is-ok");
      noteText.textContent = `${instance.name} is running (preview)`;
      orb.textContent = "■";
    } else {
      label.textContent = "Launch Minecraft";
      sub.textContent = "Ready to play";
      note.classList.toggle("is-ok", state.instance !== "skyblock");
      noteText.textContent = state.instance === "skyblock"
        ? "Launcher friends only on 1.20.1"
        : "Instance and account ready";
      orb.textContent = "▶";
    }
  }

  const launchBtn = q("#pv-launch-btn");
  if (launchBtn) {
    launchBtn.addEventListener("click", () => {
      if (!state.signedIn) {
        setTab("accounts");
        return;
      }
      if (state.launch === "launching") return;
      if (state.launch === "running") {
        window.clearTimeout(state.launchTimer);
        state.launch = "ready";
        updateLaunch();
        return;
      }
      state.launch = "launching";
      updateLaunch();
      state.launchTimer = window.setTimeout(() => {
        if (state.signedIn && state.launch === "launching") {
          state.launch = "running";
          updateLaunch();
        }
      }, 1100);
    });
  }

  const boostBtn = q("#pv-boost-btn");
  let boosted = false;
  if (boostBtn) {
    boostBtn.addEventListener("click", () => {
      boosted = !boosted;
      boostBtn.classList.toggle("is-boosted", boosted);
      const pill = q("#pv-boost-pill");
      if (pill) pill.textContent = boosted ? "Boost active ✓" : "Apply boost";
      const status = q("#pv-boost-status");
      if (status) status.textContent = boosted
        ? "Tuned G1GC · String dedup · 16 chunks"
        : "Tuned G1GC · 16 chunk render";
    });
  }

               
  function renderChat() {
    const friend = FRIENDS[state.friend];
    if (!friend) return;
    for (const btn of qa("[data-pv-friend]")) {
      const on = btn.dataset.pvFriend === state.friend;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    }
    const name = q("#pv-chat-name");
    if (name) name.textContent = friend.name;
    const status = q("#pv-chat-status");
    if (status) status.textContent = friend.status;
    const input = q("#pv-chat-input");
    if (input) {
      input.placeholder = state.signedIn ? `Message ${friend.name}…` : "Sign in to message friends…";
      input.disabled = !state.signedIn;
    }
    const join = q("#pv-join-btn");
    if (join) {
      join.hidden = !friend.hosting;
      join.disabled = state.joined || !state.signedIn;
      join.textContent = state.joined ? "Joined ✓" : "Join world";
    }
    const log = q("#pv-chat-log");
    if (!log) return;
    const rows = [];
    for (const message of state.messages[state.friend] || []) {
      const el = document.createElement("div");
      el.className = `pv-msg${message.from === "me" ? " is-me" : ""}${message.voice ? " is-voice" : ""}`;
      el.textContent = message.text;
      rows.push(el);
    }
    if (state.joined && state.friend === "tofu") {
      const sys = document.createElement("div");
      sys.className = "pv-msg-system";
      sys.textContent = "You joined Tofu's hosted world (preview)";
      rows.push(sys);
    }
    log.replaceChildren(...rows);
    log.scrollTop = log.scrollHeight;
  }
  for (const btn of qa("[data-pv-friend]")) {
    btn.addEventListener("click", () => {
      state.friend = btn.dataset.pvFriend;
      renderChat();
    });
  }
  const chatForm = q("#pv-chat-form");
  if (chatForm) {
    chatForm.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!state.signedIn) {
        setTab("accounts");
        return;
      }
      const input = q("#pv-chat-input");
      const text = input.value.trim();
      if (!text) return;
      state.messages[state.friend].push({ from: "me", text });
      input.value = "";
      renderChat();
      input.focus();
    });
  }
  const joinBtn = q("#pv-join-btn");
  if (joinBtn) {
    joinBtn.addEventListener("click", () => {
      if (!state.signedIn) {
        setTab("accounts");
        return;
      }
      if (state.friend !== "tofu") return;
      state.joined = true;
      renderChat();
    });
  }

                       
  const model = q("#pv-model");
  const stage = q("#pv-skin-stage");

  function updateSkin() {
    if (!model) return;
    model.style.setProperty("--yaw", String(state.yaw));
    model.style.setProperty("--pitch", String(state.pitch));
    model.classList.toggle("is-slim", state.slim);
    model.classList.toggle("is-no-cape", !state.cape);
    const angle = q("#pv-skin-angle");
    if (angle) angle.textContent = `yaw ${Math.round(((state.yaw % 360) + 360) % 360)}°`;
    for (const btn of qa("[data-pv-skin-model]")) {
      const on = (btn.dataset.pvSkinModel === "slim") === state.slim;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    }
    const cape = q("#pv-cape-toggle");
    if (cape) {
      cape.classList.toggle("is-on", state.cape);
      cape.setAttribute("aria-pressed", state.cape ? "true" : "false");
    }
  }
  for (const btn of qa("[data-pv-skin-view]")) {
    btn.addEventListener("click", () => {
      const view = btn.dataset.pvSkinView;
      if (view === "front") { state.yaw = 0; state.pitch = -4; }
      else if (view === "back") { state.yaw = 180; state.pitch = -4; }
      else { state.yaw = 28; state.pitch = -6; }
      updateSkin();
    });
  }
  for (const btn of qa("[data-pv-skin-model]")) {
    btn.addEventListener("click", () => {
      state.slim = btn.dataset.pvSkinModel === "slim";
      updateSkin();
    });
  }
  const capeToggle = q("#pv-cape-toggle");
  if (capeToggle) {
    capeToggle.addEventListener("click", () => {
      state.cape = !state.cape;
      updateSkin();
    });
  }

  let drag = null;
  if (stage) {
    stage.addEventListener("pointerdown", (event) => {
      if (event.button !== undefined && event.button !== 0) return;
      event.preventDefault();
      try { stage.setPointerCapture?.(event.pointerId); } catch {                         }
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, yaw: state.yaw, pitch: state.pitch };
      stage.classList.add("is-dragging");
    });
    stage.addEventListener("pointermove", (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      state.yaw = drag.yaw + dx * 0.6;
      state.pitch = clamp(drag.pitch + dy * 0.35, -38, 38);
      updateSkin();
    });
    const endDrag = (event) => {
      if (!drag) return;
      if (event && event.pointerId !== undefined && event.pointerId !== drag.id) return;
      try { stage.releasePointerCapture?.(drag.id); } catch {                        }
      drag = null;
      stage.classList.remove("is-dragging");
    };
    stage.addEventListener("pointerup", endDrag);
    stage.addEventListener("pointercancel", endDrag);
    stage.addEventListener("lostpointercapture", endDrag);
    stage.addEventListener("keydown", (event) => {
      if (event.key === "ArrowLeft") state.yaw -= 15;
      else if (event.key === "ArrowRight") state.yaw += 15;
      else if (event.key === "ArrowUp") state.pitch = clamp(state.pitch - 8, -38, 38);
      else if (event.key === "ArrowDown") state.pitch = clamp(state.pitch + 8, -38, 38);
      else if (event.key === "Home") { state.yaw = 28; state.pitch = -6; }
      else return;
      event.preventDefault();
      updateSkin();
    });
    stage.addEventListener("dblclick", () => {
      state.yaw = 28;
      state.pitch = -6;
      updateSkin();
    });
  }

                
  function updateAccountUI() {
    const signed = state.signedIn;
    const status = q("#pv-account-status");
    if (status) status.textContent = signed ? "Signed in" : "Signed out";
    const card = q("#pv-account-card");
    if (card) card.classList.toggle("is-out", !signed);
    const detail = q("#pv-account-detail");
    if (detail) detail.textContent = signed
      ? "Google account · signed in on this PC"
      : "Signed out · cached skin and cape stay available";
    const signBtn = q("#pv-signout-btn");
    if (signBtn) {
      signBtn.textContent = signed ? "Sign out (preview)" : "Continue with Google";
      signBtn.classList.toggle("pv-btn-solid", !signed);
      signBtn.classList.toggle("pv-btn-ghost", signed);
    }
    const homeSub = q("#pv-home-account-sub");
    if (homeSub) homeSub.textContent = signed ? "Mono · Tukkoez" : "Signed out";
    const homeDot = q("#pv-home-account-dot");
    if (homeDot) homeDot.classList.toggle("is-off", !signed);
    const stat = q("#pv-account-stat");
    if (stat) {
      stat.classList.toggle("is-off", !signed);
      const strong = stat.querySelector("strong");
      if (strong) strong.textContent = signed ? "Tukkoez" : "Signed out";
      const check = stat.querySelector(".pv-check");
      if (check) check.textContent = signed ? "✓" : "!";
    }
    const skinStatus = q("#pv-skin-status");
    if (skinStatus) skinStatus.textContent = signed ? "Signed in" : "Signed out";
    updateLaunch();
    renderChat();
  }
  const signBtn = q("#pv-signout-btn");
  if (signBtn) {
    signBtn.addEventListener("click", () => {
      state.signedIn = !state.signedIn;
      if (!state.signedIn && state.launch !== "ready") {
        window.clearTimeout(state.launchTimer);
        state.launch = "ready";
      }
      updateAccountUI();
    });
  }

                                          
  function syncSettingsUI() {
    for (const btn of qa("[data-pv-preset]")) {
      const on = btn.dataset.pvPreset === state.preset;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    }
    for (const btn of qa("[data-pv-accent]")) {
      const on = btn.dataset.pvAccent === state.accent;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    }
    const label = q("#pv-theme-current");
    if (label) label.textContent = state.preset && PRESETS[state.preset] ? PRESETS[state.preset].label : "Custom preview";
  }

  function applyPreset(id) {
    const preset = PRESETS[id];
    if (!preset) return;
    state.preset = id;
    state.accent = preset.accent;
    mock.dataset.previewBase = preset.base;
    mock.dataset.previewStyle = preset.style;
    mock.dataset.previewAccent = preset.accent;
    syncSettingsUI();
  }

  for (const btn of qa("[data-pv-preset]")) {
    btn.addEventListener("click", () => applyPreset(btn.dataset.pvPreset));
  }
  for (const btn of qa("[data-pv-accent]")) {
    btn.addEventListener("click", () => {
      const accent = btn.dataset.pvAccent;
      if (!ACCENTS.includes(accent)) return;
      state.accent = accent;
      mock.dataset.previewAccent = accent;
      const base = mock.dataset.previewBase;
      const style = mock.dataset.previewStyle;
      state.preset = Object.keys(PRESETS).find((id) => {
        const preset = PRESETS[id];
        return preset.base === base && preset.style === style && preset.accent === accent;
      }) || null;
      syncSettingsUI();
    });
  }

  document.addEventListener("mono-theme-change", (event) => {
    applyPreset(event.detail === "light" ? "mono-light" : "mono");
  });

             
  selectInstance("fabric");
  const initialTheme = document.documentElement.dataset.theme;
  applyPreset(initialTheme === "light" ? "mono-light" : "mono");
  updateAccountUI();
  updateSkin();
  setTab("home");
}

                                 

markPlatform();
applyLinks();
initTheme();
initScroll();
initTips();
initPreview();
initReleases();
