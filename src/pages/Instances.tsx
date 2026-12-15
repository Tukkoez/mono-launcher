import { useEffect, useMemo, useRef, useState } from "react";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { api, type Instance, type Loader } from "../lib/api";
import type { Ctx } from "../lib/ctx";
import { errorText, gb } from "../lib/format";
import { LOADERS, initials, loaderName } from "../lib/palette";
import { groupVersions, loadGameVersions, type GameVersion } from "../lib/versions";
import { instanceUsedAt } from "../lib/recent";
import { ConfirmModal, Modal } from "../components/Modal";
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
  const [version, setVersion] = useState("1.21.1");
  const [versions, setVersions] = useState<GameVersion[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(true);
  const [showSnapshots, setShowSnapshotsState] = useState(flag("mono:show-snapshots"));
  const [showOld, setShowOldState] = useState(flag("mono:show-old"));
  const [versionQuery, setVersionQuery] = useState("");
  const [loader, setLoader] = useState<Loader>("fabric");
  const [formErr, setFormErr] = useState("");
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Instance | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [exportTarget, setExportTarget] = useState<Instance | null>(null);
  const [exporting, setExporting] = useState(false);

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

  // Turning a group off must not leave a hidden version selected.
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
    setVersion(latestRelease ?? "1.21.1");
    setVersionQuery("");
    setLoader("fabric");
    setFormErr("");
    c.setCreateOpen(true);
  };

  // A Play click elsewhere can open the create form before this page mounts.
  const wasCreateOpen = useRef(false);
  useEffect(() => {
    if (c.createOpen && !wasCreateOpen.current) {
      setName("");
      setVersion(latestRelease ?? "1.21.1");
      setVersionQuery("");
      setLoader("fabric");
      setFormErr("");
    }
    wasCreateOpen.current = c.createOpen;
  }, [c.createOpen]);

  const create = async () => {
    if (!name.trim()) { setFormErr("Give your instance a name first."); return; }
    if (compatNote) { setFormErr(compatNote); return; }
    setCreating(true);
    setFormErr("");
    try {
      const inst = await api.createInstance(name.trim(), version || latestRelease || "1.21.1", loader);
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
        filters: [{ name: "Instance or modpack", extensions: ["mrpack", "zip"] }],
      });
      if (!picked || typeof picked !== "string") return;
      setImporting(true);
      toast("Importing… large modpacks can take a minute", "info");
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
        filters: [{ name: format === "mrpack" ? "Modrinth modpack" : "Zip archive", extensions: [format] }],
      });
      if (!path) return;
      setExporting(true);
      await api.exportInstance(exportTarget.id, path, format);
      toast(`Exported “${exportTarget.name}”`, "success");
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
        sub="Every instance keeps its own mods, packs, shaders, Java and memory."
        actions={
          <>
            <button className="soft with-icon" onClick={importInstance} disabled={importing}>
              <AnyIcon name="download" size={16} />{importing ? "Importing…" : "Import"}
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
          Pick a Minecraft version and a loader, or import a .mrpack or .zip.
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
                      <span className="tag">{i.bundleClientMod ? "Skin support" : "No skin support"}</span>
                      {i.performanceProfile && <span className="tag boost-tag">Boost</span>}
                      {i.friendHosting && <span className="tag host-tag">Friends</span>}
                    </div>
                  </div>
                </div>
                <div className="inst-foot">
                  <button className="play-chip" onClick={() => c.openLaunch(i.id)}><Icon name="play" size={12} />{live ? "Console" : "Play"}</button>
                  <span className="grow" />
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
            <span><strong>{name.trim() || "Untitled instance"}</strong> · Minecraft <span className="mono">{version || latestRelease || "1.21.1"}</span> · {loaderName(loader)}</span>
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
            <span className="muted small-text">Everything, including worlds and settings. Restore it with Import.</span>
          </button>
          <button className="export-option" disabled={exporting} onClick={() => exportInstance("mrpack")}>
            <strong>Modrinth modpack (.mrpack)</strong>
            <span className="muted small-text">Mods, configs and packs without worlds or logs. Good for sharing.</span>
          </button>
        </div>
        {exporting && <p className="muted small-text">Exporting…</p>}
      </Modal>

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
