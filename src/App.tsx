import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { api, type AccountStore, type FriendsView, type Instance, type LauncherSettings, type UpdateInfo } from "./lib/api";
import { TAB_IDS, parseThemeStyle, readStoredAccent, type Accent, type Ctx, type CustomTheme, type Tab, type Theme, type ThemeStyle } from "./lib/ctx";
import {
  CUSTOM_THEME_ACTIVE_KEY,
  CUSTOM_THEME_KEY,
  SHORTCUTS_KEY,
  applyThemeState,
  matchingPreset,
  parseCustomThemes,
  parseShortcuts,
  themePreset,
} from "./lib/theme";
import { errorText, maskEmail } from "./lib/format";
import { useGame } from "./lib/game";
import { markInstanceUsed } from "./lib/recent";
import { loaderName } from "./lib/palette";
import { LaunchDialog } from "./components/LaunchDialog";
import { IntroModal } from "./components/IntroModal";
import { AccountAvatar, FriendAvatarView } from "./components/SkinnedAvatar";
import { CommandPalette } from "./components/CommandPalette";
import { Modal } from "./components/Modal";
import { SplashScreen } from "./components/SplashScreen";
import { TitleBar } from "./components/TitleBar";
import { ResizeHandles } from "./components/ResizeHandles";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { AnyIcon, type ExtraIconName } from "./components/icons-extra";
import { useToast } from "./components/Toasts";
import { Icon, type IconName } from "./components/ui";

                                 
const Home = lazy(() => import("./pages/Home").then((m) => ({ default: m.Home })));
const Instances = lazy(() => import("./pages/Instances").then((m) => ({ default: m.Instances })));
const Friends = lazy(() => import("./pages/Friends").then((m) => ({ default: m.Friends })));
const Skin = lazy(() => import("./pages/Skin").then((m) => ({ default: m.Skin })));
const Accounts = lazy(() => import("./pages/Accounts").then((m) => ({ default: m.Accounts })));
const Settings = lazy(() => import("./pages/Settings").then((m) => ({ default: m.Settings })));

const TABS: { name: Tab; icon: IconName | ExtraIconName }[] = [
  { name: "Home", icon: "home" },
  { name: "Instances", icon: "box" },
  { name: "Friends", icon: "users" },
  { name: "Skin", icon: "shirt" },
  { name: "Accounts", icon: "user" },
  { name: "Settings", icon: "sliders" },
];

const TAB_BY_NAME = new Map(TABS.map((t) => [t.name, t]));

const NAV_GROUPS: { label: string; tabs: Tab[] }[] = [
  { label: "PLAY", tabs: ["Home", "Instances"] },
  { label: "SOCIAL", tabs: ["Friends"] },
  { label: "PERSONALIZATION", tabs: ["Skin", "Accounts"] },
  { label: "LAUNCHER", tabs: ["Settings"] },
];

const FRIEND_POLL_MS = 25_000;

function readInitialTheme() {
  const customs = parseCustomThemes(localStorage.getItem(CUSTOM_THEME_KEY));
  const activeId = localStorage.getItem(CUSTOM_THEME_ACTIVE_KEY);
  const custom = customs.find((theme) => theme.id === activeId) ?? null;
  const storedTheme: Theme = localStorage.getItem("theme") === "light" ? "light" : "dark";
  const style = parseThemeStyle(localStorage.getItem("themeStyle"));
  const accent = readStoredAccent();
  const accounts = localStorage.getItem("accents") !== "off";
                                                                     
  localStorage.setItem("themeStyle", style);
  localStorage.setItem("accent", accent);
  return {
    customs,
    custom,
    theme: custom?.base ?? storedTheme,
    themeStyle: custom?.style ?? style,
    accents: accounts,
    accent,
  };
}

