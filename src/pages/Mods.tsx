import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { api, type ContentKind, type InstalledEntry } from "../lib/api";
import type { Ctx } from "../lib/ctx";
import { errorText } from "../lib/format";
import { compactNumber, loaderFilters, primaryFile, projectVersions, resolveWithDeps, searchProjects, type Hit, type MrVersion, type ProjectType, type SortIndex } from "../lib/modrinth";
import { loaderName } from "../lib/palette";
import { AnyIcon } from "../components/icons-extra";
import { Modal } from "../components/Modal";
import { useToast } from "../components/Toasts";
import { EmptyState, Icon, PageHeader, Segmented, Select, Toggle } from "../components/ui";

type View = ProjectType | "installed";
const VIEWS: { value: View; label: string }[] = [
  { value: "mod", label: "Mods" },
  { value: "modpack", label: "Modpacks" },
  { value: "resourcepack", label: "Resource packs" },
  { value: "shader", label: "Shaders" },
  { value: "installed", label: "Installed" },
];
const SORTS: { value: SortIndex; label: string }[] = [
  { value: "relevance", label: "Relevance" },
  { value: "downloads", label: "Downloads" },
  { value: "follows", label: "Followers" },
  { value: "newest", label: "Newest" },
  { value: "updated", label: "Recently updated" },
];
const KIND_LABEL: Record<ContentKind, string> = { mod: "Mod", resourcepack: "Resource pack", shader: "Shader" };

interface TaskEvent { id: string; label: string; done: number; total: number }

