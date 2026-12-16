import { useEffect, useState, type DragEvent } from "react";
import { api, fileBytes } from "../lib/api";
import type { Ctx } from "../lib/ctx";
import { errorText } from "../lib/format";
import SkinPreview, { type Layer, type Motion } from "../components/SkinPreview";
import { PlayerAvatar } from "../components/PlayerAvatar";
import { useToast } from "../components/Toasts";
import { Icon, PageHeader, Segmented, Toggle } from "../components/ui";

export function Skins({ c }: { c: Ctx }) {
  const toast = useToast();
  const [skin, setSkin] = useState<File>();
  const [cape, setCape] = useState<File>();
  const [skinUrl, setSkinUrl] = useState<string>();
  const [capeUrl, setCapeUrl] = useState<string>();
  const [slim, setSlim] = useState(false);
  const [elytra, setElytra] = useState(false);
  const [motion, setMotion] = useState<Motion>("idle");
  const [layers, setLayers] = useState<Record<Layer, boolean>>({ hat: true, jacket: true, sleeves: true, pants: true });
  const [applying, setApplying] = useState(false);
  const [skinApi, setSkinApi] = useState("");
  const [publish, setPublish] = useState(false);
  const player = c.accounts.accounts.find((a) => a.id === c.accounts.active);
  const appliedSkin = player ? c.skinHeads[player.uuid] : undefined;
  const appliedCape = player ? c.capeUrls[player.uuid] : undefined;
  const previewSkin = skinUrl ?? appliedSkin;
  const previewCape = capeUrl ?? appliedCape;
  const canApply = Boolean(c.active && player && (skin || cape));

  useEffect(() => { if (!skin) return setSkinUrl(undefined); const u = URL.createObjectURL(skin); setSkinUrl(u); return () => URL.revokeObjectURL(u); }, [skin]);
  useEffect(() => { if (!cape) return setCapeUrl(undefined); const u = URL.createObjectURL(cape); setCapeUrl(u); return () => URL.revokeObjectURL(u); }, [cape]);

  useEffect(() => {
    let alive = true;
    api.getSettings()
      .then((s) => { if (alive) { setSkinApi(s.skinApi); setPublish(Boolean(s.skinApi && s.skinApiKey)); } })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const apply = async () => {
    if (!c.active || !player) {
      toast("Select an instance and add an account first.", "error");
      return;
    }
    if (!skin && !cape) {
      toast("Choose a skin or a cape first.", "error");
      return;
    }
    setApplying(true);
    try {
      const skinBytes = skin ? await fileBytes(skin) : null;
      const capeBytes = cape ? await fileBytes(cape) : null;
      await api.syncCsl(c.active.id, player.name, skinBytes, capeBytes);
      if (skinBytes) await api.saveProfileSkin(player.uuid, skinBytes);
      if (capeBytes) await api.saveProfileCape(player.uuid, capeBytes);
      c.refreshSkins();
      let shared = false;
      let shareError = "";
      if (publish && skinApi) {
        try {
          await api.shareSkin(player.name, player.uuid);
          shared = true;
        } catch (e) {
          shareError = errorText(e);
        }
      }
      if (shareError) {
        toast(`Applied to ${c.active.name}, but sharing failed: ${shareError}`, "error");
      } else {
        toast(`Textures staged for ${c.active.name} as ${player.name}${shared ? " and shared with Mono players" : ""}`, "success");
      }
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setApplying(false);
    }
  };

  const resetTextures = () => {
    setSkin(undefined);
    setCape(undefined);
  };

  return (
    <section>
      <PageHeader
        kicker="Studio"
        title="Skins & capes"
        sub="Preview a look, then stage it for the active instance and optionally share it with Mono players."
        actions={
          <button className="ghost with-icon" onClick={() => c.navigate("Accounts")}>
            <Icon name="user" size={16} />Manage accounts
          </button>
        }
      />

      <div className="studio">
        <div className="stage" data-loader={c.active?.loader ?? "vanilla"}>
          <div className="stage-glow" aria-hidden="true" />
          <span className="stage-label"><span className="status-dot" />Live 3D preview</span>
          <SkinPreview skinUrl={previewSkin} capeUrl={previewCape} slim={slim} elytra={elytra} motion={motion} layers={layers} />
          {!previewSkin && !previewCape && (
            <div className="stage-hint">
              <span className="stage-hint-icon"><Icon name="shirt" size={20} /></span>
              <span>Choose a skin to see it here.<br />Drag to rotate · scroll to zoom.</span>
            </div>
          )}
          <div className="stage-bar">
            <Segmented label="Animation" value={motion} onChange={setMotion}
              options={[{ value: "idle", label: "Idle" }, { value: "walk", label: "Walk" }]} />
            <button className="ghost tiny" onClick={resetTextures} disabled={!skin && !cape}>Reset textures</button>
          </div>
        </div>

        <aside className="studio-panel">
          <div className="account-chip">
            {player
              ? <PlayerAvatar size="small" src={c.skinHeads[player.uuid]} />
              : <PlayerAvatar size="small" placeholder="none" />}
            <div className="col">
              <span className="tiny muted">Applying as</span>
              <strong>{player?.name ?? "No account selected"}</strong>
            </div>
            <span className="tag">{c.active?.name ?? "No instance"}</span>
          </div>

          <div className="control-group">
            <div className="control-head">
              <h2>Textures</h2>
              <span className="tiny muted">PNG</span>
            </div>
            <FilePick label="Skin" file={skin} onPick={setSkin} />
            <FilePick label="Cape" file={cape} onPick={setCape} />
          </div>

          <div className="control-group">
            <div className="control-head"><h2>Model</h2></div>
            <div className="control-line">
              <span>Arms</span>
              <Segmented label="Arm width" value={slim ? "slim" : "classic"} onChange={(v) => setSlim(v === "slim")}
                options={[{ value: "classic", label: "Classic" }, { value: "slim", label: "Slim" }]} />
            </div>
            <div className="control-line">
              <span>Back</span>
              <Segmented label="Cape or elytra" value={elytra ? "elytra" : "cape"} onChange={(v) => setElytra(v === "elytra")}
                options={[{ value: "cape", label: "Cape" }, { value: "elytra", label: "Elytra" }]} />
            </div>
          </div>

          <div className="control-group">
            <div className="control-head"><h2>Outer layers</h2></div>
            <div className="chips">
              {(Object.keys(layers) as Layer[]).map((l) => (
                <button key={l} type="button" aria-pressed={layers[l]} className={layers[l] ? "chip on" : "chip"}
                  onClick={() => setLayers({ ...layers, [l]: !layers[l] })}>
                  {layers[l] && <Icon name="check" size={13} />}
                  {l[0].toUpperCase() + l.slice(1)}
                </button>
              ))}
            </div>
          </div>

          <div className="apply-block">
            <button className="solid wide with-icon" onClick={apply} disabled={applying || !canApply}>
              <Icon name="sparkles" size={16} />
              {applying ? "Applying…" : `Apply to ${c.active?.name ?? "instance"}`}
            </button>
            {skinApi && player && (
              <label className="inline-toggle apply-share">
                <span className="muted small-text">Share with other Mono players</span>
                <Toggle checked={publish} onChange={setPublish} label="Publish textures to the Mono skin server" />
              </label>
            )}
            {!skinApi && c.active && (
              <p className="apply-hint">
                Want other Mono players to see your skin?{" "}
                <button className="link-btn" onClick={() => c.navigate("Settings")}>Set up skin sharing</button>
              </p>
            )}
            {!c.active && <p className="apply-hint">Create an instance first.</p>}
            {c.active && !player && (
              <p className="apply-hint">
                No account selected. <button className="link-btn" onClick={() => c.navigate("Accounts")}>Add one</button>
              </p>
            )}
            {c.active && player && !skin && !cape && <p className="apply-hint">Pick a skin or cape to enable this.</p>}
          </div>
        </aside>
      </div>
    </section>
  );
}

function FilePick({ label, file, onPick }: { label: string; file?: File; onPick: (f?: File) => void }) {
  const [drag, setDrag] = useState(false);

  const drop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setDrag(false);
    const f = e.dataTransfer.files?.[0];
    if (f && (f.type === "image/png" || f.name.toLowerCase().endsWith(".png"))) onPick(f);
  };

  return (
    <div className={file ? "drop-wrap has" : "drop-wrap"}>
      <label
        className={drag ? "drop dragging" : file ? "drop has" : "drop"}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={drop}
      >
        <span className="drop-icon"><Icon name={file ? "check" : "upload"} size={18} /></span>
        <span className="drop-copy">
          <strong>{label}</strong>
          <em>{file?.name ?? (drag ? "Drop the PNG here" : "Drop a PNG here or click")}</em>
        </span>
        <input className="sr" type="file" accept="image/png" onClick={(e) => { e.currentTarget.value = ""; }}
          onChange={(e) => onPick(e.target.files?.[0])} />
      </label>
      {file && (
        <button className="icon-btn drop-remove" onClick={() => onPick(undefined)} aria-label={`Remove ${label.toLowerCase()}`} title="Remove">
          <Icon name="x" size={14} />
        </button>
      )}
    </div>
  );
}
