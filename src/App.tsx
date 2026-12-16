import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, type AccountStore, type FriendsView, type Instance, type LauncherSettings, type UpdateInfo } from "./lib/api";
import type { Accent, Ctx, Tab, Theme } from "./lib/ctx";
import { errorText, pngDataUrl } from "./lib/format";
import { useGame } from "./lib/game";
import { markInstanceUsed } from "./lib/recent";
import { LaunchDialog } from "./components/LaunchDialog";
import { IntroModal } from "./components/IntroModal";
import { PlayerAvatar } from "./components/PlayerAvatar";
import { TitleBar } from "./components/TitleBar";
import { ResizeHandles } from "./components/ResizeHandles";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { AnyIcon, type ExtraIconName } from "./components/icons-extra";
import { useToast } from "./components/Toasts";
import type { IconName } from "./components/ui";

// Each page is a separate chunk. The 3D skin viewer only loads when Skins is opened.
const Home = lazy(() => import("./pages/Home").then((m) => ({ default: m.Home })));
const Instances = lazy(() => import("./pages/Instances").then((m) => ({ default: m.Instances })));
const Skins = lazy(() => import("./pages/Skins").then((m) => ({ default: m.Skins })));
const Friends = lazy(() => import("./pages/Friends").then((m) => ({ default: m.Friends })));
const Accounts = lazy(() => import("./pages/Accounts").then((m) => ({ default: m.Accounts })));
const Settings = lazy(() => import("./pages/Settings").then((m) => ({ default: m.Settings })));

const TABS: { name: Tab; icon: IconName | ExtraIconName }[] = [
  { name: "Home", icon: "home" },
  { name: "Instances", icon: "box" },
  { name: "Skins", icon: "shirt" },
  { name: "Friends", icon: "users" },
  { name: "Accounts", icon: "user" },
  { name: "Settings", icon: "sliders" },
];

const FRIEND_POLL_MS = 25_000;

