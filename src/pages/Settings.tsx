import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type BoostResult, type Instance, type LauncherSettings, type UpdateInfo, type UpdateProgress } from "../lib/api";
import type { Accent, Ctx } from "../lib/ctx";
import { errorText, gb } from "../lib/format";
import { LINKS } from "../lib/links";
import { loaderName } from "../lib/palette";
import { AnyIcon } from "../components/icons-extra";
import { useToast } from "../components/Toasts";
import { EmptyState, Icon, PageHeader, Toggle } from "../components/ui";

const ACCENTS: { id: Accent; label: string }[] = [
  { id: "green", label: "Mono Green" },
  { id: "aqua", label: "Aqua" },
  { id: "violet", label: "Violet" },
  { id: "amber", label: "Amber" },
];

export function Settings({ c }: { c: Ctx }) {
  const toast = useToast();
  const active = c.active;
  const [draft, setDraft] = useState<Instance | undefined>(active);
  const [saving, setSaving] = useState(false);
  const [skinSettings, setSkinSettings] = useState<LauncherSettings | null>(null);
  const [skinDirty, setSkinDirty] = useState(false);
  const [skinSaving, setSkinSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [installing, setInstalling] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<UpdateProgress | null>(null);
  const [updateErr, setUpdateErr] = useState<string | null>(null);
  const [boosting, setBoosting] = useState(false);
  const [boostResult, setBoostResult] = useState<BoostResult | null>(null);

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

  useEffect(() => {
    let alive = true;
    api.getSettings()
      .then((s) => { if (alive) setSkinSettings(s); })
      .catch((e) => {
        if (!alive) return;
        toast(errorText(e), "error");
        setSkinSettings({ skinApi: "", skinApiKey: "", welcomeSeen: false });
      });
    return () => { alive = false; };
  }, [toast]);

  const editSkin = (patch: Partial<LauncherSettings>) => {
    setSkinSettings((s) => (s ? { ...s, ...patch } : s));
    setSkinDirty(true);
  };

  const saveSkin = async () => {
    if (!skinSettings) return;
    setSkinSaving(true);
    try {
      const saved = await api.saveSettings(skinSettings);
      setSkinSettings(saved);
      setSkinDirty(false);
      toast("Skin sharing settings saved", "success");
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setSkinSaving(false);
    }
  };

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

  const edit = (patch: Partial<Instance>) => {
    setDraft((d) => (d ? { ...d, ...patch } : d));
  };

  const dirty = Boolean(
    draft && active && (
      draft.name.trim() !== active.name.trim() ||
      draft.ramMb !== active.ramMb ||
      draft.javaPath.trim() !== active.javaPath.trim() ||
      draft.jvmArgs !== active.jvmArgs ||
      draft.performanceProfile !== active.performanceProfile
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
      <PageHeader kicker="Preferences" title="Settings" sub="Tune the launcher's look and give each instance exactly the runtime it needs." />

      <div className="settings-grid">
        <div className="panel">
          <div className="panel-head">
            <div>
              <h2>Appearance</h2>
              <p className="muted small-text">Theme and accent colors apply to the whole launcher.</p>
            </div>
          </div>

          <div className="theme-options">
            <ThemeCard mode="dark" current={c.theme} onPick={c.setTheme} />
            <ThemeCard mode="light" current={c.theme} onPick={c.setTheme} />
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
                {ACCENTS.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    className={c.accent === a.id ? "accent-chip on" : "accent-chip"}
                    data-accent-choice={a.id}
                    aria-pressed={c.accent === a.id}
                    onClick={() => c.setAccent(a.id)}
                  >
                    <span className="accent-swatch" />{a.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="panel about-panel">
          <div className="panel-head">
            <div>
              <h2>About</h2>
              <p className="muted small-text">Small, monochrome, and built to keep instances separate.</p>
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

      <div className="settings-grid">
        <div className="panel">
          <div className="panel-head">
            <div>
              <h2>Skin sharing</h2>
              <p className="muted small-text">Keep your skin and cape staged for Mono instances and optionally publish them to Mono's hosted skin service.</p>
            </div>
          </div>
          {skinSettings ? (
            <>
              <label className="field">Skin server URL
                <input
                  placeholder="https://skins.example.com/mono"
                  value={skinSettings.skinApi}
                  onChange={(e) => editSkin({ skinApi: e.target.value })}
                  spellCheck={false}
                />
              </label>
              <label className="field">Upload key (needed to publish)
                <input
                  type="password"
                  placeholder="Leave empty to view shared skins only"
                  value={skinSettings.skinApiKey}
                  onChange={(e) => editSkin({ skinApiKey: e.target.value })}
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <p className="muted small-text">
                Mono uses its hosted skin service by default and stages local textures inside each instance for the
                bundled Mono mod. No third-party skin mod is downloaded. Publishing needs the upload key; leave it
                empty for read-only viewing. To run your own server, deploy the Cloudflare Worker in{" "}
                <code>services/skin-api</code> and paste its URL and key here.
              </p>
              <div className="save-bar">
                <span className={skinDirty ? "save-state dirty" : "save-state"}>
                  <span className="status-dot" />{skinDirty ? "Unsaved changes" : "Saved"}
                </span>
                <div className="save-actions">
                  <button className="solid" onClick={saveSkin} disabled={!skinDirty || skinSaving}>
                    {skinSaving ? "Saving…" : "Save sharing"}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <p className="muted small-text">Loading settings…</p>
          )}
        </div>

        <div className="panel about-panel">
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
                      This package ({`AppImage, .deb, .rpm, Windows setup and macOS .app update in-app; Arch/CachyOS pacman packages open this page`}) updates through the release page. Download the new installer and install it normally — instances, worlds and skins stay untouched.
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
              <div className="setting-row boost-row">
                <span className="setting-icon"><AnyIcon name="bolt" size={18} /></span>
                <div className="col setting-copy">
                  <strong>
                    Mono Boost performance profile
                    {draft.performanceProfile && <span className="tag boost-tag"><span className="tag-dot ok-dot" />Active</span>}
                  </strong>
                  <p className="muted small-text">
                    One click applies Mono's tuned G1GC JVM flags and enables the bundled Mono mod's first-party
                    optimizations (idle FPS cap and distant entity culling) for Minecraft 1.21.1 on Vanilla, Fabric or
                    Quilt. No third-party mods are downloaded, and your existing mods stay
                    untouched. Other versions still get the tuned JVM flags.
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
              {boostResult ? (
                <div className="boost-result" role="status">
                  <strong>Applied: {boostResult.installed.join(", ")}</strong>
                  {boostResult.skipped.length > 0 && (
                    <span className="muted small-text">Skipped: {boostResult.skipped.join(", ")}</span>
                  )}
                  <span className="muted small-text">
                    JVM arguments were tuned for {draft.mcVersion}. The next launch starts with those flags; the
                    bundled Mono mod applies its in-game tweaks only when Minecraft 1.21.1 launches through Mono with a
                    verified Mono Account session.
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
