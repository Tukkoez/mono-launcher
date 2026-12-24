import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type BoostResult, type Instance, type UpdateInfo, type UpdateProgress } from "../lib/api";
import type { Accent, Ctx, CustomTheme, Theme, ThemeStyle } from "../lib/ctx";
import { ACCENT_OPTIONS, THEME_PRESETS, blendHex, normalizeHex } from "../lib/theme";
import { errorText, gb } from "../lib/format";
import { LINKS } from "../lib/links";
import { loaderName } from "../lib/palette";
import { AnyIcon } from "../components/icons-extra";
import { InstanceFoldersModal } from "../components/InstanceFoldersModal";
import { useToast } from "../components/Toasts";
import { EmptyState, Icon, PageHeader, Select, Toggle } from "../components/ui";

const DISTANCE_OPTIONS = [4, 6, 8, 10, 12, 14, 16, 18, 20, 24, 28, 32];

const THEME_STYLES: { id: ThemeStyle; label: string; detail: string }[] = [
  { id: "mono", label: "Mono", detail: "Black glass · white accent" },
  { id: "monoglass", label: "Mono Glass", detail: "Frosted navy glass · ice text" },
];

function newThemeId() {
  return `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function Settings({ c }: { c: Ctx }) {
  const toast = useToast();
  const active = c.active;
  const [draft, setDraft] = useState<Instance | undefined>(active);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [installing, setInstalling] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<UpdateProgress | null>(null);
  const [updateErr, setUpdateErr] = useState<string | null>(null);
  const [boosting, setBoosting] = useState(false);
  const [boostResult, setBoostResult] = useState<BoostResult | null>(null);
  const [foldersOpen, setFoldersOpen] = useState(false);
  const [folderBusy, setFolderBusy] = useState<string | null>(null);
  const [themeEditorOpen, setThemeEditorOpen] = useState(false);
  const [editingThemeId, setEditingThemeId] = useState<string | null>(null);
  const [themeName, setThemeName] = useState("My theme");
  const [themeBase, setThemeBase] = useState<Theme>("dark");
  const [themeStyleDraft, setThemeStyleDraft] = useState<ThemeStyle>("mono");
  const [themeAccent, setThemeAccent] = useState("#f2f2ef");
  const [themeAccent2, setThemeAccent2] = useState("#9a9a97");

  useEffect(() => {
    let dead = false;
    let un: (() => void) | undefined;
    listen<UpdateProgress>("update-progress", (e) => {
      if (dead) return;
      setUpdateProgress(e.payload);
      if (e.payload.stage === "installed") {
        setInstalled(true);
        setInstalling(false);
      }
    }).then((fn) => {
      if (dead) fn();
      else un = fn;
    }).catch(() => {});
    return () => { dead = true; un?.(); };
  }, []);

  useEffect(() => {
    setDraft(active);
    setBoostResult(null);
  }, [active?.id]);

  const checkUpdates = async () => {
    setChecking(true);
    setUpdateErr(null);
    try {
      const info = await api.checkUpdate();
      setUpdate(info);
      setInstalled(false);
      setUpdateProgress(null);
      if (!info.available) toast(`Mono ${info.current} is up to date`, "success");
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setChecking(false);
    }
  };

  const downloadUpdate = async () => {
    if (!update?.available || installing) return;
    setInstalling(true);
    setUpdateErr(null);
    setUpdateProgress({ stage: "downloading", downloaded: 0, total: 0 });
    try {
      await api.installUpdate();
      setInstalled(true);
    } catch (e) {
      const message = errorText(e);
      setUpdateErr(message);
      toast(message, "error");
    } finally {
      setInstalling(false);
    }
  };

  const restart = () => {
    api.restartApp().catch(() => {});
  };

  const openLink = async (url: string) => {
    try {
      await api.openUrl(url);
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  const openFolder = async (folder: string) => {
    if (!active || folderBusy) return;
    setFolderBusy(folder);
    try {
      await api.openInstanceFolder(active.id, folder);
      toast(`Opened ${folder === "root" ? "instance folder" : `${folder} folder`}`, "success");
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setFolderBusy(null);
    }
  };

  const edit = (patch: Partial<Instance>) => {
    setDraft((d) => (d ? { ...d, ...patch } : d));
  };

  const dirty = Boolean(
    draft && active && (
      draft.name.trim() !== active.name.trim() ||
      draft.ramMb !== active.ramMb ||
      draft.javaPath.trim() !== active.javaPath.trim() ||
      draft.jvmArgs !== active.jvmArgs ||
      draft.performanceProfile !== active.performanceProfile ||
      draft.viewDistance !== active.viewDistance ||
      draft.simulationDistance !== active.simulationDistance
    )
  );

  const boost = async () => {
    if (!active || boosting) return;
    setBoosting(true);
    try {
      const result = await api.optimizeInstance(active.id);
      await c.refresh();
      setDraft(result.instance);
      setBoostResult(result);
      toast("Mono Boost tuning applied", "success");
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setBoosting(false);
    }
  };

  const startCustomTheme = (theme?: CustomTheme) => {
    setThemeEditorOpen(true);
    if (theme) {
      setEditingThemeId(theme.id);
      setThemeName(theme.name);
      setThemeBase(theme.base);
      setThemeStyleDraft(theme.style);
      setThemeAccent(theme.accent);
      setThemeAccent2(theme.accent2);
    } else {
      setEditingThemeId(null);
      setThemeName("My theme");
      setThemeBase("dark");
      setThemeStyleDraft("mono");
      setThemeAccent("#f2f2ef");
      setThemeAccent2("#9a9a97");
    }
  };

  const saveCustomTheme = () => {
    const accent = normalizeHex(themeAccent, "#f2f2ef");
    const accent2 = normalizeHex(themeAccent2, blendHex(accent, "#000000", 0.35));
    const theme: CustomTheme = {
      id: editingThemeId ?? newThemeId(),
      name: themeName.trim().slice(0, 28) || "Custom theme",
      base: themeBase,
      style: themeStyleDraft,
      accent,
      accent2,
    };
    c.applyCustomTheme(theme);
    setEditingThemeId(theme.id);
    setThemeName(theme.name);
    toast(`Theme “${theme.name}” applied`, "success");
  };

  const save = async () => {
    if (!draft) return;
    const name = draft.name.trim();
    const javaPath = draft.javaPath.trim();
    if (!name) {
      toast("Instance name can't be empty.", "error");
      return;
    }
    setSaving(true);
    try {
      await api.updateInstance({ ...draft, name, javaPath });
      setDraft((d) => (d ? { ...d, name, javaPath } : d));
      await c.refresh();
      toast("Instance settings saved", "success");
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setSaving(false);
    }
  };

  const reset = () => {
    setDraft(active);
  };

  return (
    <section>
      <PageHeader kicker="Preferences" title="Settings" sub="Appearance, updates and the active instance's performance and files." />

      <div className="settings-grid">
        <div className="panel">
          <div className="panel-head">
            <div>
              <h2>Appearance</h2>
              <p className="muted small-text">Mono’s black-and-white glass is the default. Pick a preset, tune the style and accent, or build your own theme.</p>
            </div>
          </div>

          <div className="appearance-block">
            <span className="muted tiny">Theme presets</span>
            <div className="theme-presets" role="group" aria-label="Theme presets">
              {THEME_PRESETS.map((preset) => {
                const on = !c.activeCustomTheme && c.themePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={on ? "theme-preset on" : "theme-preset"}
                    aria-pressed={on}
                    onClick={() => c.applyThemePreset(preset.id)}
                  >
                    <span className="theme-preset-swatch" aria-hidden="true">
                      <span style={{ background: preset.swatch[0] }} />
                      <span style={{ background: preset.swatch[1] }} />
                    </span>
                    <span className="theme-preset-copy">
                      <strong>{preset.name}</strong>
                      <span>{preset.detail}</span>
                    </span>
                    {on && <Icon name="check" size={14} className="theme-check" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="theme-options">
            <ThemeCard mode="dark" current={c.theme} onPick={c.setTheme} />
            <ThemeCard mode="light" current={c.theme} onPick={c.setTheme} />
          </div>

          <div className="appearance-block">
            <span className="muted tiny">Interface style</span>
            <div className="theme-style-options" role="group" aria-label="Interface style">
              {THEME_STYLES.map((style) => {
                const on = c.themeStyle === style.id;
                return (
                  <button
                    key={style.id}
                    type="button"
                    className={on ? "theme-style-card on" : "theme-style-card"}
                    data-style={style.id}
                    aria-pressed={on}
                    onClick={() => c.setThemeStyle(style.id)}
                  >
                    <span className={`style-swatch ${style.id}`} aria-hidden="true">
                      <span className="style-swatch-side" />
                      <span className="style-swatch-main"><i /><i /><i /></span>
                    </span>
                    <span className="col style-copy">
                      <strong>{style.label}</strong>
                      <span className="muted tiny">{style.detail}</span>
                    </span>
                    {on && <Icon name="check" size={15} className="theme-check" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="setting-row">
            <span className="setting-icon"><Icon name="sparkles" size={18} /></span>
            <div className="col setting-copy">
              <strong>Accent colors</strong>
              <p className="muted small-text">Colored launch actions and loader-tinted badges. Pick a palette or turn off for strict monochrome.</p>
            </div>
            <Toggle checked={c.accents} onChange={c.setAccents} label="Toggle accent colors" />
          </div>

          {c.accents && (
            <div className="accent-picker">
              <span className="muted tiny">Accent palette</span>
              <div className="accent-options" role="group" aria-label="Accent palette">
                {ACCENT_OPTIONS.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    className={c.accent === a.id && !c.activeCustomTheme ? "accent-chip on" : "accent-chip"}
                    data-accent-choice={a.id}
                    aria-pressed={c.accent === a.id && !c.activeCustomTheme}
                    onClick={() => c.setAccent(a.id)}
                  >
                    <span className="accent-swatch" />{a.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="appearance-block">
            <div className="custom-theme-head">
              <span className="muted tiny">Custom themes</span>
              <button type="button" className="soft small with-icon" onClick={() => startCustomTheme()}>
                <Icon name="plus" size={13} />Create theme
              </button>
            </div>

            {c.customThemes.length > 0 && (
              <div className="custom-theme-list">
                {c.customThemes.map((theme) => {
                  const on = c.activeCustomTheme?.id === theme.id;
                  return (
                    <span key={theme.id} className={on ? "custom-theme-pill on" : "custom-theme-pill"}>
                      <span className="dot" style={{ background: theme.accent }} />
                      <button type="button" className="custom-theme-apply" onClick={() => c.applyCustomTheme(theme)}>
                        {theme.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => startCustomTheme(theme)}
                        aria-label={`Edit ${theme.name}`}
                        title={`Edit ${theme.name}`}
                      >
                        <AnyIcon name="edit" size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          c.deleteCustomTheme(theme.id);
                          if (editingThemeId === theme.id) setThemeEditorOpen(false);
                        }}
                        aria-label={`Delete ${theme.name}`}
                        title={`Delete ${theme.name}`}
                      >
                        <Icon name="x" size={12} />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            {themeEditorOpen && (
              <div className="custom-theme">
                <div className="custom-theme-row">
                  <label className="field">Theme name
                    <input value={themeName} maxLength={28} onChange={(e) => setThemeName(e.target.value)}
                      placeholder="Midnight Mirror" />
                  </label>
                  <label className="field">Base
                    <Select value={themeBase} onChange={(e) => setThemeBase(e.target.value as Theme)}>
                      <option value="dark">Dark</option>
                      <option value="light">Light</option>
                    </Select>
                  </label>
                  <label className="field">Style
                    <Select value={themeStyleDraft} onChange={(e) => setThemeStyleDraft(e.target.value as ThemeStyle)}>
                      <option value="mono">Mono</option>
                      <option value="monoglass">Mono Glass</option>
                    </Select>
                  </label>
                </div>
                <div className="custom-theme-row">
                  <label className="field">Accent color
                    <span className="custom-theme-color">
                      <input type="color" value={themeAccent} onChange={(e) => setThemeAccent(e.target.value)} />
                      <input value={themeAccent} maxLength={7} spellCheck={false}
                        onChange={(e) => setThemeAccent(e.target.value)}
                        onBlur={() => setThemeAccent(normalizeHex(themeAccent, "#f2f2ef"))} />
                      <code>{normalizeHex(themeAccent, "#f2f2ef")}</code>
                    </span>
                  </label>
                  <label className="field">Gradient end
                    <span className="custom-theme-color">
                      <input type="color" value={normalizeHex(themeAccent2, blendHex(themeAccent, "#000000", 0.35))}
                        onChange={(e) => setThemeAccent2(e.target.value)} />
                      <input value={themeAccent2} maxLength={7} spellCheck={false}
                        onChange={(e) => setThemeAccent2(e.target.value)}
                        onBlur={() => setThemeAccent2(normalizeHex(themeAccent2, blendHex(normalizeHex(themeAccent, "#f2f2ef"), "#000000", 0.35)))} />
                      <code>{normalizeHex(themeAccent2, blendHex(normalizeHex(themeAccent, "#f2f2ef"), "#000000", 0.35))}</code>
                    </span>
                  </label>
                </div>
                <div className="save-actions custom-theme-actions">
                  <button type="button" className="solid with-icon" onClick={saveCustomTheme}>
                    <Icon name="check" size={14} />{editingThemeId ? "Update & apply" : "Save & apply"}
                  </button>
                  <button type="button" className="ghost" onClick={() => setThemeEditorOpen(false)}>Close</button>
                  {editingThemeId && (
                    <button type="button" className="ghost" onClick={() => startCustomTheme()}>New theme</button>
                  )}
                </div>
                <p className="muted tiny">Custom themes are saved in this browser profile only and apply instantly across the launcher.</p>
              </div>
            )}
          </div>
        </div>

        <div className="panel about-panel">
          <div className="panel-head">
            <div>
              <h2>About</h2>
              <p className="muted small-text">Monochrome glass, custom themes and isolated instances.</p>
            </div>
          </div>
          <div className="about-mark"><span>M</span><div><strong>MONO</strong><span>LAUNCHER</span></div></div>
          <dl className="about-list">
            <div><dt>Version</dt><dd>0.3.0 · Beta</dd></div>
            <div><dt>Runtime</dt><dd>Tauri 2 · React 18</dd></div>
            <div><dt>License</dt><dd>CC BY 4.0 · Tukkoez</dd></div>
            <div><dt>Launching</dt><dd><span className="status-pill ok"><span className="status-dot" />Connected</span></dd></div>
          </dl>
          <div className="save-actions about-links">
            <button className="ghost small" onClick={() => openLink(LINKS.privacy)}>Privacy policy</button>
            <button className="ghost small" onClick={() => openLink(LINKS.license)}>License</button>
          </div>
          <button className="soft with-icon about-intro-btn" onClick={c.openIntro}>
            <Icon name="sparkles" size={15} />Replay introduction
          </button>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <div>
            <h2>Updates &amp; links</h2>
            <p className="muted small-text">Mono checks signed releases and can download, install and restart itself on supported packages. Other formats open the release page.</p>
          </div>
        </div>
        {update && (
          update.available ? (
            <div className="update-card">
              <div className="update-card-head">
                <div className="col">
                  <strong>Mono {update.latest} is available</strong>
                  <span className="muted small-text">
                    You have {update.current} · {update.selfUpdate ? "Signed in-app update" : "Release page download"}
                  </span>
                </div>
                <span className="tag tinted"><AnyIcon name="shield" size={12} />{update.selfUpdate ? "Verified" : "Manual"}</span>
              </div>
              {update.notes && (
                <div className="update-notes">
                  {update.notes.split(/\r?\n/).slice(0, 8).map((line, i) => line.trim() && <p key={i} className={line.startsWith("#") ? "update-notes-head" : ""}>{line.replace(/^#+\s*/, "")}</p>)}
                </div>
              )}
              {update.selfUpdate ? (
                installed ? (
                  <div className="update-installed">
                    <p><strong>Update installed.</strong> Restart Mono to start version {update.latest}.</p>
                    <button className="solid with-icon" onClick={restart}>
                      <AnyIcon name="refresh" size={15} />Restart now
                    </button>
                  </div>
                ) : (
                  <>
                    {installing && updateProgress && (
                      <div className="update-progress" role="status" aria-live="polite">
                        <div className="update-progress-head">
                          <span>{updateProgress.stage === "downloading" ? "Downloading signed update" : "Installing update — finish any system prompt…"}</span>
                          {updateProgress.total > 0 && (
                            <span className="mono">{Math.min(100, Math.round((updateProgress.downloaded / updateProgress.total) * 100))}%</span>
                          )}
                        </div>
                        <div className={updateProgress.total > 0 ? "update-bar" : "update-bar indeterminate"}>
                          <span style={updateProgress.total > 0 ? { width: `${Math.min(100, Math.round((updateProgress.downloaded / updateProgress.total) * 100))}%` } : undefined} />
                        </div>
                      </div>
                    )}
                    {updateErr && <p className="error small-text" role="alert">{updateErr}</p>}
                    <div className="save-actions">
                      <button className="solid with-icon" onClick={downloadUpdate} disabled={installing}>
                        <AnyIcon name={installing ? "reset" : "download"} size={15} className={installing ? "spin" : undefined} />
                        {installing ? (updateProgress?.stage === "installing" ? "Installing…" : "Downloading…") : "Download & install update"}
                      </button>
                      <button className="ghost" onClick={() => openLink(update.url)}>Release page</button>
                    </div>
                  </>
                )
              ) : (
                <>
                  <div className="save-actions">
                    <button className="solid with-icon" onClick={() => openLink(update.url)}>
                      <AnyIcon name="download" size={15} />Open release page
                    </button>
                  </div>
                  <p className="muted tiny">
                    AppImage, .deb, .rpm, Windows setup and macOS .app update in-app; Arch/CachyOS pacman packages open
                    this page. Download the new installer and install it normally — instances and worlds stay untouched.
                  </p>
                </>
              )}
            </div>
          ) : (
            <p className="muted small-text">Mono {update.current} is up to date.</p>
          )
        )}
        <div className="save-actions">
          <button className="soft with-icon" onClick={checkUpdates} disabled={checking || installing}>
            <AnyIcon name={checking ? "reset" : "download"} size={15} className={checking ? "spin" : undefined} />
            {checking ? "Checking…" : "Check for updates"}
          </button>
          {LINKS.website && <button className="ghost" onClick={() => openLink(LINKS.website)}>Website</button>}
          {LINKS.github && <button className="ghost" onClick={() => openLink(LINKS.github)}>GitHub</button>}
          {LINKS.privacy && <button className="ghost" onClick={() => openLink(LINKS.privacy)}>Privacy policy</button>}
          {LINKS.license && <button className="ghost" onClick={() => openLink(LINKS.license)}>CC BY 4.0</button>}
        </div>
        <p className="muted tiny">
          Updates are checked automatically and verified with Mono's updater signature before installing. Arch/CachyOS pacman packages and unsupported formats open the GitHub release page instead. Mono Launcher is open source under CC BY 4.0 with credit to Tukkoez.
        </p>
      </div>

      <div className="panel instance-panel">
        {active && draft ? (
          <>
            <div className="panel-head instance-panel-head">
              <div>
                <p className="kicker">Active instance</p>
                <h2>{active.name}</h2>
                <p className="muted small-text">
                  {loaderName(active.loader)} · Minecraft {active.mcVersion}
                  {active.loaderVersion ? ` · loader ${active.loaderVersion}` : ""}
                </p>
              </div>
              <span className="tag loader-tag" data-loader={active.loader}><span className="tag-dot" />{loaderName(active.loader)}</span>
            </div>

            <div className="setting-section">
              <div className="section-label">
                <span className="setting-icon"><Icon name="box" size={18} /></span>
                <div>
                  <h3>General</h3>
                  <p className="muted small-text">How this instance is labeled in your library.</p>
                </div>
              </div>
              <div className="two">
                <label className="field">Instance name
                  <input value={draft.name} onChange={(e) => edit({ name: e.target.value })} />
                </label>
                <label className="field">Minecraft version
                  <input value={draft.mcVersion} disabled />
                </label>
                <label className="field">Loader build
                  <input value={draft.loaderVersion || "Latest stable"} disabled />
                </label>
              </div>
            </div>

            <div className="setting-section">
              <div className="section-label">
                <span className="setting-icon"><Icon name="memory" size={18} /></span>
                <div>
                  <h3>Memory</h3>
                  <p className="muted small-text">2–4 GB is plenty for vanilla. Large modpacks usually want 6 GB or more.</p>
                </div>
                <strong className="setting-value">{gb(draft.ramMb)}</strong>
              </div>
              <div className="memory-row">
                <input type="range" min={1024} max={16384} step={512} value={draft.ramMb}
                  aria-label="Instance memory"
                  onChange={(e) => edit({ ramMb: Math.min(16384, Math.max(1024, +e.target.value)) })} />
                <div className="memory-input">
                  <input type="number" min={1024} max={16384} step={512} value={draft.ramMb}
                    aria-label="Memory in megabytes"
                    onChange={(e) => { const n = e.target.valueAsNumber; if (Number.isFinite(n)) edit({ ramMb: n }); }}
                    onBlur={() => edit({ ramMb: Math.min(16384, Math.max(1024, draft.ramMb)) })} />
                  <span>MB</span>
                </div>
              </div>
            </div>

            <div className="setting-section">
              <div className="section-label">
                <span className="setting-icon"><Icon name="java" size={18} /></span>
                <div>
                  <h3>Java & JVM</h3>
                  <p className="muted small-text">Leave the Java path empty to use Mono's managed runtime.</p>
                </div>
              </div>
              <label className="field">Java path
                <input placeholder="Managed runtime (recommended)" value={draft.javaPath} onChange={(e) => edit({ javaPath: e.target.value })} />
              </label>
              <label className="field">JVM arguments
                <textarea rows={3} value={draft.jvmArgs} onChange={(e) => edit({ jvmArgs: e.target.value })} spellCheck={false} />
              </label>
            </div>

            <div className="setting-section">
              <div className="section-label">
                <span className="setting-icon"><Icon name="folder" size={18} /></span>
                <div>
                  <h3>Instance folders</h3>
                  <p className="muted small-text">Open {active.name}'s folders directly in your file manager — missing ones are created first.</p>
                </div>
              </div>
              <div className="folder-quick-row">
                <button type="button" className="soft with-icon" onClick={() => void openFolder("resourcepacks")} disabled={Boolean(folderBusy)}>
                  <AnyIcon name={folderBusy === "resourcepacks" ? "reset" : "layers"} size={15} className={folderBusy === "resourcepacks" ? "spin" : undefined} />
                  Open resource pack folder
                </button>
                <button type="button" className="soft with-icon" onClick={() => void openFolder("mods")} disabled={Boolean(folderBusy)}>
                  <AnyIcon name={folderBusy === "mods" ? "reset" : "puzzle"} size={15} className={folderBusy === "mods" ? "spin" : undefined} />
                  Mods folder
                </button>
                <button type="button" className="soft with-icon" onClick={() => void openFolder("saves")} disabled={Boolean(folderBusy)}>
                  <AnyIcon name={folderBusy === "saves" ? "reset" : "globe"} size={15} className={folderBusy === "saves" ? "spin" : undefined} />
                  Worlds folder
                </button>
                <button type="button" className="ghost with-icon" onClick={() => setFoldersOpen(true)}>
                  All folders<Icon name="arrowRight" size={14} />
                </button>
              </div>
            </div>

            <div className="setting-section boost-section">
              <div className="setting-row boost-row">
                <span className="setting-icon"><AnyIcon name="bolt" size={18} /></span>
                <div className="col setting-copy">
                  <strong>
                    Mono Boost performance profile
                    {draft.optimizedPack && <span className="tag boost-tag">Optimized modpack</span>}
                    {draft.performanceProfile && <span className="tag boost-tag"><span className="tag-dot ok-dot" />Active</span>}
                  </strong>
                  <p className="muted small-text">
                    One click applies tuned G1GC JVM flags and the bundled MonoOptimise high-distance preset for
                    Minecraft 1.21.1 on Vanilla, Fabric or Quilt. Existing mods stay untouched. For a full FPS stack
                    with Sodium, Lithium, C2ME, Entity Culling and more, build an Optimized modpack from Instances.
                  </p>
                </div>
                <button
                  className="solid with-icon boost-btn"
                  onClick={boost}
                  disabled={boosting || saving || dirty || Boolean(active && (c.game.running[active.id] || c.game.busy[active.id]))}
                  title={dirty ? "Save or reset your changes first" : active && (c.game.running[active.id] || c.game.busy[active.id]) ? "Stop the game first" : undefined}
                >
                  <AnyIcon name={boosting ? "reset" : "bolt"} size={15} className={boosting ? "spin" : undefined} />
                  {boosting ? "Optimizing…" : draft.performanceProfile ? "Refresh boost" : "Boost this instance"}
                </button>
              </div>
              <div className="boost-highlights">
                <div><AnyIcon name="bolt" size={15} /><span><strong>High-distance preset</strong><em>MonoOptimise keeps visuals sharp while trimming hidden-entity and particle work.</em></span></div>
                <div><AnyIcon name="memory" size={15} /><span><strong>Tuned G1GC flags</strong><em>Shorter pauses, string deduplication and steadier frame times without changing your mods.</em></span></div>
                <div><AnyIcon name="shield" size={15} /><span><strong>Zero downloads</strong><em>Bundled MonoOptimise applies instantly on supported 1.21.1 instances. For the full mod stack use the Optimized modpack.</em></span></div>
              </div>
              <div className="opt-presets" role="group" aria-label="Performance distance presets">
                {[
                  { id: "balanced", label: "Balanced", detail: "16 render · 12 sim", view: 16, sim: 12 },
                  { id: "fps", label: "High FPS", detail: "12 render · 8 sim", view: 12, sim: 8 },
                  { id: "far", label: "Far view", detail: "24 render · 12 sim", view: 24, sim: 12 },
                ].map((preset) => {
                  const on = draft.viewDistance === preset.view && draft.simulationDistance === preset.sim;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={on ? "opt-preset on" : "opt-preset"}
                      aria-pressed={on}
                      disabled={saving || boosting}
                      onClick={() => edit({ viewDistance: preset.view, simulationDistance: preset.sim })}
                    >
                      <strong>{preset.label}</strong>
                      <span className="muted tiny">{preset.detail}</span>
                    </button>
                  );
                })}
              </div>
              <div className="two">
                <label className="field">Render distance (chunks)
                  <Select value={String(draft.viewDistance)} disabled={saving || boosting}
                    onChange={(e) => edit({ viewDistance: Math.min(32, Math.max(4, +e.target.value)) })}>
                    {DISTANCE_OPTIONS.map((v) => (
                      <option key={v} value={v}>{v} chunks{v === 16 ? " (default)" : ""}</option>
                    ))}
                  </Select>
                </label>
                <label className="field">Simulation distance (chunks)
                  <Select value={String(draft.simulationDistance)} disabled={saving || boosting}
                    onChange={(e) => edit({ simulationDistance: Math.min(32, Math.max(4, +e.target.value)) })}>
                    {DISTANCE_OPTIONS.map((v) => (
                      <option key={v} value={v}>{v} chunks{v === 12 ? " (default)" : ""}</option>
                    ))}
                  </Select>
                </label>
              </div>
              <p className="muted tiny">
                Applied by MonoOptimise when the performance profile launches. 16 render / 12 simulation keeps a
                high view distance while leaving headroom for integrated graphics. The fields are saved with the
                instance below.
              </p>
              {boostResult ? (
                <div className="boost-result" role="status">
                  <strong>Applied: {boostResult.installed.join(", ")}</strong>
                  {boostResult.skipped.length > 0 && (
                    <span className="muted small-text">Skipped: {boostResult.skipped.join(", ")}</span>
                  )}
                  <span className="muted small-text">
                    JVM arguments were tuned for {draft.mcVersion}. The next launch starts with those flags; the
                    bundled MonoOptimise mod applies its in-game tweaks at {draft.viewDistance} chunk render /{" "}
                    {draft.simulationDistance} simulation distance when Minecraft 1.21.1 launches through Mono.
                  </span>
                </div>
              ) : draft.performanceProfile && (
                <p className="muted small-text boost-active">
                  <span className="status-dot" />Mono Boost is active for this instance. Refresh it to re-apply the tuned JVM flags.
                </p>
              )}
            </div>

            {dirty && (
              <div className="save-bar">
                <span className="save-state dirty"><span className="status-dot" />Unsaved changes</span>
                <div className="save-actions">
                  <button className="ghost" onClick={reset} disabled={saving}>Reset</button>
                  <button className="solid" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save changes"}</button>
                </div>
              </div>
            )}
          </>
        ) : (
          <EmptyState icon="box" title="No active instance"
            action={<button className="solid with-icon" onClick={() => c.navigate("Instances")}><Icon name="plus" size={16} />Create an instance</button>}>
            Select or create an instance to edit its Java, memory and JVM arguments.
          </EmptyState>
        )}
      </div>

      <InstanceFoldersModal
        instance={active ?? null}
        open={foldersOpen}
        onClose={() => setFoldersOpen(false)}
      />
    </section>
  );
}

function ThemeCard({ mode, current, onPick }: {
  mode: "dark" | "light";
  current: "dark" | "light";
  onPick: (t: "dark" | "light") => void;
}) {
  const on = current === mode;
  return (
    <button className={on ? "theme-card on" : "theme-card"} onClick={() => onPick(mode)} aria-pressed={on}>
      <span className={`theme-swatch ${mode}`}>
        <span className="swatch-side" />
        <span className="swatch-main"><i /><i /><i /></span>
      </span>
      <span className="theme-label">
        <Icon name={mode === "dark" ? "moon" : "sun"} size={16} />
        <strong>{mode === "dark" ? "Dark" : "Light"}</strong>
        {on && <Icon name="check" size={15} className="theme-check" />}
      </span>
    </button>
  );
}