export default function App() {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("Home");
  const [instances, setInstances] = useState<Instance[]>([]);
  const [activeId, setActiveIdState] = useState(localStorage.getItem("activeInstance") ?? "");
  const [accounts, setAccounts] = useState<AccountStore>({ accounts: [], active: null, legacy: [] });
  const [friends, setFriends] = useState<FriendsView | null>(null);
  const [hostedWorld, setHostedWorld] = useState<string | null>(null);
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [pendingJoinCode, setPendingJoinCode] = useState<string | null>(null);
  const [updateNotice, setUpdateNotice] = useState<UpdateInfo | null>(null);
  const [settings, setSettings] = useState<LauncherSettings | null>(null);
  const [introOpen, setIntroOpen] = useState(false);
  const [theme, setThemeState] = useState<Theme>((localStorage.getItem("theme") as Theme) ?? "dark");
  const [accents, setAccentsState] = useState(localStorage.getItem("accents") !== "off");
  const [accent, setAccentState] = useState<Accent>(() => {
    const saved = localStorage.getItem("accent");
    return saved === "aqua" || saved === "violet" || saved === "amber" ? saved : "green";
  });
  const [loading, setLoading] = useState(true);
  const [launchOpen, setLaunchOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [skinHeads, setSkinHeads] = useState<Record<string, string>>({});
  const [capeUrls, setCapeUrls] = useState<Record<string, string>>({});
  const [skinRev, setSkinRev] = useState(0);
  const mainRef = useRef<HTMLElement>(null);
  const game = useGame(useCallback((m: string) => toast(m, "error"), [toast]));

  const refresh = useCallback(async () => {
    setInstances(await api.listInstances());
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [list, store, loadedSettings] = await Promise.all([
          api.listInstances(),
          api.listAccounts(),
          api.getSettings().catch(() => null),
        ]);
        if (cancelled) return;
        setInstances(list);
        setAccounts(store);
        if (loadedSettings) {
          setSettings(loadedSettings);
          if (!loadedSettings.welcomeSeen) setIntroOpen(true);
        }
      } catch (e) {
        if (!cancelled) toast(errorText(e), "error");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [toast]);

  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => { document.documentElement.dataset.accents = accents ? "on" : "off"; }, [accents]);
  useEffect(() => { document.documentElement.dataset.accent = accent; }, [accent]);

  useEffect(() => {
    if (!instances.length) {
      if (activeId) {
        localStorage.removeItem("activeInstance");
        setActiveIdState("");
      }
      return;
    }
    if (!instances.some((i) => i.id === activeId)) {
      const next = instances[0].id;
      localStorage.setItem("activeInstance", next);
      setActiveIdState(next);
    }
  }, [instances, activeId]);

  useEffect(() => { if (mainRef.current) mainRef.current.scrollTop = 0; }, [tab]);

  const setActiveId = (id: string) => {
    localStorage.setItem("activeInstance", id);
    markInstanceUsed(id);
    setActiveIdState(id);
  };
  const setTheme = (t: Theme) => { localStorage.setItem("theme", t); setThemeState(t); };
  const setAccents = (on: boolean) => { localStorage.setItem("accents", on ? "on" : "off"); setAccentsState(on); };
  const setAccent = (a: Accent) => { localStorage.setItem("accent", a); setAccentState(a); };

  const openLaunch = (instanceId?: string) => {
    if (instanceId) setActiveId(instanceId);
    setLaunchOpen(true);
  };

  const openCreateInstance = () => {
    setLaunchOpen(false);
    setCreateOpen(true);
    setTab("Instances");
  };

  const active = instances.find((i) => i.id === activeId) ?? instances[0];
  const player = accounts.accounts.find((a) => a.id === accounts.active);
  const activeRunning = Boolean(active && game.running[active.id]);
  const signedInId = player?.signedIn ? player.id : null;

  // Friends, presence and the shared world address are synced through the
  // hosted Mono Account. Polling every 25s also acts as the online heartbeat
  // (the service shows a friend online for 90s after their last request).
  useEffect(() => {
    if (!signedInId) {
      setFriends(null);
      setHostedWorld(null);
      setUnread({});
      return;
    }
    let cancelled = false;
    let first = true;
    const sync = async () => {
      try {
        const [view, world, counts] = await Promise.all([
          api.listFriends(),
          api.getFriendPresence(),
          api.unreadMessages().catch(() => null),
        ]);
        if (cancelled) return;
        setFriends(view);
        setHostedWorld(world);
        if (counts) setUnread(counts.counts);
      } catch (e) {
        if (!cancelled && first) toast(errorText(e), "error");
      } finally {
        first = false;
      }
    };
    void sync();
    const timer = window.setInterval(sync, FRIEND_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [signedInId, toast]);

  const refreshFriends = useCallback(async () => {
    if (!signedInId) return;
    const [view, world] = await Promise.all([api.listFriends(), api.getFriendPresence()]);
    setFriends(view);
    setHostedWorld(world);
  }, [signedInId]);

  const refreshUnread = useCallback(async () => {
    if (!signedInId) return;
    try {
      const view = await api.unreadMessages();
      setUnread(view.counts);
    } catch {
      /* presence polling retries later */
    }
  }, [signedInId]);

  // Detect a new signed release once per app start and nudge the user to
  // Settings, where the Tauri updater verifies and installs it in place.
  useEffect(() => {
    if (loading) return;
    let alive = true;
    const timer = window.setTimeout(async () => {
      try {
        const info = await api.checkUpdate();
        if (!alive || !info.available) return;
        setUpdateNotice(info);
        toast(`Mono ${info.latest} is available — open Settings to install it.`, "info");
      } catch {
        /* offline or no release yet */
      }
    }, 2500);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [loading, toast]);

  const openIntro = useCallback(() => setIntroOpen(true), []);

  const closeIntro = useCallback(async () => {
    setIntroOpen(false);
    if (!settings || settings.welcomeSeen) return;
    const next = { ...settings, welcomeSeen: true };
    setSettings(next);
    try {
      await api.saveSettings(next);
    } catch (e) {
      toast(errorText(e), "error");
    }
  }, [settings, toast]);

  useEffect(() => {
    if (!accounts.accounts.length) {
      setSkinHeads({});
      setCapeUrls({});
      return;
    }
    let stale = false;
    (async () => {
      const heads: Record<string, string> = {};
      const capes: Record<string, string> = {};
      await Promise.all(accounts.accounts.map(async (a) => {
        const [skin, cape] = await Promise.allSettled([api.readProfileSkin(a.uuid), api.readProfileCape(a.uuid)]);
        if (skin.status === "fulfilled" && skin.value?.length) heads[a.uuid] = pngDataUrl(skin.value);
        if (cape.status === "fulfilled" && cape.value?.length) capes[a.uuid] = pngDataUrl(cape.value);
      }));
      if (!stale) {
        setSkinHeads(heads);
        setCapeUrls(capes);
      }
    })();
    return () => { stale = true; };
  }, [accounts.accounts, skinRev]);

  const refreshSkins = useCallback(() => setSkinRev((v) => v + 1), []);

  const ctx: Ctx = useMemo(() => ({
    instances, active, setActiveId, refresh, accounts, setAccounts,
    skinHeads, capeUrls, refreshSkins,
    friends, setFriends, refreshFriends, hostedWorld,
    unread, refreshUnread, pendingJoinCode, setPendingJoinCode,
    openIntro,
    theme, setTheme, accents, setAccents, accent, setAccent,
    openLaunch,
    createOpen, setCreateOpen, openCreateInstance,
    navigate: setTab,
    loading,
    game,
  }), [
    instances, active, refresh, accounts, skinHeads, capeUrls, refreshSkins,
    friends, refreshFriends, hostedWorld, unread, refreshUnread, pendingJoinCode,
    openIntro, theme, accents, accent, loading, createOpen, game,
  ]);

  return (
    <div className="window">
      <TitleBar theme={theme} tab={tab} onToggleTheme={() => setTheme(theme === "dark" ? "light" : "dark")} />
      <div className="app">
        <aside className="sidebar">
          <div className="brand">
            <span className="brand-mark">M<span className="brand-dot" /></span>
            <span className="brand-text"><strong>MONO</strong><span>LAUNCHER</span></span>
          </div>

          <nav className="nav-list" aria-label="Main navigation">
            {TABS.map((t) => {
              const on = t.name === tab;
              const unreadTotal = Object.values(unread).reduce((sum, n) => sum + n, 0);
              const badge = t.name === "Friends"
                ? (friends ? friends.incoming.length + friends.friends.filter((f) => f.hosting && f.world).length : 0) + unreadTotal
                : 0;
              return (
                <button key={t.name} className={on ? "tab on" : "tab"} onClick={() => setTab(t.name)}
                  aria-current={on ? "page" : undefined} aria-label={t.name} title={t.name}>
                  <AnyIcon name={t.icon} />
                  <span className="tab-label">{t.name}</span>
                  {badge > 0 && t.name !== tab && <span className="tab-badge" aria-label={`${badge} friend updates`}>{badge}</span>}
                  {on && <span className="tab-mark" />}
                </button>
              );
            })}
          </nav>

          <div className="grow" />

          <div className="side-profile">
            <div className="profile-row">
              {player
                ? <PlayerAvatar src={skinHeads[player.uuid]} />
                : <PlayerAvatar placeholder="none" />}
              <span className="col profile-copy">
                <strong>{player?.name ?? "No account"}</strong>
                <span className="muted tiny">{active?.name ?? "No instance"}</span>
              </span>
              <button className="quick-play" onClick={() => openLaunch()} aria-label={activeRunning ? "Open game console" : "Launch Minecraft"}
                title={activeRunning ? "Game running — open console" : "Launch Minecraft"}>
                <AnyIcon name={activeRunning ? "terminal" : "play"} size={15} />
              </button>
            </div>
            <p className="side-version"><span className="status-dot" />v0.3.0 Beta{activeRunning ? " · game running" : ""}</p>
            {updateNotice && (
              <button type="button" className="side-update" onClick={() => setTab("Settings")}>
                <AnyIcon name="download" size={12} />Mono {updateNotice.latest} available
              </button>
            )}
          </div>
        </aside>

        <main ref={mainRef} id="main">
          <div className="page">
            <ErrorBoundary key={tab}>
              <Suspense fallback={<PageFallback />}>
                {tab === "Home" && <Home c={ctx} />}
                {tab === "Instances" && <Instances c={ctx} />}
                {tab === "Skins" && <Skins c={ctx} />}
                {tab === "Friends" && <Friends c={ctx} />}
                {tab === "Accounts" && <Accounts c={ctx} />}
                {tab === "Settings" && <Settings c={ctx} />}
              </Suspense>
            </ErrorBoundary>
          </div>
        </main>

        <LaunchDialog c={ctx} open={launchOpen} onClose={() => setLaunchOpen(false)} />
      </div>
      <IntroModal open={introOpen} onClose={closeIntro} />
      <ResizeHandles />
    </div>
  );
}

function PageFallback() {
  return (
    <div aria-busy="true">
      <div className="skeleton skeleton-head" />
      <div className="skeleton skeleton-hero" />
      <div className="skeleton-grid">
        <div className="skeleton skeleton-card" />
        <div className="skeleton skeleton-card" />
        <div className="skeleton skeleton-card" />
      </div>
    </div>
  );
}
