import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { api, type AccountStore, type Instance } from "./lib/api";
import type { Accent, Ctx, Tab, Theme } from "./lib/ctx";
import { errorText, pngDataUrl } from "./lib/format";
import { useGame } from "./lib/game";
import { markInstanceUsed } from "./lib/recent";
import { LaunchDialog } from "./components/LaunchDialog";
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
const Mods = lazy(() => import("./pages/Mods").then((m) => ({ default: m.Mods })));
const Skins = lazy(() => import("./pages/Skins").then((m) => ({ default: m.Skins })));
const Accounts = lazy(() => import("./pages/Accounts").then((m) => ({ default: m.Accounts })));
const Settings = lazy(() => import("./pages/Settings").then((m) => ({ default: m.Settings })));

const TABS: { name: Tab; icon: IconName | ExtraIconName }[] = [
  { name: "Home", icon: "home" },
  { name: "Instances", icon: "box" },
  { name: "Mods", icon: "puzzle" },
  { name: "Skins", icon: "shirt" },
  { name: "Accounts", icon: "user" },
  { name: "Settings", icon: "sliders" },
];

export default function App() {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("Home");
  const [instances, setInstances] = useState<Instance[]>([]);
  const [activeId, setActiveIdState] = useState(localStorage.getItem("activeInstance") ?? "");
  const [accounts, setAccounts] = useState<AccountStore>({ accounts: [], active: null });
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
        const [list, store] = await Promise.all([api.listInstances(), api.listAccounts()]);
        if (cancelled) return;
        setInstances(list);
        setAccounts(store);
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

  const ctx: Ctx = {
    instances, active, setActiveId, refresh, accounts, setAccounts,
    skinHeads, capeUrls, refreshSkins,
    theme, setTheme, accents, setAccents, accent, setAccent,
    openLaunch,
    createOpen, setCreateOpen, openCreateInstance,
    navigate: setTab,
    loading,
    game,
  };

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
              return (
                <button key={t.name} className={on ? "tab on" : "tab"} onClick={() => setTab(t.name)}
                  aria-current={on ? "page" : undefined} aria-label={t.name} title={t.name}>
                  <AnyIcon name={t.icon} />
                  <span className="tab-label">{t.name}</span>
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
            <p className="side-version"><span className="status-dot" />v0.2.0{activeRunning ? " · game running" : ""}</p>
          </div>
        </aside>

        <main ref={mainRef} id="main">
          <div className="page">
            <ErrorBoundary key={tab}>
              <Suspense fallback={<PageFallback />}>
                {tab === "Home" && <Home c={ctx} />}
                {tab === "Instances" && <Instances c={ctx} />}
                {tab === "Mods" && <Mods c={ctx} />}
                {tab === "Skins" && <Skins c={ctx} />}
                {tab === "Accounts" && <Accounts c={ctx} />}
                {tab === "Settings" && <Settings c={ctx} />}
              </Suspense>
            </ErrorBoundary>
          </div>
        </main>

        <LaunchDialog c={ctx} open={launchOpen} onClose={() => setLaunchOpen(false)} />
      </div>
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
