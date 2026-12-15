import { useEffect, useState } from "react";
import { api, type BoostResult, type Instance, type LauncherSettings, type UpdateInfo } from "../lib/api";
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
  const [boosting, setBoosting] = useState(false);
  const [boostResult, setBoostResult] = useState<BoostResult | null>(null);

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
      draft.bundleClientMod !== active.bundleClientMod ||
      draft.friendHosting !== active.friendHosting ||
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
      toast("Mono Boost performance profile applied", "success");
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

            <div className="setting-section">
              <div className="setting-row">
                <span className="setting-icon"><AnyIcon name="globe" size={18} /></span>
                <div className="col setting-copy">
                  <strong>Host worlds for friends</strong>
                  <p className="muted small-text">Installs e4mc automatically on launch so your opened LAN world gets a public domain friends can join — they don't need any mods. Vanilla instances add a Fabric layer for it. If e4mc has no build for this exact Minecraft version or loader yet, Mono tells you before starting.</p>
                </div>
                <Toggle checked={draft.friendHosting} onChange={(v) => edit({ friendHosting: v })} label="Toggle friend world hosting" />
              </div>
              {draft.friendHosting && (
                <div className="host-steps">
                  <span><b>1</b>Launch and load a world</span>
                  <span><b>2</b>Press Esc → Open to LAN</span>
                  <span><b>3</b>Share the e4mc domain shown in chat</span>
                </div>
              )}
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
                    One click installs the best Sodium-compatible optimization stack for Minecraft {draft.mcVersion} on {active.loader === "vanilla" ? "Fabric (layered on vanilla)" : loaderName(active.loader)} and tunes G1GC flags for steadier frame times and faster loading. Existing mods stay untouched.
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
                  <strong>Installed for {draft.mcVersion}: {boostResult.installed.join(", ")}</strong>
                  {boostResult.skipped.length > 0 && (
                    <span className="muted small-text">No build for this version yet, skipped: {boostResult.skipped.join(", ")}</span>
                  )}
                  <span className="muted small-text">
                    JVM arguments were tuned. Mono Boost mods stay compatible with Sodium and other mods you add; the next launch starts with the tuned flags{draft.loader === "vanilla" ? " and a Fabric layer for vanilla" : ""}.
                  </span>
                </div>
              ) : draft.performanceProfile && (
                <p className="muted small-text boost-active">
                  <span className="status-dot" />Mono Boost is active for this instance. Refresh it to update mods or re-apply tuned JVM flags.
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
