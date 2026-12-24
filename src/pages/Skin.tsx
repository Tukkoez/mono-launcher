import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { api } from "../lib/api";
import type { Ctx } from "../lib/ctx";
import { errorText } from "../lib/format";
import { readCapeFile, readSkinFile } from "../lib/look";
import { AnyIcon } from "../components/icons-extra";
import { CapePreview } from "../components/PlayerAvatar";
import SkinPreview3D, {
  DEFAULT_LAYERS,
  type Layer,
  type Motion,
  type SkinPreviewHandle,
} from "../components/SkinPreview";
import { AccountAvatar } from "../components/SkinnedAvatar";
import { useToast } from "../components/Toasts";
import { EmptyState, Icon, PageHeader, Segmented } from "../components/ui";

type BusyKind = "skin" | "cape" | "remove-skin" | "remove-cape" | null;

export function Skin({ c }: { c: Ctx }) {
  const toast = useToast();
  const accounts = c.accounts.accounts;
  const [pickedId, setPickedId] = useState<string>("");
  const active = accounts.find((a) => a.id === pickedId)
    ?? accounts.find((a) => a.id === c.accounts.active)
    ?? accounts[0];

  const [skinData, setSkinData] = useState<string | null>(null);
  const [originalSkin, setOriginalSkin] = useState<string | null>(null);
  const [model, setModel] = useState("classic");
  const [originalModel, setOriginalModel] = useState("classic");
  const [capeData, setCapeData] = useState<string | null>(null);
  const [originalCape, setOriginalCape] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<BusyKind>(null);
  const [skinErr, setSkinErr] = useState("");
  const [capeErr, setCapeErr] = useState("");
  const [motion, setMotion] = useState<Motion>("idle");
  const [elytra, setElytra] = useState(false);
  const [layers, setLayers] = useState<Record<Layer, boolean>>({ ...DEFAULT_LAYERS });
  const skinInput = useRef<HTMLInputElement>(null);
  const capeInput = useRef<HTMLInputElement>(null);
  const previewRef = useRef<SkinPreviewHandle>(null);

  useEffect(() => {
    if (!active) {
      setSkinData(null);
      setOriginalSkin(null);
      setCapeData(null);
      setOriginalCape(null);
      return;
    }
    let alive = true;
    setSkinErr("");
    setCapeErr("");
    setModel(active.skinModel || "classic");
    setOriginalModel(active.skinModel || "classic");
    if (active.kind !== "mono") {
      setSkinData(null);
      setOriginalSkin(null);
      setCapeData(null);
      setOriginalCape(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    Promise.all([
      active.hasSkin ? api.getAccountSkin(active.id).catch(() => null) : Promise.resolve(null),
      active.hasCape ? api.getAccountCape(active.id).catch(() => null) : Promise.resolve(null),
    ]).then(([skin, cape]) => {
      if (!alive) return;
      const data = skin?.data ?? null;
      const capeValue = cape?.data ?? null;
      setSkinData(data);
      setOriginalSkin(data);
      setCapeData(capeValue);
      setOriginalCape(capeValue);
      if (skin?.model) {
        setModel(skin.model);
        setOriginalModel(skin.model);
      }
      setLoading(false);
    });
    return () => { alive = false; };
  }, [active?.id, active?.kind, active?.hasSkin, active?.hasCape, active?.skinUpdatedAt, active?.capeUpdatedAt]);

  if (!active) {
    return (
      <section>
        <PageHeader kicker="Identity" title="Skin" sub="Upload, preview and rotate your Minecraft skin and cape in 3D." />
        <EmptyState
          icon="shirt"
          title="Add a Mono Account to customize your look"
          action={<button className="solid with-icon" onClick={() => c.navigate("Accounts")}><Icon name="plus" size={15} />Open Accounts</button>}
        >
          Mono Accounts use Google sign-in. Once signed in, your skin and cape sync to the in-game Mono menu and to friends.
        </EmptyState>
      </section>
    );
  }

  const signedIn = active.signedIn;
  const skinDirty = skinData !== originalSkin || (skinData !== null && model !== originalModel);
  const capeDirty = capeData !== originalCape;
  const canEditSkin = active.kind === "mono" && signedIn && !busy;
  const canEditCape = active.kind === "mono" && signedIn && !busy;

  const pickSkin = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const data = await readSkinFile(file);
      setSkinData(data);
      setSkinErr("");
      toast("Skin loaded — save to apply it to your account", "info");
    } catch (err) {
      const message = errorText(err);
      setSkinErr(message);
      toast(message, "error");
    }
  };

  const pickCape = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const data = await readCapeFile(file);
      setCapeData(data);
      setCapeErr("");
      toast("Cape loaded — save to apply it to your account", "info");
    } catch (err) {
      const message = errorText(err);
      setCapeErr(message);
      toast(message, "error");
    }
  };

  const saveSkin = async () => {
    if (!skinData || !active || busy) return;
    setBusy("skin");
    setSkinErr("");
    try {
      const store = await api.setAccountSkin(active.id, skinData, model);
      c.setAccounts(store);
      setOriginalSkin(skinData);
      setOriginalModel(model);
      toast("Skin saved", "success");
    } catch (err) {
      const message = errorText(err);
      setSkinErr(message);
      toast(message, "error");
    } finally {
      setBusy(null);
    }
  };

  const removeSkin = async () => {
    if (!active || busy) return;
    setBusy("remove-skin");
    setSkinErr("");
    try {
      const store = await api.removeAccountSkin(active.id);
      c.setAccounts(store);
      setSkinData(null);
      setOriginalSkin(null);
      toast("Skin removed — default Steve restored", "success");
    } catch (err) {
      const message = errorText(err);
      setSkinErr(message);
      toast(message, "error");
    } finally {
      setBusy(null);
    }
  };

  const saveCape = async () => {
    if (!capeData || !active || busy) return;
    setBusy("cape");
    setCapeErr("");
    try {
      const store = await api.setAccountCape(active.id, capeData);
      c.setAccounts(store);
      setOriginalCape(capeData);
      toast("Cape saved", "success");
    } catch (err) {
      const message = errorText(err);
      setCapeErr(message);
      toast(message, "error");
    } finally {
      setBusy(null);
    }
  };

  const removeCape = async () => {
    if (!active || busy) return;
    setBusy("remove-cape");
    setCapeErr("");
    try {
      const store = await api.removeAccountCape(active.id);
      c.setAccounts(store);
      setCapeData(null);
      setOriginalCape(null);
      toast("Cape removed", "success");
    } catch (err) {
      const message = errorText(err);
      setCapeErr(message);
      toast(message, "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section>
      <PageHeader
        kicker="Identity"
        title="Skin"
        sub="Preview your look in 3D with walk animation, outer layers and elytra, drag to rotate, and upload a 64×64 skin or 64×32 cape."
        actions={
          accounts.length > 1 ? (
            <div className="skin-account-picker" role="group" aria-label="Choose account">
              {accounts.map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  className={acc.id === active.id ? "skin-account-chip on" : "skin-account-chip"}
                  aria-pressed={acc.id === active.id}
                  onClick={() => setPickedId(acc.id)}
                >
                  <AccountAvatar account={acc} />
                  <span className="col">
                    <strong>{acc.minecraftName || acc.name}</strong>
                    <span className="tiny muted">{acc.signedIn ? "Signed in" : "Signed out"}</span>
                  </span>
                </button>
              ))}
            </div>
          ) : undefined
        }
      />

      {!signedIn && (
        <div className="notice skin-signin-note">
          <span className="notice-icon"><AnyIcon name="lock" size={18} /></span>
          <div className="col grow">
            <strong>Sign in with Google to change {active.name}’s look</strong>
            <p>Saved skins and capes stay cached locally for launch and in-game previews. Sign in again to upload, change or remove them.</p>
          </div>
          <button type="button" className="solid small with-icon" onClick={() => c.navigate("Accounts")}>
            <AnyIcon name="user" size={14} />Open Accounts
          </button>
        </div>
      )}

      {active.kind !== "mono" && (
        <div className="notice">
          <span className="notice-icon"><Icon name="info" size={18} /></span>
          <div className="col grow">
            <strong>Legacy profile preview</strong>
            <p>Custom skins and capes belong to Mono Accounts created with Google sign-in.</p>
          </div>
        </div>
      )}

      <div className="skin-page-grid">
        <article className="panel skin-page-stage">
          <div className="skin-page-stage-head">
            <div>
              <p className="kicker">3D preview</p>
              <h2>{active.minecraftName || active.name}</h2>
              <p className="muted tiny">
                {active.name} · {model === "slim" ? "Slim model" : "Classic model"}
                {skinData ? "" : " · default Steve"}
                {capeData ? (elytra ? " · elytra on" : " · cape on") : (elytra ? " · default elytra" : "")}
              </p>
            </div>
            <span className="tag">
              <span className="tag-dot" />{active.signedIn ? "Signed in" : "Signed out"}
            </span>
          </div>

          <div className="skin-stage-art" aria-hidden="true" />
          {loading ? (
            <div className="skin-page-loading"><AnyIcon name="reset" size={18} className="spin" /> Loading look…</div>
          ) : (
            <SkinPreview3D
              ref={previewRef}
              skinData={skinData}
              capeData={capeData}
              model={model}
              elytra={elytra}
              motion={motion}
              layers={layers}
              height={380}
            />
          )}

          <div className="skin-stage-actions">
            <span className="muted tiny">
              Drag to rotate · scroll to zoom · changes apply across the launcher and in-game Mono menu.
            </span>
            <button
              type="button"
              className="ghost tiny skin-view-reset"
              onClick={() => previewRef.current?.resetCamera()}
            >
              Reset view
            </button>
          </div>
        </article>

        <div className="skin-look-list">
          <article className="panel skin-look-panel">
            <div className="panel-head">
              <div>
                <p className="kicker">Preview</p>
                <h2>Animation &amp; layers</h2>
                <p className="muted small-text">Watch the walk cycle, preview an elytra back and toggle second-layer pieces.</p>
              </div>
            </div>

            <div className="skin-control-row">
              <div className="col">
                <strong>Animation</strong>
                <span className="muted tiny">Idle breathing or a walking showcase.</span>
              </div>
              <Segmented
                label="Preview animation"
                value={motion}
                onChange={(next) => setMotion(next as Motion)}
                options={[{ value: "idle", label: "Idle" }, { value: "walk", label: "Walk" }]}
              />
            </div>

            <div className="skin-control-row">
              <div className="col">
                <strong>Back equipment</strong>
                <span className="muted tiny">
                  {capeData
                    ? "Cape shape or elytra wings using your cape texture."
                    : "Cape or elytra wings (uses a default elytra texture without a cape)."}
                </span>
              </div>
              <Segmented
                label="Cape or elytra preview"
                value={elytra ? "elytra" : "cape"}
                onChange={(next) => setElytra(next === "elytra")}
                options={[{ value: "cape", label: "Cape" }, { value: "elytra", label: "Elytra" }]}
              />
            </div>

            <div className="skin-control-row">
              <div className="col">
                <strong>Outer layers</strong>
                <span className="muted tiny">Second skin layer: hat, jacket, sleeves and pants.</span>
              </div>
              <div className="chips skin-layer-chips">
                {(Object.keys(layers) as Layer[]).map((layer) => (
                  <button
                    key={layer}
                    type="button"
                    aria-pressed={layers[layer]}
                    className={layers[layer] ? "chip on" : "chip"}
                    onClick={() => setLayers({ ...layers, [layer]: !layers[layer] })}
                  >
                    {layers[layer] && <Icon name="check" size={13} />}
                    {layer[0].toUpperCase() + layer.slice(1)}
                  </button>
                ))}
              </div>
            </div>
          </article>

          <article className="panel skin-look-panel">
            <div className="panel-head">
              <div>
                <p className="kicker">Skin</p>
                <h2>Player skin</h2>
                <p className="muted small-text">Standard 64×64 PNG, up to 128 KB. Classic or 3-pixel slim arms.</p>
              </div>
              <span className={skinData ? "tag tinted" : "tag"}>{skinData ? "Custom" : "Default"}</span>
            </div>

            <div className="skin-control-row">
              <div className="col">
                <strong>Skin file</strong>
                <span className="muted tiny">{skinData ? "Loaded and ready to preview" : "Default Steve preview is shown"}</span>
              </div>
              <div className="skin-look-actions">
                <input
                  ref={skinInput}
                  type="file"
                  accept="image/png,.png"
                  className="sr"
                  onChange={(e) => void pickSkin(e)}
                  disabled={!canEditSkin}
                />
                <button
                  type="button"
                  className="soft with-icon"
                  onClick={() => skinInput.current?.click()}
                  disabled={!canEditSkin}
                  title={!signedIn ? "Sign in with Google first" : undefined}
                >
                  <AnyIcon name="upload" size={15} />Choose PNG
                </button>
                <button
                  type="button"
                  className="solid with-icon"
                  onClick={() => void saveSkin()}
                  disabled={!canEditSkin || !skinData || !skinDirty}
                >
                  <Icon name={busy === "skin" ? "reset" : "check"} size={14} className={busy === "skin" ? "spin" : undefined} />
                  {busy === "skin" ? "Saving…" : "Save skin"}
                </button>
              </div>
            </div>

            <div className="skin-control-row">
              <div className="col">
                <strong>Body model</strong>
                <span className="muted tiny">Slim uses narrower 3-pixel arms.</span>
              </div>
              <Segmented
                label="Skin model"
                value={model === "slim" ? "slim" : "classic"}
                onChange={(next) => {
                  setModel(next);
                  setSkinErr("");
                }}
                options={[{ value: "classic", label: "Classic" }, { value: "slim", label: "Slim" }]}
              />
            </div>

            {skinErr && <p className="error small-text" role="alert">{skinErr}</p>}

            <div className="skin-look-foot">
              <p className="muted tiny">
                Saved skins appear on your 3D preview, in-game Mono menu and to friends. Removing returns the default Minecraft skin.
              </p>
              {(originalSkin || active.hasSkin) && (
                <button
                  type="button"
                  className="ghost small danger-hover"
                  onClick={() => void removeSkin()}
                  disabled={!canEditSkin}
                >
                  {busy === "remove-skin" ? "Removing…" : "Remove skin"}
                </button>
              )}
            </div>
          </article>

          <article className="panel skin-look-panel">
            <div className="panel-head">
              <div>
                <p className="kicker">Cape</p>
                <h2>Player cape</h2>
                <p className="muted small-text">Standard 64×32 PNG, up to 128 KB. Drawn behind your player in 3D and in-game.</p>
              </div>
              <span className={capeData ? "tag tinted" : "tag"}>{capeData ? "Equipped" : "None"}</span>
            </div>

            <div className="skin-control-row">
              <div className="col">
                <strong>Cape file</strong>
                <span className="muted tiny">{capeData ? "Previewed on the 3D model" : "No cape selected"}</span>
              </div>
              <div className="skin-look-actions">
                <input
                  ref={capeInput}
                  type="file"
                  accept="image/png,.png"
                  className="sr"
                  onChange={(e) => void pickCape(e)}
                  disabled={!canEditCape}
                />
                <button
                  type="button"
                  className="soft with-icon"
                  onClick={() => capeInput.current?.click()}
                  disabled={!canEditCape}
                  title={!signedIn ? "Sign in with Google first" : undefined}
                >
                  <AnyIcon name="upload" size={15} />Choose PNG
                </button>
                <button
                  type="button"
                  className="solid with-icon"
                  onClick={() => void saveCape()}
                  disabled={!canEditCape || !capeData || !capeDirty}
                >
                  <Icon name={busy === "cape" ? "reset" : "check"} size={14} className={busy === "cape" ? "spin" : undefined} />
                  {busy === "cape" ? "Saving…" : "Save cape"}
                </button>
              </div>
            </div>

            <div className="skin-control-row">
              <div className="col">
                <strong>Cape faces</strong>
                <span className="muted tiny">Outside and inside faces of the 64×32 texture.</span>
              </div>
              {capeData ? (
                <div className="cape-swatches">
                  <CapePreview data={capeData} view="front" height={64} />
                  <CapePreview data={capeData} view="back" height={64} />
                </div>
              ) : (
                <span className="muted tiny">No cape selected</span>
              )}
            </div>

            {capeErr && <p className="error small-text" role="alert">{capeErr}</p>}

            <div className="skin-look-foot">
              <p className="muted tiny">
                Capes render on your player model in the launcher and in-game. Removing takes it off your avatar everywhere.
              </p>
              {(originalCape || active.hasCape) && (
                <button
                  type="button"
                  className="ghost small danger-hover"
                  onClick={() => void removeCape()}
                  disabled={!canEditCape}
                >
                  {busy === "remove-cape" ? "Removing…" : "Remove cape"}
                </button>
              )}
            </div>
          </article>

          <div className="skin-page-note muted">
            <AnyIcon name="shield" size={14} />
            <span>Skin and cape data are cached locally for preview and launch injection. Uploads and removals require a signed-in Google Mono Account session.</span>
          </div>
        </div>
      </div>
    </section>
  );
}