export function Mods({ c }: { c: Ctx }) {
  const toast = useToast();
  const inst = c.active;
  const [view, setView] = useState<View>("mod");
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [sort, setSort] = useState<SortIndex>("relevance");
  const [match, setMatch] = useState(true);
  const [hits, setHits] = useState<Hit[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [installed, setInstalled] = useState<InstalledEntry[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [task, setTask] = useState<TaskEvent | null>(null);
  const [packTarget, setPackTarget] = useState<Hit | null>(null);
  const [packVersions, setPackVersions] = useState<MrVersion[]>([]);
  const [packVersionId, setPackVersionId] = useState("");
  const [packLoading, setPackLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const fetchSeq = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 350);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    let clearTask: ReturnType<typeof setTimeout> | undefined;
    const sub = listen<TaskEvent>("task-progress", (e) => {
      setTask(e.payload);
      if (clearTask) clearTimeout(clearTask);
      if (e.payload.total > 0 && e.payload.done >= e.payload.total) {
        clearTask = setTimeout(() => setTask(null), 2500);
      }
    });
    return () => {
      if (clearTask) clearTimeout(clearTask);
      sub.then((un) => un()).catch(() => {});
    };
  }, []);

  const instId = inst?.id;
  const reloadInstalled = useCallback(async () => {
    if (!instId) {
      setInstalled([]);
      return;
    }
    try {
      const list = await api.listInstalled(instId);
      setInstalled(list);
    } catch {
      setInstalled([]);
    }
  }, [instId]);
  useEffect(() => { reloadInstalled(); }, [reloadInstalled]);

  const installedIds = useMemo(() => new Set(installed.map((e) => e.projectId)), [installed]);

  const filters = useMemo(() => {
    if (!inst || !match || view === "modpack" || view === "installed") return { mc: undefined, loaders: undefined };
    return { mc: inst.mcVersion, loaders: view === "mod" ? loaderFilters(inst.loader) : undefined };
  }, [inst, match, view]);

  const fetchPage = useCallback(async (offset: number) => {
    if (view === "installed") {
      setLoading(false);
      return;
    }
    const seq = ++fetchSeq.current;
    setLoading(true);
    setErr("");
    try {
      const res = await searchProjects({ query: debounced, type: view, mc: filters.mc, loaders: filters.loaders, sort, offset });
      if (seq !== fetchSeq.current) return;
      setHits((prev) => (offset === 0 ? res.hits : [...prev, ...res.hits]));
      setTotal(res.total_hits);
    } catch (e) {
      if (seq !== fetchSeq.current) return;
      setErr(errorText(e));
      if (offset === 0) setHits([]);
    } finally {
      if (seq === fetchSeq.current) setLoading(false);
    }
  }, [view, debounced, filters, sort]);

  useEffect(() => {
    setHits([]);
    setTotal(0);
    setErr("");
    if (view === "installed") setLoading(false);
    else fetchPage(0);
  }, [fetchPage, view]);

  const installProject = async (hit: Hit) => {
    if (!inst) return;
    if (view === "mod" && inst.loader === "vanilla") {
      toast("This instance is Vanilla. Create a Fabric, Quilt, Forge or NeoForge instance to use mods.", "error");
      return;
    }
    setBusyId(hit.project_id);
    try {
      const kind = view as ContentKind;
      const loaders = view === "mod" ? loaderFilters(inst.loader) : [];
      const versions = await resolveWithDeps(hit.project_id, inst.mcVersion, loaders, installedIds);
      let installedN = 0, updatedN = 0, skippedN = 0;
      for (const v of versions) {
        const f = primaryFile(v);
        if (!f) continue;
        const r = await api.installContent({
          instanceId: inst.id, kind, projectId: v.project_id, versionId: v.id,
          url: f.url, filename: f.filename, sha1: f.hashes.sha1, sha512: f.hashes.sha512, size: f.size,
        });
        if (r === "installed") installedN++; else if (r === "updated") updatedN++; else skippedN++;
      }
      await reloadInstalled();
      const deps = Math.max(0, installedN + updatedN - 1);
      if (installedN + updatedN === 0) toast(`${hit.title} is already installed in ${inst.name}`, "info");
      else toast(`${updatedN ? "Updated" : "Installed"} ${hit.title}${deps ? ` and ${deps} ${deps === 1 ? "dependency" : "dependencies"}` : ""}`, "success");
      if (skippedN && installedN + updatedN) toast(`${skippedN} file${skippedN === 1 ? " was" : "s were"} already installed and skipped`, "info");
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setBusyId(null);
    }
  };

  const openPack = async (hit: Hit) => {
    setBusyId(hit.project_id);
    setPackTarget(hit);
    setPackVersions([]);
    setPackVersionId("");
    setPackLoading(true);
    try {
      const versions = (await projectVersions(hit.project_id)).filter((v) => Boolean(primaryFile(v)));
      if (!versions.length) throw new Error("This modpack has no downloadable version.");
      setPackVersions(versions);
      setPackVersionId(versions[0].id);
    } catch (e) {
      toast(errorText(e), "error");
      setPackTarget(null);
    } finally {
      setPackLoading(false);
      setBusyId(null);
    }
  };

  const installPack = async () => {
    if (!packTarget) return;
    const version = packVersions.find((v) => v.id === packVersionId);
    const file = version ? primaryFile(version) : undefined;
    if (!file) return;
    setBusyId(packTarget.project_id);
    try {
      const created = await api.installMrpack(file.url, packTarget.title);
      await c.refresh();
      c.setActiveId(created.id);
      toast(`Installed “${created.name}” as a new instance`, "success");
      setPackTarget(null);
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setBusyId(null);
    }
  };

  const importPack = async () => {
    if (importing) return;
    try {
      const picked = await openDialog({
        multiple: false,
        directory: false,
        filters: [{ name: "Modrinth modpack", extensions: ["mrpack"] }],
      });
      if (!picked || typeof picked !== "string") return;
      setImporting(true);
      toast("Importing the modpack…", "info");
      const created = await api.importInstance(picked);
      await c.refresh();
      c.setActiveId(created.id);
      toast(`Imported “${created.name}”`, "success");
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setImporting(false);
    }
  };

  const remove = async (e: InstalledEntry) => {
    if (!inst) return;
    try {
      await api.removeContent(inst.id, e.kind, e.filename);
      await reloadInstalled();
      toast(`Removed ${e.filename}`, "success");
    } catch (er) {
      toast(errorText(er), "error");
    }
  };

  if (!inst && !c.loading) {
    return (
      <section>
        <PageHeader kicker="Content" title="Mods & Content" sub="Browse Modrinth and install into one instance." />
        <EmptyState icon="puzzle" title="Create an instance first"
          action={<button className="solid with-icon" onClick={() => c.navigate("Instances")}><Icon name="plus" size={16} />New instance</button>}>
          Mods, packs and shaders are installed per instance, so pick or create one to browse for.
        </EmptyState>
      </section>
    );
  }

  const pct = task && task.total ? Math.round((task.done / task.total) * 100) : 0;
  const selectedPack = packVersions.find((v) => v.id === packVersionId);
  const selectedFile = selectedPack ? primaryFile(selectedPack) : undefined;

  return (
    <section>
      <PageHeader kicker="Content" title="Mods & Content"
        sub="Browse Modrinth. Everything installs into the selected instance and nowhere else." />

      <div className="scope-bar">
        <span className="muted small-text">Installing into</span>
        <Select value={inst?.id ?? ""} onChange={(e) => c.setActiveId(e.target.value)} aria-label="Target instance">
          {c.instances.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
        </Select>
        {inst && <span className="tag mono">{inst.mcVersion} · {loaderName(inst.loader)}</span>}
        <span className="grow" />
        {(view === "mod" || view === "resourcepack" || view === "shader") && (
          <label className="inline-toggle">
            <span className="muted small-text">Only show compatible</span>
            <Toggle checked={match} onChange={setMatch} label="Only show content compatible with this instance" />
          </label>
        )}
      </div>

      {task && (
        <div className="task-bar" role="status">
          <span>{task.label}</span>
          <div className="task-track"><span style={{ width: `${pct}%` }} /></div>
          <span className="mono muted tiny">{task.done}/{task.total}</span>
        </div>
      )}

      <div className="mods-toolbar">
        <Segmented label="Content type" value={view} onChange={setView} options={VIEWS} />
        {view === "modpack" && (
          <button className="soft with-icon" onClick={importPack} disabled={importing}>
            <Icon name="upload" size={16} />{importing ? "Importing…" : "Import .mrpack"}
          </button>
        )}
      </div>

      {view !== "installed" && (
        <div className="toolbar">
          <div className="search-box">
            <Icon name="search" size={17} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${VIEWS.find((v) => v.value === view)?.label.toLowerCase()}…`} aria-label="Search Modrinth" />
            {query && <button type="button" className="search-clear" onClick={() => setQuery("")} aria-label="Clear search"><Icon name="x" size={13} /></button>}
          </div>
          <div className="toolbar-sort">
            <span className="muted tiny">Sort</span>
            <Select value={sort} onChange={(e) => setSort(e.target.value as SortIndex)} aria-label="Sort results">
              {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </Select>
          </div>
        </div>
      )}

      {view === "mod" && inst?.loader === "vanilla" && (
        <div className="notice"><span className="notice-icon"><Icon name="info" size={18} /></span>
          <div><strong>Vanilla instances can't load mods</strong><p>You can still browse, but installing needs a Fabric, Quilt, Forge or NeoForge instance.</p></div></div>
      )}
      {view === "modpack" && <p className="muted small-text pack-note">Modpacks install as a brand-new instance with the exact Minecraft and loader version from the pack.</p>}
      {err && <p className="error">{err}</p>}

      {view === "installed" ? (
        installed.length === 0 ? (
          <EmptyState icon="puzzle" title="Nothing installed yet">Mods, resource packs and shaders you add to {inst?.name} are listed here.</EmptyState>
        ) : (
          <ul className="rows installed-list">
            {installed.map((e) => (
              <li key={`${e.kind}:${e.filename}`}>
                <div className="row-main static">
                  <span className="mod-icon fallback"><AnyIcon name="puzzle" size={18} /></span>
                  <span className="col">
                    <strong>{e.filename}</strong>
                    <span className="muted small-text">{KIND_LABEL[e.kind]} · <span className="mono">sha1 {e.sha1.slice(0, 10) || "—"}</span></span>
                  </span>
                </div>
                <button className="ghost" onClick={() => remove(e)}>Remove</button>
              </li>
            ))}
          </ul>
        )
      ) : loading && hits.length === 0 ? (
        <div className="mod-grid">{Array.from({ length: 6 }, (_, i) => <div key={i} className="skeleton skeleton-mod" />)}</div>
      ) : hits.length === 0 && !err ? (
        <EmptyState icon="search" title="No results">
          Try different words{match ? ", or turn off “Only show compatible” to see everything" : ""}.
        </EmptyState>
      ) : (
        <>
          <div className="mod-grid">
            {hits.map((h) => {
              const have = view !== "modpack" && installedIds.has(h.project_id);
              const working = busyId === h.project_id;
              return (
                <article key={h.project_id} className="mod-card">
                  {h.icon_url
                    ? <img className="mod-icon" src={h.icon_url} alt="" loading="lazy" />
                    : <span className="mod-icon fallback"><AnyIcon name="puzzle" size={20} /></span>}
                  <div className="mod-body">
                    <div className="mod-title"><strong>{h.title}</strong><span className="muted small-text">by {h.author}</span></div>
                    <p className="mod-desc">{h.description}</p>
                    <div className="mod-meta">
                      <span className="muted tiny with-icon"><AnyIcon name="download" size={12} />{compactNumber(h.downloads)}</span>
                      {h.categories.slice(0, 3).map((cat) => <span key={cat} className="tag">{cat}</span>)}
                    </div>
                  </div>
                  <div className="mod-action">
                    {have ? (
                      <span className="installed-badge"><Icon name="check" size={13} />Installed</span>
                    ) : (
                      <button className="solid with-icon" disabled={Boolean(busyId)}
                        onClick={() => (view === "modpack" ? openPack(h) : installProject(h))}>
                        <AnyIcon name="download" size={15} />{working ? "Installing…" : view === "modpack" ? "Choose version" : "Install"}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          {hits.length < total && (
            <div className="load-more">
              <button className="soft" onClick={() => fetchPage(hits.length)} disabled={loading}>{loading ? "Loading…" : `Load more (${total - hits.length} left)`}</button>
            </div>
          )}
        </>
      )}
      <p className="muted tiny source-note">Content from Modrinth. CurseForge needs an API key and isn't connected.</p>

      <Modal
        open={Boolean(packTarget)}
        onClose={() => { if (!busyId) setPackTarget(null); }}
        title="Install modpack"
        sub={packTarget ? `${packTarget.title} creates a new isolated instance.` : ""}
        footer={
          <>
            <button className="ghost" onClick={() => setPackTarget(null)} disabled={Boolean(busyId)}>Cancel</button>
            <button className="solid" onClick={installPack} disabled={Boolean(busyId) || packLoading || !packVersionId}>
              {busyId ? "Installing…" : "Create instance"}
            </button>
          </>
        }
      >
        {packLoading ? (
          <p className="muted small-text">Loading modpack versions…</p>
        ) : (
          <>
            <label className="field">Modpack version
              <Select value={packVersionId} onChange={(e) => setPackVersionId(e.target.value)}>
                {packVersions.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.version_number} · MC {v.game_versions.slice(0, 3).join(", ")}
                    {v.loaders.length ? ` · ${v.loaders.join(", ")}` : ""}
                  </option>
                ))}
              </Select>
            </label>
            {selectedFile && (
              <p className="muted small-text">
                {selectedFile.filename}
                {selectedFile.size ? ` · ${(selectedFile.size / 1024 / 1024).toFixed(1)} MB` : ""}
              </p>
            )}
            <p className="muted small-text">
              The pack is downloaded and verified now. Minecraft, Java and the loader are installed on the first launch.
            </p>
          </>
        )}
      </Modal>
    </section>
  );
}
