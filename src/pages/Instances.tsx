import { useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { api, type Instance, type Loader, type OptimizedPackInfo, type TaskProgress } from "../lib/api";
import type { Ctx } from "../lib/ctx";
import { errorText, gb } from "../lib/format";
import { LOADERS, initials, loaderName } from "../lib/palette";
import { supportsBundledMods } from "../lib/mono";
import { groupVersions, loadGameVersions, type GameVersion } from "../lib/versions";
import { instanceUsedAt } from "../lib/recent";
import { ConfirmModal, Modal } from "../components/Modal";
import { InstanceFoldersModal } from "../components/InstanceFoldersModal";
import { AnyIcon } from "../components/icons-extra";
import { useToast } from "../components/Toasts";
import { EmptyState, Icon, PageHeader, Select, Toggle } from "../components/ui";

type Sort = "recent" | "name" | "memory";
type Filter = Loader | "all";

const flag = (key: string) => localStorage.getItem(key) === "1";
const setFlag = (key: string, on: boolean) => localStorage.setItem(key, on ? "1" : "0");

export function Instances({ c }: { c: Ctx }) {
  const toast = useToast();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("recent");
  const [name, setName] = useState("");
  const [version, setVersion] = useState("");
  const [versions, setVersions] = useState<GameVersion[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(true);
  const [showSnapshots, setShowSnapshotsState] = useState(flag("mono:show-snapshots"));
  const [showOld, setShowOldState] = useState(flag("mono:show-old"));
  const [versionQuery, setVersionQuery] = useState("");
  const [loader, setLoader] = useState<Loader>("mono");
  const [formErr, setFormErr] = useState("");
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Instance | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [folderTarget, setFolderTarget] = useState<Instance | null>(null);
  const [optimizingId, setOptimizingId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [exportTarget, setExportTarget] = useState<Instance | null>(null);
  const [exporting, setExporting] = useState(false);
  const optOpen = c.optimizedOpen;
  const setOptOpen = c.setOptimizedOpen;
  const [optName, setOptName] = useState("Mono Optimized");
  const [optRam, setOptRam] = useState(4096);
  const [optView, setOptView] = useState(16);
  const [optSim, setOptSim] = useState(12);
  const [optInfo, setOptInfo] = useState<OptimizedPackInfo | null>(null);
  const [optInfoErr, setOptInfoErr] = useState("");
  const [optCreating, setOptCreating] = useState(false);
  const [optErr, setOptErr] = useState("");
  const [task, setTask] = useState<TaskProgress | null>(null);

  const setShowSnapshots = (on: boolean) => { setFlag("mono:show-snapshots", on); setShowSnapshotsState(on); };
  const setShowOld = (on: boolean) => { setFlag("mono:show-old", on); setShowOldState(on); };

  useEffect(() => {
    let alive = true;
    loadGameVersions()
      .then((list) => { if (!alive) return; setVersions(list); setVersionsLoading(false); })
      .catch(() => { if (alive) setVersionsLoading(false); });
    return () => { alive = false; };
  }, []);

  const latestRelease = versions.find((v) => v.type === "release")?.id;

  const allowedGroups = useMemo(
    () => groupVersions(versions).filter((g) =>
      g.label === "Releases" || (g.label === "Snapshots" && showSnapshots) || (g.label === "Old versions" && showOld)),
    [versions, showSnapshots, showOld],
  );

  const shownGroups = useMemo(() => {
    const q = versionQuery.trim().toLowerCase();
    if (!q) return allowedGroups;
    return allowedGroups
      .map((g) => ({ ...g, versions: g.versions.filter((v) => v.id === version || v.id.toLowerCase().includes(q)) }))
      .filter((g) => g.versions.length > 0);
  }, [allowedGroups, versionQuery, version]);

  const optionCount = useMemo(() => allowedGroups.reduce((n, g) => n + g.versions.length, 0), [allowedGroups]);

                                                                  
  useEffect(() => {
    if (versionsLoading || !versions.length) return;
    const stillVisible = allowedGroups.some((g) => g.versions.some((v) => v.id === version));
    if (!stillVisible && latestRelease) setVersion(latestRelease);
  }, [allowedGroups, versions.length, versionsLoading, version, latestRelease]);

  const versionType = versions.find((v) => v.id === version)?.type;
  const compatNote =
    versionType === "snapshot" && (loader === "forge" || loader === "neoforge")
      ? `${loaderName(loader)} doesn't publish builds for snapshots. Choose Fabric, Quilt or Vanilla, or pick a release.`
      : (versionType === "old_beta" || versionType === "old_alpha") && loader !== "vanilla"
        ? "Mod loaders don't support beta and alpha versions. Use Vanilla for these."
        : "";

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = c.instances.filter((i) => {
      const matchesLoader = filter === "all" || i.loader === filter;
      const matchesText = !q || i.name.toLowerCase().includes(q) || i.mcVersion.toLowerCase().includes(q);
      return matchesLoader && matchesText;
    });
    return list.sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name);
      if (sort === "memory") return b.ramMb - a.ramMb || a.name.localeCompare(b.name);
      return instanceUsedAt(b.id) - instanceUsedAt(a.id) || a.name.localeCompare(b.name);
    });
  }, [c.instances, search, filter, sort]);

  const openCreate = () => {
    setName("");
    setVersion(latestRelease ?? "26.3");
    setVersionQuery("");
    setLoader("mono");
    setFormErr("");
    c.setCreateOpen(true);
  };

                                                                             
  const wasCreateOpen = useRef(false);
  useEffect(() => {
    if (c.createOpen && !wasCreateOpen.current) {
      setName("");
      setVersion(latestRelease ?? "26.3");
      setVersionQuery("");
      setLoader("mono");
      setFormErr("");
    }
    wasCreateOpen.current = c.createOpen;
  }, [c.createOpen]);

  const openOptimized = () => {
    const existing = c.instances.filter((i) => i.optimizedPack).length;
    setOptName(existing ? `Optimized Modpack ${existing + 1}` : "Optimized Modpack");
    setOptRam(4096);
    setOptView(16);
    setOptSim(12);
    setOptErr("");
    setTask(null);
    setOptInfo(null);
    setOptInfoErr("");
    setOptOpen(true);
  };

  const wasOptOpen = useRef(false);
  useEffect(() => {
    if (optOpen && !wasOptOpen.current) {
      const existing = c.instances.filter((i) => i.optimizedPack).length;
      setOptName(existing ? `Optimized Modpack ${existing + 1}` : "Optimized Modpack");
      setOptRam(4096);
      setOptView(16);
      setOptSim(12);
      setOptErr("");
      setTask(null);
      setOptInfo(null);
      setOptInfoErr("");
    }
    wasOptOpen.current = optOpen;
  }, [optOpen, c.instances]);

  useEffect(() => {
    if (!optOpen) return;
    let alive = true;
    api.optimizedPackInfo()
      .then((info) => { if (alive) setOptInfo(info); })
      .catch((e) => { if (alive) setOptInfoErr(errorText(e)); });
    return () => { alive = false; };
  }, [optOpen]);

  useEffect(() => {
    if (!optOpen) return;
    let dead = false;
    let un: (() => void) | undefined;
    listen<TaskProgress>("task-progress", (e) => {
      if (!dead) setTask(e.payload);
    }).then((fn) => {
      if (dead) fn();
      else un = fn;
    }).catch(() => {});
    return () => { dead = true; un?.(); };
  }, [optOpen]);

  const createOptimized = async () => {
    if (optCreating) return;
    if (!optName.trim()) { setOptErr("Give your optimized modpack a name first."); return; }
    setOptCreating(true);
    setOptErr("");
    setTask(null);
    try {
      const result = await api.createOptimizedModpack(optName.trim(), optRam, optView, optSim);
      await c.refresh();
      c.setActiveId(result.instance.id);
      setOptOpen(false);
      toast(`Created optimized modpack with ${result.modCount} verified mods`, "success");
    } catch (e) {
      setOptErr(errorText(e));
    } finally {
      setOptCreating(false);
    }
  };

  const create = async () => {
    if (!name.trim()) { setFormErr("Give your instance a name first."); return; }
    if (compatNote) { setFormErr(compatNote); return; }
    setCreating(true);
    setFormErr("");
    try {
      const inst = await api.createInstance(name.trim(), version || latestRelease || "26.3", loader);
      await c.refresh();
      c.setActiveId(inst.id);
      c.setCreateOpen(false);
      toast(`Created “${inst.name}”`, "success");
    } catch (e) {
      setFormErr(errorText(e));
    } finally {
      setCreating(false);
    }
  };

  const duplicate = async (inst: Instance) => {
    if (workingId) return;
    setWorkingId(inst.id);
    try {
      await api.duplicateInstance(inst.id);
      await c.refresh();
      toast(`Duplicated “${inst.name}”`, "success");
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setWorkingId(null);
    }
  };

  const quickBoost = async (inst: Instance) => {
    if (optimizingId) return;
    setOptimizingId(inst.id);
    try {
      const result = await api.optimizeInstance(inst.id);
      await c.refresh();
      toast(
        result.installed.length
          ? `Mono Boost applied to “${inst.name}”`
          : `Mono Boost tuning refreshed for “${inst.name}”`,
        "success",
      );
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setOptimizingId(null);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteInstance(deleteTarget.id);
      await c.refresh();
      toast(`Deleted “${deleteTarget.name}”`, "success");
      setDeleteTarget(null);
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setDeleting(false);
    }
  };

  const importInstance = async () => {
    if (importing) return;
    try {
      const picked = await openDialog({
        multiple: false,
        directory: false,
        filters: [{ name: "Mono backup or Modrinth modpack", extensions: ["zip", "mrpack"] }],
      });
      if (!picked || typeof picked !== "string") return;
      setImporting(true);
      toast("Importing… large instances can take a minute", "info");
      const inst = await api.importInstance(picked);
      await c.refresh();
      c.setActiveId(inst.id);
      toast(`Imported “${inst.name}”`, "success");
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setImporting(false);
    }
  };

  const exportInstance = async (format: "zip" | "mrpack") => {
    if (!exportTarget) return;
    try {
      const path = await saveDialog({
        defaultPath: `${exportTarget.name}.${format}`,
        filters: [format === "mrpack"
          ? { name: "Modrinth modpack", extensions: ["mrpack"] }
          : { name: "Mono instance backup", extensions: ["zip"] }],
      });
      if (!path) return;
      setExporting(true);
      await api.exportInstance(exportTarget.id, path, format);
      toast(`Exported “${exportTarget.name}” as ${format === "mrpack" ? "Modrinth modpack" : "Mono backup"}`, "success");
      setExportTarget(null);
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setExporting(false);
    }
  };

  return (
    <section>
      <PageHeader
        kicker="Library"
        title="Instances"
        sub="Every instance keeps its own worlds, configs, Java and memory."
        actions={
          <>
            <button className="soft with-icon" onClick={importInstance} disabled={importing}>
              <AnyIcon name="download" size={16} />{importing ? "Importing…" : "Import"}
            </button>
            <button className="soft with-icon" onClick={openOptimized} disabled={optCreating}>
              <AnyIcon name="bolt" size={16} />Optimized modpack
            </button>
            <button className="solid with-icon" onClick={openCreate}><Icon name="plus" size={16} />New instance</button>
          </>
        }
      />

      <div className="toolbar">
        <div className="search-box">
          <Icon name="search" size={17} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search instances…" aria-label="Search instances" />
          {search && (
            <button type="button" className="search-clear" onClick={() => setSearch("")} aria-label="Clear search">
              <Icon name="x" size={13} />
            </button>
          )}
        </div>
        <div className="filter-chips" role="group" aria-label="Filter by loader">
          <button className={filter === "all" ? "filter-chip on" : "filter-chip"} aria-pressed={filter === "all"} onClick={() => setFilter("all")}>All</button>
          {LOADERS.map((l) => (
            <button key={l.id} className={filter === l.id ? "filter-chip on" : "filter-chip"}
              aria-pressed={filter === l.id} data-loader={l.id} onClick={() => setFilter(l.id)}>
              <span className="tag-dot" />{l.label}
            </button>
          ))}
        </div>
        <div className="toolbar-sort">
          <span className="muted tiny">Sort</span>
          <Select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort instances">
            <option value="recent">Recently used</option>
            <option value="name">Name</option>
            <option value="memory">Memory</option>
          </Select>
        </div>
      </div>

      {c.loading ? (
        <div className="inst-grid">
          <div className="skeleton skeleton-inst" />
          <div className="skeleton skeleton-inst" />
          <div className="skeleton skeleton-inst" />
        </div>
      ) : c.instances.length === 0 ? (
        <EmptyState icon="box" title="No instances yet"
          action={<button className="solid with-icon" onClick={openCreate}><Icon name="plus" size={16} />Create your first instance</button>}>
          Pick a Minecraft version and a loader, import a Mono .zip backup or Modrinth .mrpack, or build an Optimized modpack.
        </EmptyState>
      ) : visible.length === 0 ? (
        <EmptyState icon="search" title="No matches"
          action={<button className="soft" onClick={() => { setSearch(""); setFilter("all"); }}>Clear filters</button>}>
          Try a different name or loader filter.
        </EmptyState>
      ) : (
        <div className="inst-grid">
          {visible.map((i) => {
            const on = i.id === c.active?.id;
            const busy = workingId === i.id;
            const live = Boolean(c.game.running[i.id]);
            return (
              <article key={i.id} className={on ? "inst-card on" : "inst-card"} data-loader={i.loader}>
                <div
                  className="inst-select"
                  role="button"
                  tabIndex={0}
                  aria-pressed={on}
                  aria-label={`Select ${i.name}`}
                  onClick={() => c.setActiveId(i.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); c.setActiveId(i.id); }
                  }}
                >
                  <div className="inst-banner">
                    <span className="inst-mark">{initials(i.name)}</span>
                    <span className="inst-version">MC {i.mcVersion}</span>
                    <span className="inst-watermark" aria-hidden="true">{i.loader}</span>
                    {live ? <span className="active-badge"><span className="status-dot" />Running</span>
                      : on && <span className="active-badge"><span className="status-dot" />Active</span>}
                  </div>
                  <div className="inst-info">
                    <h3>{i.name}</h3>
                    <p className="muted small-text">{loaderName(i.loader)} · {gb(i.ramMb)} RAM</p>
                    <div className="inst-tags">
                      <span className="tag loader-tag" data-loader={i.loader}><span className="tag-dot" />{loaderName(i.loader)}</span>
                      {i.loader === "mono" && (
                        <span className="tag">OneClient modpack</span>
                      )}
                      {supportsBundledMods(i) && i.loader !== "mono" && (
                        <span className="tag">Bundled mods</span>
                      )}
                      {i.optimizedPack ? (
                        <span className="tag boost-tag">Optimized pack{i.performanceProfile ? ` · ${i.viewDistance} chunks` : ""}</span>
                      ) : i.performanceProfile && (
                        <span className="tag boost-tag">Boost · {i.viewDistance} chunks</span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="inst-foot">
                  <button className="play-chip" onClick={() => c.openLaunch(i.id)}><Icon name="play" size={12} />{live ? "Console" : "Play"}</button>
                  <span className="grow" />
                  <button className="icon-btn" onClick={() => void quickBoost(i)} disabled={live || optimizingId !== null}
                    aria-label={`Apply Mono Boost to ${i.name}`} title={live ? "Stop the game before boosting" : "Apply Mono Boost"}>
                    <AnyIcon name={optimizingId === i.id ? "reset" : "bolt"} size={16} className={optimizingId === i.id ? "spin" : undefined} />
                  </button>
                  <button className="icon-btn" onClick={() => setFolderTarget(i)}
                    aria-label={`Open folders for ${i.name}`} title="Open instance folders (resource packs, mods, saves…)">
                    <Icon name="folder" size={16} />
                  </button>
                  <button className="icon-btn" onClick={() => setExportTarget(i)} disabled={live}
                    aria-label={`Export ${i.name}`} title={live ? "Stop the game before exporting" : "Export"}>
                    <Icon name="upload" size={16} />
                  </button>
                  <button className="icon-btn" onClick={() => duplicate(i)} disabled={busy || live}
                    aria-label={`Duplicate ${i.name}`} title={live ? "Stop the game before duplicating" : "Duplicate"}>
                    <Icon name={busy ? "reset" : "copy"} size={16} className={busy ? "spin" : undefined} />
                  </button>
                  <button className="icon-btn danger-hover" onClick={() => setDeleteTarget(i)} disabled={live}
                    aria-label={`Delete ${i.name}`} title={live ? "Stop the game before deleting" : "Delete"}>
                    <Icon name="trash" size={16} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Modal
        open={c.createOpen}
        onClose={() => !creating && c.setCreateOpen(false)}
        title="New instance"
        sub="A private folder for one version, one loader, and all of its files."
        size="lg"
        footer={
          <>
            <button className="ghost" onClick={() => c.setCreateOpen(false)} disabled={creating}>Cancel</button>
            <button className="solid with-icon" type="submit" form="new-instance" disabled={creating}>
              <Icon name="plus" size={16} />{creating ? "Creating…" : "Create instance"}
            </button>
          </>
        }
      >
        <form id="new-instance" className="form-stack" onSubmit={(e) => { e.preventDefault(); create(); }}>
          <label className="field">Instance name
            <input autoFocus placeholder="My survival world" value={name} onChange={(e) => setName(e.target.value)} />
          </label>

          <div className="field">
            <span>Minecraft version</span>
            <div className="version-row">
              <input className="version-filter mono" placeholder="Filter, e.g. 1.20 or 24w" value={versionQuery}
                onChange={(e) => setVersionQuery(e.target.value)} aria-label="Filter versions" />
              <Select value={version} onChange={(e) => setVersion(e.target.value)}
                disabled={versionsLoading} aria-label="Minecraft version">
                {versionsLoading && <option value={version}>{version} · loading versions…</option>}
                {shownGroups.map((group) => (
                  <optgroup key={group.label} label={group.label}>
                    {group.versions.map((v) => <option key={v.id} value={v.id}>{v.id}</option>)}
                  </optgroup>
                ))}
              </Select>
            </div>
            <div className="version-toggles">
              <label className="inline-toggle">
                <Toggle checked={showSnapshots} onChange={setShowSnapshots} label="Show snapshots" />
                <span>Snapshots <em className="muted">weekly previews of upcoming versions</em></span>
              </label>
              <label className="inline-toggle">
                <Toggle checked={showOld} onChange={setShowOld} label="Show old beta and alpha versions" />
                <span>Old betas &amp; alphas <em className="muted">pre-release versions</em></span>
              </label>
            </div>
            <span className="muted tiny mono">{optionCount} versions available{versionsLoading ? " · loading" : ""}</span>
          </div>

          <div className="field">
            <span>Mod loader</span>
            <div className="loader-grid">
              {LOADERS.map((l) => (
                <button key={l.id} type="button" className={loader === l.id ? "loader-tile on" : "loader-tile"}
                  data-loader={l.id} onClick={() => setLoader(l.id)} aria-pressed={loader === l.id}>
                  <span className="loader-tile-head">
                    <span className="tag-dot" />{l.label}
                    {loader === l.id && <Icon name="check" size={14} />}
                  </span>
                  <span className="loader-blurb">{l.blurb}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="form-summary">
            <span className="summary-label">Summary</span>
            <span><strong>{name.trim() || "Untitled instance"}</strong> · Minecraft <span className="mono">{version || latestRelease || "26.3"}</span> · {loaderName(loader)}</span>
          </div>

          {compatNote && <div className="notice warn-note"><span className="notice-icon"><Icon name="alert" size={18} /></span><div><p>{compatNote}</p></div></div>}
          {formErr && formErr !== compatNote && <p className="error">{formErr}</p>}
        </form>
      </Modal>

      <Modal
        open={Boolean(exportTarget)}
        onClose={() => !exporting && setExportTarget(null)}
        title="Export instance"
        sub={exportTarget ? `Save “${exportTarget.name}” to a file.` : ""}
        footer={<button className="ghost" onClick={() => setExportTarget(null)} disabled={exporting}>Cancel</button>}
      >
        <div className="export-options">
          <button className="export-option" disabled={exporting} onClick={() => exportInstance("zip")}>
            <strong>Mono backup (.zip)</strong>
            <span className="muted small-text">Everything, including worlds, mods and settings. Restore it with Import.</span>
          </button>
          <button className="export-option" disabled={exporting} onClick={() => exportInstance("mrpack")}>
            <strong>Modrinth modpack (.mrpack)</strong>
            <span className="muted small-text">Shareable pack with mods, configs and resource packs in overrides. Worlds, logs and screenshots are left out. Importable in Mono and Modrinth-compatible launchers.</span>
          </button>
        </div>
        {exporting && <p className="muted small-text">Exporting…</p>}
      </Modal>

      <Modal
        open={optOpen}
        onClose={() => !optCreating && setOptOpen(false)}
        title="Create optimized modpack"
        sub={`Fabric ${optInfo?.mcVersion ?? ""} with verified performance mods, tuned for high render distance.`}
        size="lg"
        footer={
          <>
            <button className="ghost" onClick={() => setOptOpen(false)} disabled={optCreating}>Cancel</button>
            <button className="solid with-icon" type="submit" form="optimized-pack-form"
              disabled={optCreating || !optInfo || Boolean(optInfoErr)}>
              <AnyIcon name={optCreating ? "reset" : "bolt"} size={15} className={optCreating ? "spin" : undefined} />
              {optCreating ? "Building modpack…" : "Create optimized modpack"}
            </button>
          </>
        }
      >
        <form id="optimized-pack-form" className="form-stack" onSubmit={(e) => { e.preventDefault(); void createOptimized(); }}>
          <label className="field">Modpack name
            <input autoFocus value={optName} onChange={(e) => setOptName(e.target.value)} disabled={optCreating} />
          </label>

          <div className="opt-presets" role="group" aria-label="Performance presets">
            {[
              { id: "balanced", label: "Balanced", detail: "16 render · 12 sim · 4 GB", view: 16, sim: 12, ram: 4096 },
              { id: "fps", label: "High FPS", detail: "12 render · 8 sim · 4 GB", view: 12, sim: 8, ram: 4096 },
              { id: "far", label: "Far view", detail: "24 render · 12 sim · 6 GB", view: 24, sim: 12, ram: 6144 },
            ].map((preset) => {
              const on = optView === preset.view && optSim === preset.sim && optRam === preset.ram;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={on ? "opt-preset on" : "opt-preset"}
                  aria-pressed={on}
                  disabled={optCreating}
                  onClick={() => { setOptView(preset.view); setOptSim(preset.sim); setOptRam(preset.ram); }}
                >
                  <strong>{preset.label}</strong>
                  <span className="muted tiny">{preset.detail}</span>
                </button>
              );
            })}
          </div>

          <div className="opt-highlights">
            <div><AnyIcon name="bolt" size={16} /><span><strong>More FPS</strong><em>Sodium · Lithium · Entity Culling · More Culling</em></span></div>
            <div><AnyIcon name="sparkles" size={16} /><span><strong>Smoother chunks</strong><em>C2ME · ThreadTweak · ImmediatelyFast · Noisium</em></span></div>
            <div><AnyIcon name="shield" size={16} /><span><strong>Verified jars</strong><em>SHA-1 checked from Modrinth</em></span></div>
          </div>

          <div className="optimized-grid">
            <label className="field">Memory
              <Select value={String(optRam)} onChange={(e) => setOptRam(+e.target.value)} disabled={optCreating}>
                <option value="3072">3 GB</option>
                <option value="4096">4 GB (recommended)</option>
                <option value="6144">6 GB</option>
                <option value="8192">8 GB</option>
              </Select>
            </label>
            <label className="field">Render distance
              <Select value={String(optView)} onChange={(e) => setOptView(+e.target.value)} disabled={optCreating}>
                {[8, 10, 12, 16, 20, 24, 32].map((v) => <option key={v} value={v}>{v} chunks</option>)}
              </Select>
            </label>
            <label className="field">Simulation distance
              <Select value={String(optSim)} onChange={(e) => setOptSim(+e.target.value)} disabled={optCreating}>
                {[6, 8, 10, 12, 16, 20].map((v) => <option key={v} value={v}>{v} chunks</option>)}
              </Select>
            </label>
          </div>

          <div className="form-summary">
            <span className="summary-label">Summary</span>
            <span>
              <strong>{optName.trim() || "Untitled modpack"}</strong> · Fabric <span className="mono">{optInfo?.mcVersion ?? "—"}</span> ·
              {" "}{optView} chunk render · {optSim} simulation · {(optRam / 1024).toFixed(optRam % 1024 ? 1 : 0)} GB RAM
            </span>
          </div>

          <div className="opt-mods">
            <div className="opt-mods-head">
              <strong>Performance mods</strong>
              <span className="tag">{optInfo ? `${optInfo.mods.length} curated + required dependencies` : "Loading…"}</span>
            </div>
            {optInfoErr ? (
              <p className="error small-text">{optInfoErr}</p>
            ) : optInfo ? (
              <ul className="opt-mod-list">
                {optInfo.mods.map((m) => (
                  <li key={m.slug}>
                    <span><strong>{m.name}</strong> <em>{m.role}</em></span>
                    <span className="muted tiny mono">Modrinth</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted small-text">Loading mod list…</p>
            )}
            <p className="muted tiny">
              Required libraries such as Fabric API and Cloth Config are resolved automatically. Every jar is
              downloaded from Modrinth's CDN and checked against its published SHA-1 hash before the instance is saved.
            </p>
          </div>

          <div className="notice opt-download-note">
            <span className="notice-icon"><AnyIcon name="shield" size={18} /></span>
            <div>
              <strong>Curated performance stack, verified before saving</strong>
              <p>
                Needs an internet connection; nothing downloads until you press Create. Mono adds tuned G1GC flags
                (including string deduplication), MonoOptimise at {optView} chunk render distance and a version-pinned
                Fabric profile, plus bundled mods when compatible at launch. Tune the render/simulation distances any time in
                Settings.
              </p>
            </div>
          </div>

          {optCreating && (
            <div className="update-progress" role="status" aria-live="polite">
              <div className="update-progress-head">
                <span>{task?.label ?? "Preparing optimized modpack…"}</span>
                {task && task.total > 0 && <span className="mono">{task.done}/{task.total}</span>}
              </div>
              <div className={task && task.total > 0 ? "update-bar" : "update-bar indeterminate"}>
                <span style={task && task.total > 0 ? { width: `${Math.min(100, Math.round((task.done / task.total) * 100))}%` } : undefined} />
              </div>
            </div>
          )}
          {optErr && <p className="error" role="alert">{optErr}</p>}
        </form>
      </Modal>

      <InstanceFoldersModal
        instance={folderTarget}
        open={Boolean(folderTarget)}
        onClose={() => setFolderTarget(null)}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        onConfirm={remove}
        busy={deleting}
        danger
        confirmLabel="Delete instance"
        title="Delete instance?"
      >
        This permanently removes <strong>{deleteTarget?.name}</strong> and every file inside it — worlds, mods, packs and configs. This cannot be undone.
      </ConfirmModal>
    </section>
  );
}