export default function App() {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("Home");
  const [instances, setInstances] = useState<Instance[]>([]);
  const [activeId, setActiveIdState] = useState(localStorage.getItem("activeInstance") ?? "");
  const [accounts, setAccounts] = useState<AccountStore>({ accounts: [], active: null, legacy: [] });
  const [friends, setFriends] = useState<FriendsView | null>(null);
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [pendingJoinFriend, setPendingJoinFriend] = useState<string | null>(null);
  const [updateNotice, setUpdateNotice] = useState<UpdateInfo | null>(null);
  const [settings, setSettings] = useState<LauncherSettings | null>(null);
  const [introOpen, setIntroOpen] = useState(false);
  const [boot] = useState(readInitialTheme);
  const [theme, setThemeState] = useState<Theme>(boot.theme);
  const [themeStyle, setThemeStyleState] = useState<ThemeStyle>(boot.themeStyle);
  const [accents, setAccentsState] = useState(boot.accents);
  const [accent, setAccentState] = useState<Accent>(boot.accent);
  const [customThemes, setCustomThemes] = useState<CustomTheme[]>(boot.customs);
  const [customThemeId, setCustomThemeId] = useState<string | null>(boot.custom?.id ?? null);
  const [shortcuts, setShortcutsState] = useState<Tab[]>(() => parseShortcuts(localStorage.getItem(SHORTCUTS_KEY)));
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [launchOpen, setLaunchOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [optimizedOpen, setOptimizedOpen] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const game = useGame(useCallback((m: string) => toast(m, "error"), [toast]));
  const gameRunning = Object.values(game.running).some(Boolean);
  const gameWasRunning = useRef(false);

  const refresh = useCallback(async () => {
    setInstances(await api.listInstances());
  }, []);

  const refreshAccounts = useCallback(async () => {
    try {
      setAccounts(await api.listAccounts());
    } catch {
                                                                     
    }
  }, []);

  const syncActiveSkin = useCallback(async () => {
    try {
      setAccounts(await api.syncActiveSkin());
    } catch {
                                                                                  
    }
  }, []);

                                                                            
                                                                      
  useEffect(() => {
    const justExited = gameWasRunning.current && !gameRunning;
    gameWasRunning.current = gameRunning;
    if (justExited) void syncActiveSkin();
  }, [gameRunning, syncActiveSkin]);

  useEffect(() => {
    let cancelled = false;
    const started = performance.now();
    (async () => {
      try {
                                                                             
                                                             
        const data = await api.bootstrap();
        if (cancelled) return;
        setInstances(data.instances);
        setAccounts(data.accounts);
        setSettings(data.settings);
        if (!data.settings.welcomeSeen) setIntroOpen(true);
      } catch (e) {
        if (!cancelled) {
          setLoadFailed(true);
          toast(errorText(e), "error");
        }
      } finally {
        if (!cancelled) {
                                                                             
                                                               
          const wait = Math.max(0, 240 - (performance.now() - started));
          window.setTimeout(() => { if (!cancelled) setLoading(false); }, wait);
        }
      }
    })();
    return () => { cancelled = true; };
  }, [toast]);

                                                                           
                                                                           
                                                                               
                                                         
  useEffect(() => {
    const onFocus = () => {
      void refreshAccounts();
      if (gameWasRunning.current || gameRunning) void syncActiveSkin();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void refreshAccounts();
        if (gameWasRunning.current || gameRunning) void syncActiveSkin();
      }
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refreshAccounts, syncActiveSkin, gameRunning]);

  const activeCustomTheme = useMemo(
    () => customThemes.find((t) => t.id === customThemeId) ?? null,
    [customThemes, customThemeId],
  );
  useEffect(() => {
    applyThemeState(document.documentElement, {
      theme,
      themeStyle,
      accents,
      accent,
      custom: activeCustomTheme,
    });
  }, [theme, themeStyle, accents, accent, activeCustomTheme]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((open) => !open);
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey && /^[1-9]$/.test(e.key)) {
        const target = shortcuts[Number(e.key) - 1];
        if (target) {
          e.preventDefault();
          setTab(target);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shortcuts]);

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
  const clearCustomTheme = () => {
    localStorage.removeItem(CUSTOM_THEME_ACTIVE_KEY);
    setCustomThemeId(null);
  };
  const setTheme = (t: Theme) => {
    clearCustomTheme();
    localStorage.setItem("theme", t);
    setThemeState(t);
  };
  const setThemeStyle = (style: ThemeStyle) => {
    clearCustomTheme();
    localStorage.setItem("themeStyle", style);
    setThemeStyleState(style);
  };
  const setAccents = (on: boolean) => {
    clearCustomTheme();
    localStorage.setItem("accents", on ? "on" : "off");
    setAccentsState(on);
  };
  const setAccent = (a: Accent) => {
    clearCustomTheme();
    localStorage.setItem("accent", a);
    setAccentState(a);
  };
  const applyThemePreset = (id: string) => {
    const preset = themePreset(id);
    if (!preset) return;
    clearCustomTheme();
    localStorage.setItem("theme", preset.base);
    localStorage.setItem("themeStyle", preset.style);
    localStorage.setItem("accent", preset.accent);
    localStorage.setItem("accents", "on");
    setThemeState(preset.base);
    setThemeStyleState(preset.style);
    setAccentState(preset.accent);
    setAccentsState(true);
  };
  const applyCustomTheme = (t: CustomTheme) => {
    setCustomThemes((list) => {
      const next = list.some((item) => item.id === t.id)
        ? list.map((item) => (item.id === t.id ? t : item))
        : [...list, t];
      localStorage.setItem(CUSTOM_THEME_KEY, JSON.stringify(next));
      return next;
    });
    localStorage.setItem(CUSTOM_THEME_ACTIVE_KEY, t.id);
    localStorage.setItem("theme", t.base);
    localStorage.setItem("themeStyle", t.style);
    localStorage.setItem("accents", "on");
    setThemeState(t.base);
    setThemeStyleState(t.style);
    setAccentsState(true);
    setCustomThemeId(t.id);
  };
  const saveCustomTheme = (t: CustomTheme) => {
    setCustomThemes((list) => {
      const next = list.some((item) => item.id === t.id)
        ? list.map((item) => (item.id === t.id ? t : item))
        : [...list, t];
      localStorage.setItem(CUSTOM_THEME_KEY, JSON.stringify(next));
      return next;
    });
  };
  const deleteCustomTheme = (id: string) => {
    setCustomThemes((list) => {
      const next = list.filter((item) => item.id !== id);
      localStorage.setItem(CUSTOM_THEME_KEY, JSON.stringify(next));
      return next;
    });
    if (customThemeId === id) {
      clearCustomTheme();
      setThemeStyleState("mono");
      setAccentState("mono");
      setAccentsState(true);
      localStorage.setItem("themeStyle", "mono");
      localStorage.setItem("accent", "mono");
      localStorage.setItem("accents", "on");
    }
  };
  const setShortcuts = (tabs: Tab[]) => {
    const next = tabs.filter((name, index) => tabs.indexOf(name) === index);
    localStorage.setItem(SHORTCUTS_KEY, JSON.stringify(next));
    setShortcutsState(next);
  };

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
  const missingEmailId = player?.kind === "mono" && player.signedIn && !player.email ? player.id : null;
  const onlineFriends = (friends?.friends ?? []).filter((f) => f.online);
  const activeRunning = Boolean(active && game.running[active.id]);
  const signedInId = player?.signedIn ? player.id : null;

                                                                           
                                                                             
                                                                   
  useEffect(() => {
    if (!missingEmailId) return;
    let cancelled = false;
    const sync = async () => {
      try {
        const store = await api.refreshAccountProfile(missingEmailId);
        if (!cancelled) setAccounts(store);
      } catch {
                                                                                
      }
    };
    void sync();
    const onFocus = () => { void sync(); };
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
    };
  }, [missingEmailId]);

                                                                          
                                                                             
                                                  
  useEffect(() => {
    setFriends(null);
    setUnread({});
    setPendingJoinFriend(null);
    if (!signedInId) return;
    let cancelled = false;
    let first = true;
    const sync = async () => {
      try {
        const [view, counts] = await Promise.all([
          api.listFriends(),
          api.unreadMessages().catch(() => null),
        ]);
        if (cancelled) return;
        setFriends(view);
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
    setFriends(await api.listFriends());
  }, [signedInId]);

  const refreshUnread = useCallback(async () => {
    if (!signedInId) return;
    try {
      const view = await api.unreadMessages();
      setUnread(view.counts);
    } catch {
                                 
    }
  }, [signedInId]);

                                                                         
                                                                         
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

  const ctx: Ctx = useMemo(() => ({
    instances, active, setActiveId, refresh, accounts, setAccounts, refreshAccounts,
    friends, setFriends, refreshFriends, unread, refreshUnread,
    pendingJoinFriend, setPendingJoinFriend,
    openIntro,
    theme, setTheme, themeStyle, setThemeStyle, accents, setAccents, accent, setAccent,
    themePreset: activeCustomTheme ? null : matchingPreset(theme, themeStyle, accent, accents),
    applyThemePreset, customThemes, activeCustomTheme, applyCustomTheme, saveCustomTheme, deleteCustomTheme,
    shortcuts, setShortcuts,
    openLaunch,
    createOpen, setCreateOpen, openCreateInstance,
    optimizedOpen, setOptimizedOpen,
    navigate: setTab,
    loading,
    game,
  }), [
    instances, active, refresh, accounts, refreshAccounts, friends, refreshFriends, unread, refreshUnread,
    pendingJoinFriend, openIntro, theme, themeStyle, accents, accent, activeCustomTheme, customThemes,
    shortcuts, loading, createOpen, optimizedOpen, game,
  ]);

  return (
    <div className="window">
      <SplashScreen visible={loading} error={loadFailed} />
      <TitleBar theme={theme} tab={tab} onToggleTheme={() => setTheme(theme === "dark" ? "light" : "dark")} />
      <div className="app">
        <aside className="sidebar">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
                <path d="M12 1.5c.7 5.6 4.9 9.8 10.5 10.5-5.6.7-9.8 4.9-10.5 10.5C11.3 16.9 7.1 12.7 1.5 12 7.1 11.3 11.3 7.1 12 1.5z" />
              </svg>
            </span>
            <span className="brand-text"><strong>MONO</strong><span>LAUNCHER</span></span>
          </div>

          <button type="button" className="side-search" onClick={() => setSearchOpen(true)}>
            <AnyIcon name="search" size={14} />
            <span>Search launcher…</span>
            <kbd>Ctrl K</kbd>
          </button>

          <nav className="nav-list" aria-label="Main navigation">
            {NAV_GROUPS.map((group) => (
              <div key={group.label} className="nav-group">
                <span className="nav-label">{group.label}</span>
                {group.tabs.map((name) => {
                  const t = TAB_BY_NAME.get(name);
                  if (!t) return null;
                  const on = t.name === tab;
                  const unreadTotal = Object.values(unread).reduce((sum, n) => sum + n, 0);
                  const badge = t.name === "Friends"
                    ? (friends ? friends.incoming.length + friends.friends.filter((f) => f.hosting).length : 0) + unreadTotal
                    : 0;
                  return (
                    <button key={t.name} className={on ? "tab on" : "tab"} onClick={() => setTab(t.name)}
                      aria-current={on ? "page" : undefined} aria-label={t.name} title={t.name}>
                      {on && (
                        <motion.span
                          layoutId="nav-pill"
                          className="tab-pill"
                          transition={{ type: "spring", stiffness: 520, damping: 38, mass: 0.7 }}
                        />
                      )}
                      <AnyIcon name={t.icon} />
                      <span className="tab-label">{t.name}</span>
                      {badge > 0 && t.name !== tab && <span className="tab-badge" aria-label={`${badge} friend updates`}>{badge}</span>}
                      {on && <span className="tab-mark" />}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>

          <div className="side-social">
            <div className="side-social-head">
              <span>ONLINE</span>
              {player && friends && <span className="side-social-count">{onlineFriends.length} online</span>}
            </div>
            {player ? (
              onlineFriends.length > 0 ? (
                <div className="side-social-list">
                  {onlineFriends.slice(0, 3).map((f) => (
                    <button
                      key={f.name}
                      type="button"
                      className="side-friend"
                      onClick={() => setTab("Friends")}
                      title={`${f.name} · online${f.hosting ? " · hosting a world" : ""}`}
                    >
                      <FriendAvatarView friend={f} size="small" />
                      <span className="col side-friend-copy">
                        <strong>{f.name}</strong>
                        <span>{f.hosting ? "Hosting a world" : "Online"}</span>
                      </span>
                      <span className="presence-dot on" />
                    </button>
                  ))}
                  {onlineFriends.length > 3 && (
                    <span className="side-social-more">+{onlineFriends.length - 3} more online</span>
                  )}
                </div>
              ) : (
                <button type="button" className="side-social-empty" onClick={() => setTab("Friends")}>
                  <span className="presence-dot" />
                  <span>{friends ? "No friends online" : "Loading friends…"}</span>
                </button>
              )
            ) : (
              <button type="button" className="side-social-empty" onClick={() => setTab("Accounts")}>
                <AnyIcon name="users" size={13} />
                <span>Sign in to see friends</span>
              </button>
            )}
          </div>

          <div className="side-shortcuts">
            <div className="side-shortcuts-head">
              <span>SHORTCUTS</span>
              <button
                type="button"
                className="side-shortcuts-add"
                onClick={() => setShortcutsOpen(true)}
                aria-label="Add a tab shortcut"
                title="Add a tab shortcut"
              >
                <AnyIcon name="plus" size={12} />
              </button>
            </div>
            {shortcuts.length > 0 ? (
              <div className="side-shortcuts-list">
                {shortcuts.map((name, index) => {
                  const meta = TAB_BY_NAME.get(name);
                  if (!meta) return null;
                  const on = name === tab;
                  return (
                    <div key={name} className={on ? "side-shortcut on" : "side-shortcut"}>
                      <button
                        type="button"
                        className="side-shortcut-open"
                        onClick={() => setTab(name)}
                        aria-current={on ? "page" : undefined}
                        title={`${name} · Alt+${index + 1}`}
                      >
                        <AnyIcon name={meta.icon} size={14} />
                        <span className="tab-label">{name}</span>
                        <kbd>Alt {index + 1}</kbd>
                      </button>
                      <button
                        type="button"
                        className="side-shortcut-remove"
                        onClick={() => setShortcuts(shortcuts.filter((t) => t !== name))}
                        aria-label={`Remove ${name} shortcut`}
                        title={`Remove ${name} shortcut`}
                      >
                        <Icon name="x" size={12} />
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <button type="button" className="side-shortcuts-empty" onClick={() => setShortcutsOpen(true)}>
                <AnyIcon name="key" size={13} />
                <span>Add a tab shortcut</span>
              </button>
            )}
          </div>

          <div className="grow" />

          <div className="side-account-note">
            <AnyIcon name="shield" size={12} />
            <span>Session saved in OS keychain</span>
          </div>

          <div className="side-profile">
            <div className="profile-row" title={player ? `Mono Account ${player.name} · Minecraft player ${player.minecraftName}` : undefined}>
              <AccountAvatar account={player} />
              <span className="col profile-copy">
                <strong>{player?.name ?? "No account"}</strong>
                <span className="muted tiny">{player ? maskEmail(player.email) : active?.name ?? "No instance"}</span>
              </span>
              <button className="quick-play" onClick={() => openLaunch()} aria-label={activeRunning ? "Open game console" : "Launch Minecraft"}
                title={activeRunning ? "Game running — open console" : "Launch Minecraft"}>
                <AnyIcon name={activeRunning ? "terminal" : "play"} size={15} />
              </button>
            </div>
            <p className="side-version"><span className="status-dot" />{active ? `${loaderName(active.loader)} ${active.mcVersion}` : "v0.3.0 Beta"}{activeRunning ? " · running" : ""}</p>
            {updateNotice && (
              <button type="button" className="side-update" onClick={() => setTab("Settings")}>
                <AnyIcon name="download" size={12} />Mono {updateNotice.latest} available
              </button>
            )}
          </div>
        </aside>

        <main ref={mainRef} id="main">
          <div className="page">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={tab}
                className="page-motion"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              >
                <ErrorBoundary key={tab}>
                  <Suspense fallback={<PageFallback />}>
                    {tab === "Home" && <Home c={ctx} />}
                    {tab === "Instances" && <Instances c={ctx} />}
                    {tab === "Friends" && <Friends c={ctx} />}
                    {tab === "Skin" && <Skin c={ctx} />}
                    {tab === "Accounts" && <Accounts c={ctx} />}
                    {tab === "Settings" && <Settings c={ctx} />}
                  </Suspense>
                </ErrorBoundary>
              </motion.div>
            </AnimatePresence>
          </div>
        </main>

        <LaunchDialog c={ctx} open={launchOpen} onClose={() => setLaunchOpen(false)} />
      </div>
      <IntroModal open={introOpen} onClose={closeIntro} c={ctx} />
      <CommandPalette
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        navigate={setTab}
        instances={instances}
        activeId={active?.id}
        onSelectInstance={setActiveId}
        onLaunch={openLaunch}
        friends={friends}
      />
      <Modal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        title="Tab shortcuts"
        sub="Pin tabs to the sidebar. Alt + 1…9 jumps straight to them from anywhere in Mono."
        size="sm"
        footer={<button className="solid" onClick={() => setShortcutsOpen(false)}>Done</button>}
      >
        <div className="shortcut-picker">
          {TAB_IDS.map((name) => {
            const meta = TAB_BY_NAME.get(name);
            const added = shortcuts.includes(name);
            const index = shortcuts.indexOf(name);
            return (
              <button
                key={name}
                type="button"
                className={added ? "shortcut-option on" : "shortcut-option"}
                aria-pressed={added}
                onClick={() => setShortcuts(added ? shortcuts.filter((t) => t !== name) : [...shortcuts, name])}
              >
                <span className="shortcut-option-icon">{meta && <AnyIcon name={meta.icon} size={16} />}</span>
                <span className="col">
                  <strong>{name}</strong>
                  <span className="muted tiny">{added ? `Pinned · Alt+${index + 1}` : "Click to pin to the sidebar"}</span>
                </span>
                {added ? <Icon name="check" size={15} className="theme-check" /> : <AnyIcon name="plus" size={14} />}
              </button>
            );
          })}
        </div>
      </Modal>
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
