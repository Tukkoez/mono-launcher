import { useEffect, useState } from "react";
import { api, type Instance, type LauncherSettings, type UpdateInfo } from "../lib/api";
import type { Ctx } from "../lib/ctx";
import { errorText, gb } from "../lib/format";
import { LINKS } from "../lib/links";
import { loaderName } from "../lib/palette";
import { AnyIcon } from "../components/icons-extra";
import { useToast } from "../components/Toasts";
import { EmptyState, Icon, PageHeader, Toggle } from "../components/ui";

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

  useEffect(() => {
    setDraft(active);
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
    try {
      const info = await api.checkUpdate();
      setUpdate(info);
      if (!info.available) toast(`Mono ${info.current} is up to date`, "success");
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setChecking(false);
    }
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
      draft.bundleClientMod !== active.bundleClientMod
    )
  );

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
              <p className="muted small-text">Green launch actions and loader-tinted badges. Turn off for strict monochrome.</p>
            </div>
            <Toggle checked={c.accents} onChange={c.setAccents} label="Toggle accent colors" />
          </div>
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
            <div><dt>Version</dt><dd>0.1.0 · Preview</dd></div>
            <div><dt>Runtime</dt><dd>Tauri 2 · React 18</dd></div>
            <div><dt>Launching</dt><dd><span className="status-pill ok"><span className="status-dot" />Connected</span></dd></div>
          </dl>
        </div>
      </div>

      <div className="settings-grid">
        <div className="panel">
          <div className="panel-head">
            <div>
              <h2>Skin sharing</h2>
              <p className="muted small-text">Make your skin and cape visible to other Mono players, even on Mono Accounts.</p>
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
                Mono uses its hosted skin server by default, so every Mono player sees shared skins in-game on both
                modded and vanilla instances. Publishing needs the upload key; leave it empty for read-only viewing.
                To run your own server, deploy the Cloudflare Worker in <code>services/skin-api</code> and paste its
                URL and key here.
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
              <p className="muted small-text">Check GitHub Releases for a newer build, or open the launcher's home on the web.</p>
            </div>
          </div>
          {update && (
            update.available ? (
              <div className="update-card">
                <strong>Mono {update.latest} is available</strong>
                <span className="muted small-text">You have {update.current}. Download the new installer from the release page.</span>
                <button className="solid with-icon" onClick={() => openLink(update.url)}>
                  <AnyIcon name="download" size={15} />Open release page
                </button>
              </div>
            ) : (
              <p className="muted small-text">Mono {update.current} is up to date.</p>
            )
          )}
          <div className="save-actions">
            <button className="soft with-icon" onClick={checkUpdates} disabled={checking}>
              <AnyIcon name={checking ? "reset" : "download"} size={15} className={checking ? "spin" : undefined} />
              {checking ? "Checking…" : "Check for updates"}
            </button>
            {LINKS.website && <button className="ghost" onClick={() => openLink(LINKS.website)}>Website</button>}
            {LINKS.github && <button className="ghost" onClick={() => openLink(LINKS.github)}>GitHub</button>}
            {LINKS.skinServer && <button className="ghost" onClick={() => openLink(LINKS.skinServer)}>Skin server guide</button>}
          </div>
          {!LINKS.website && !LINKS.github && (
            <p className="muted tiny">Add your website and repository URLs in <code>src/lib/links.ts</code>.</p>
          )}
          <p className="muted tiny">
            Update checks read the latest GitHub Release. Set <code>MONO_GITHUB_REPO</code> when building the launcher.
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
              <div className="setting-row">
                <span className="setting-icon"><Icon name="sparkles" size={18} /></span>
                <div className="col setting-copy">
                  <strong>Keep skins in this instance</strong>
                  <p className="muted small-text">Installs CustomSkinLoader on the next launch so your skin and cape apply, including shared Mono skins. Vanilla instances add Fabric with CustomSkinLoader automatically while keeping their mods and saves untouched.</p>
                </div>
                <Toggle checked={draft.bundleClientMod} onChange={(v) => edit({ bundleClientMod: v })} label="Toggle skin support" />
              </div>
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
