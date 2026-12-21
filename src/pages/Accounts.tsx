import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { api, type Account, type LegacyAccount, type SkinView } from "../lib/api";
import type { Ctx } from "../lib/ctx";
import { errorText, shortUuid } from "../lib/format";
import { USERNAME_RE } from "../lib/mono";
import { ConfirmModal, Modal } from "../components/Modal";
import { AnyIcon } from "../components/icons-extra";
import { PlayerAvatar, SkinPreview } from "../components/PlayerAvatar";
import { AccountAvatar } from "../components/SkinnedAvatar";
import { useToast } from "../components/Toasts";
import { EmptyState, Icon, PageHeader, Segmented } from "../components/ui";

const isCancelled = (message: string) => /cancelled/i.test(message);
const MAX_SKIN_BYTES = 128 * 1024;

function fileToBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read that file."));
    reader.onload = () => {
      const value = typeof reader.result === "string" ? reader.result : "";
      const comma = value.indexOf(",");
      if (comma < 0) reject(new Error("Could not read that file."));
      else resolve(value.slice(comma + 1));
    };
    reader.readAsDataURL(file);
  });
}

function readSkinFile(file: File) {
  return new Promise<string>((resolve, reject) => {
    if (file.size > MAX_SKIN_BYTES) {
      reject(new Error("Skins must be a 64x64 PNG image up to 128 KB."));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      if (img.naturalWidth !== 64 || img.naturalHeight !== 64) {
        reject(new Error("Skins must be 64x64 pixels. Choose a standard Minecraft skin PNG."));
        return;
      }
      fileToBase64(file).then(resolve, reject);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file isn't a valid PNG image."));
    };
    img.src = url;
  });
}

interface SkinDraft {
  accountId: string;
  data: string | null;
  originalData: string | null;
  model: string;
  originalModel: string;
  loading: boolean;
  error: string;
  view: "front" | "back";
  busy: boolean;
}

export function Accounts({ c }: { c: Ctx }) {
  const toast = useToast();
  const [addBusy, setAddBusy] = useState(false);
  const [addErr, setAddErr] = useState("");
  const [removeTarget, setRemoveTarget] = useState<Account | null>(null);
  const [removing, setRemoving] = useState(false);
  const [signInTarget, setSignInTarget] = useState<Account | null>(null);
  const [signInErr, setSignInErr] = useState("");
  const [signInBusy, setSignInBusy] = useState(false);
  const [legacyBusy, setLegacyBusy] = useState<string | null>(null);
  const [legacyErr, setLegacyErr] = useState("");
  const [mcTarget, setMcTarget] = useState<Account | null>(null);
  const [mcName, setMcName] = useState("");
  const [mcErr, setMcErr] = useState("");
  const [mcBusy, setMcBusy] = useState(false);
  const [skinDraft, setSkinDraft] = useState<SkinDraft | null>(null);
  const [skinRemoving, setSkinRemoving] = useState(false);
  const skinFileRef = useRef<HTMLInputElement>(null);

  const accounts = c.accounts.accounts;
  const hasAccounts = accounts.length > 0;
  const activeAccount = accounts.find((a) => a.id === c.accounts.active);
  const liveSignInTarget = signInTarget
    ? accounts.find((a) => a.id === signInTarget.id) ?? signInTarget
    : null;
  const liveMcTarget = mcTarget ? accounts.find((a) => a.id === mcTarget.id) ?? mcTarget : null;
  const liveSkinTarget = skinDraft ? accounts.find((a) => a.id === skinDraft.accountId) ?? null : null;

  const cancelPendingGoogle = async () => {
    try {
      await api.cancelGoogleSignIn();
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  const addAccount = async () => {
    if (addBusy || signInBusy || legacyBusy) return;
    setAddErr("");
    setAddBusy(true);
    try {
      const store = await api.googleSignIn();
      c.setAccounts(store);
      const who = store.accounts.find((a) => a.id === store.active);
      toast(
        who
          ? `Signed in with Google as ${who.name} (Minecraft: ${who.minecraftName})`
          : "Signed in with Google",
        "success",
      );
    } catch (e) {
      const message = errorText(e);
      setAddErr(message);
      await c.refreshAccounts();
      if (!isCancelled(message)) toast(message, "error");
    } finally {
      setAddBusy(false);
    }
  };

  const signInWithGoogle = async () => {
    if (!signInTarget || signInBusy) return;
    const target = signInTarget;
    setSignInErr("");
    setSignInBusy(true);
    try {
      const store = await api.googleSignIn(target.name);
      c.setAccounts(store);
      toast(`Signed in with Google as ${target.name}`, "success");
      setSignInTarget(null);
    } catch (e) {
      const message = errorText(e);
      setSignInErr(message);
      await c.refreshAccounts();
      if (!isCancelled(message)) toast(message, "error");
    } finally {
      setSignInBusy(false);
    }
  };

  const moveLegacy = async (legacy: LegacyAccount) => {
    if (legacyBusy || addBusy) return;
    setLegacyErr("");
    setLegacyBusy(legacy.id);
    try {
      const store = await api.googleSignIn(legacy.name);
      c.setAccounts(store);
      toast(`Moved ${legacy.name} to a hosted Mono Account`, "success");
    } catch (e) {
      const message = errorText(e);
      setLegacyErr(message);
      await c.refreshAccounts();
      if (!isCancelled(message)) toast(message, "error");
    } finally {
      setLegacyBusy(null);
    }
  };

  const openSignIn = (account: Account) => {
    setSignInErr("");
    setSignInTarget(account);
  };

  const selectAccount = (a: Account) => {
    if (a.id === c.accounts.active && a.signedIn) return;
    openSignIn(a);
  };

  const signOutAccount = async (a: Account) => {
    try {
      c.setAccounts(await api.logoutAccount(a.id));
      toast(`Signed out ${a.name} on this PC`, "success");
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  const openMcEdit = (a: Account) => {
    if (a.kind !== "mono") return;
    if (!a.signedIn) {
      openSignIn(a);
      return;
    }
    setMcTarget(a);
    setMcName(a.minecraftName || a.name);
    setMcErr("");
  };

  const saveMcName = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!liveMcTarget || mcBusy) return;
    const target = liveMcTarget;
    const name = mcName.trim();
    if (!USERNAME_RE.test(name)) {
      setMcErr("Minecraft names must be 3–16 letters, digits or underscores.");
      return;
    }
    if (name === target.minecraftName) {
      setMcTarget(null);
      return;
    }
    const lower = name.toLowerCase();
    if (
      accounts.some(
        (a) =>
          a.id !== target.id &&
          (a.name.toLowerCase() === lower || (a.minecraftName || a.name).toLowerCase() === lower),
      )
    ) {
      setMcErr("That Minecraft name is already used by another Mono user (as their Mono username or Minecraft name).");
      return;
    }
    setMcBusy(true);
    setMcErr("");
    try {
      const store = await api.updateMinecraftName(target.id, name);
      c.setAccounts(store);
      const updated = store.accounts.find((a) => a.id === target.id);
      toast(`Minecraft player name changed to ${updated?.minecraftName ?? name}`, "success");
      setMcTarget(null);
    } catch (err) {
      setMcErr(errorText(err));
      await c.refreshAccounts();
    } finally {
      setMcBusy(false);
    }
  };

  const remove = async () => {
    if (!removeTarget) return;
    const target = removeTarget;
    setRemoving(true);
    try {
      c.setAccounts(await api.removeAccount(target.id));
      toast(`Removed ${target.name} from this PC`, "success");
      setRemoveTarget(null);
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setRemoving(false);
    }
  };

  const copy = async (uuid: string) => {
    try {
      await navigator.clipboard.writeText(uuid);
      toast("UUID copied to clipboard", "success");
    } catch {
      toast("Couldn't access the clipboard", "error");
    }
  };

  const openSkinEditor = async (account: Account) => {
    setSkinDraft({
      accountId: account.id,
      data: null,
      originalData: null,
      model: account.skinModel || "classic",
      originalModel: account.skinModel || "classic",
      loading: account.hasSkin && account.kind === "mono",
      error: "",
      view: "front",
      busy: false,
    });
    if (!account.hasSkin || account.kind !== "mono") return;
    try {
      const skin: SkinView | null = await api.getAccountSkin(account.id);
      setSkinDraft((draft) => {
        if (!draft || draft.accountId !== account.id) return draft;
        return {
          ...draft,
          data: skin?.data ?? null,
          originalData: skin?.data ?? null,
          model: skin?.model ?? draft.model,
          originalModel: skin?.model ?? draft.originalModel,
          loading: false,
        };
      });
    } catch (e) {
      setSkinDraft((draft) => (draft && draft.accountId === account.id ? {
        ...draft,
        loading: false,
        error: errorText(e),
      } : draft));
    }
  };

  const pickSkinFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !skinDraft) return;
    try {
      const data = await readSkinFile(file);
      setSkinDraft((draft) => (draft ? { ...draft, data, error: "" } : draft));
    } catch (err) {
      setSkinDraft((draft) => (draft ? { ...draft, error: errorText(err) } : draft));
    }
  };

  const saveSkin = async () => {
    if (!skinDraft || !liveSkinTarget || skinDraft.busy) return;
    const target = liveSkinTarget;
    if (!target.signedIn) {
      setSkinDraft((d) => (d ? { ...d, error: `Sign in to ${target.name} with Google before changing its skin.` } : d));
      return;
    }
    if (!skinDraft.data) return;
    setSkinDraft((d) => (d ? { ...d, busy: true, error: "" } : d));
    try {
      const store = await api.setAccountSkin(target.id, skinDraft.data, skinDraft.model);
      c.setAccounts(store);
      toast(`Skin saved for ${target.name}`, "success");
      setSkinDraft(null);
    } catch (err) {
      const message = errorText(err);
      setSkinDraft((d) => (d ? { ...d, busy: false, error: message } : d));
      await c.refreshAccounts();
    }
  };

  const removeSkin = async () => {
    if (!liveSkinTarget || skinRemoving) return;
    const target = liveSkinTarget;
    setSkinRemoving(true);
    try {
      const store = await api.removeAccountSkin(target.id);
      c.setAccounts(store);
      toast(`Removed the custom skin for ${target.name}`, "success");
      setSkinDraft(null);
    } catch (err) {
      const message = errorText(err);
      setSkinDraft((d) => (d ? { ...d, error: message } : d));
      await c.refreshAccounts();
    } finally {
      setSkinRemoving(false);
    }
  };

  const signInTitle = !liveSignInTarget
    ? ""
    : liveSignInTarget.id === c.accounts.active
      ? `Sign in to ${liveSignInTarget.name}`
      : `Switch to ${liveSignInTarget.name}`;
  const signInSub = !liveSignInTarget
    ? ""
    : "Mono Accounts use Google sign-in only. Continue with the Google account for this Mono username.";

  const skinDirty = Boolean(
    skinDraft && (skinDraft.data !== skinDraft.originalData || skinDraft.model !== skinDraft.originalModel),
  );
  return (
    <section>
      <PageHeader
        kicker="Identity"
        title="Accounts"
        sub="One permanent Mono username, one editable Minecraft player name and your own skin."
        actions={
          <div className="accounts-head-actions">
            <span className="tag">{accounts.length} {accounts.length === 1 ? "account" : "accounts"}</span>
            {hasAccounts && (
              <button
                type="button"
                className="icon-btn add-account-btn"
                onClick={() => void addAccount()}
                disabled={addBusy || signInBusy || Boolean(legacyBusy)}
                aria-label="Add another Mono Account with Google"
                title="Add another Mono Account with Google"
              >
                <AnyIcon name={addBusy ? "reset" : "plus"} size={18} className={addBusy ? "spin" : undefined} />
              </button>
            )}
          </div>
        }
      />

      {hasAccounts && (addBusy || addErr) && (
        <div className={addErr ? "notice account-add-status error-note" : "notice account-add-status"}>
          <span className="notice-icon">
            <AnyIcon name={addBusy ? "reset" : "alert"} size={18} className={addBusy ? "spin" : undefined} />
          </span>
          <div className="col grow">
            <strong>{addBusy ? "Waiting for Google sign-in…" : "Couldn't add a Mono Account"}</strong>
            <p>{addBusy ? "Finish signing in with Google in your browser, or cancel to stay on this PC." : addErr}</p>
          </div>
          {addBusy ? (
            <button type="button" className="soft small" onClick={() => void cancelPendingGoogle()}>
              Cancel sign-in
            </button>
          ) : (
            <button type="button" className="ghost small" onClick={() => setAddErr("")}>
              Dismiss
            </button>
          )}
        </div>
      )}

      {!hasAccounts && (
        <div className="account-welcome">
          <form className="panel account-add" onSubmit={(e) => { e.preventDefault(); void addAccount(); }}>
            <div className="panel-head">
              <div>
                <p className="kicker">Google sign-in only</p>
                <h2>Create or restore your Mono Account</h2>
                <p className="muted small-text">
                  First sign-in creates your permanent Mono username and Minecraft player profile. Later sign-ins restore them on any PC.
                </p>
              </div>
              <span className="tag tinted"><span className="tag-dot" />Hosted</span>
            </div>

            <div className="account-preview">
              <PlayerAvatar size="large" />
              <div className="col">
                <span className="tiny muted">What you get</span>
                <strong>Mono username · Minecraft name · Skin · Friends</strong>
                <span className="tiny muted">
                  No Mono password to invent or remember. Google confirms who you are; Mono never sees your Google password.
                </span>
              </div>
            </div>

            <button
              type="submit"
              className="solid wide with-icon google-btn"
              disabled={addBusy || signInBusy || Boolean(legacyBusy)}
            >
              <AnyIcon name={addBusy ? "reset" : "user"} size={16} className={addBusy ? "spin" : undefined} />
              {addBusy ? "Waiting for Google sign-in…" : "Continue with Google"}
            </button>
            {addBusy && (
              <button type="button" className="ghost wide" onClick={() => void cancelPendingGoogle()}>
                Cancel sign-in
              </button>
            )}
            {addErr && <p className="error" role="alert">{addErr}</p>}
            <p className="muted tiny account-google-note">
              Session tokens stay in memory only. Your Mono username is derived from your Google email and is permanent; your Minecraft player name starts the same and can be changed later.
            </p>
          </form>

          <div className="panel account-benefits">
            <h2>Everything in one profile</h2>
            <ul className="benefit-list">
              <li><span className="setting-icon"><AnyIcon name="user" size={15} /></span><div><strong>Permanent Mono username</strong><span className="muted tiny">Friends add you by this name; it never changes.</span></div></li>
              <li><span className="setting-icon"><Icon name="edit" size={15} /></span><div><strong>Editable Minecraft name</strong><span className="muted tiny">Launch with any free 3–16 character player name.</span></div></li>
              <li><span className="setting-icon"><Icon name="shirt" size={15} /></span><div><strong>Custom Minecraft skin</strong><span className="muted tiny">Upload a 64x64 PNG; friends see it in-game and in Mono.</span></div></li>
              <li><span className="setting-icon"><AnyIcon name="users" size={15} /></span><div><strong>Friends, chat &amp; hosting</strong><span className="muted tiny">Synced messages, voice notes and friend world hosting.</span></div></li>
            </ul>
          </div>
        </div>
      )}

      {c.accounts.legacy.length > 0 && (
        <div className="notice warn-note legacy-panel">
          <span className="notice-icon"><Icon name="alert" size={18} /></span>
          <div className="col legacy-copy">
            <strong>Local profiles are retired — move them to hosted Mono Accounts</strong>
            <p>
              Old local profiles can no longer launch the game. Moving one continues with Google and keeps the same permanent Mono username; you can change its Minecraft player name later.
            </p>
            {legacyErr && <p className="error" role="alert">{legacyErr}</p>}
            <ul className="legacy-list">
              {c.accounts.legacy.map((l) => (
                <li key={l.id}>
                  <PlayerAvatar />
                  <span className="col account-copy">
                    <strong>{l.name}</strong>
                    <span className="uuid" title={l.uuid}>{shortUuid(l.uuid)}</span>
                  </span>
                  <button
                    type="button"
                    className="solid small with-icon"
                    onClick={() => void moveLegacy(l)}
                    disabled={legacyBusy !== null || addBusy}
                  >
                    <AnyIcon name={legacyBusy === l.id ? "reset" : "user"} size={14} className={legacyBusy === l.id ? "spin" : undefined} />
                    {legacyBusy === l.id ? "Waiting for Google…" : "Move with Google"}
                  </button>
                  {legacyBusy === l.id && (
                    <button type="button" className="ghost small" onClick={() => void cancelPendingGoogle()}>
                      Cancel sign-in
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {hasAccounts && (
        <ul className="account-rows">
          {accounts.map((a) => {
            const on = a.id === c.accounts.active;
            const signedIn = a.signedIn;
            const mcNameFor = a.kind === "mono" ? (a.minecraftName || a.name) : a.name;
            return (
              <li key={a.id} className={on ? "on" : ""}>
                <button
                  className="account-select"
                  onClick={() => selectAccount(a)}
                  aria-pressed={on}
                  title={signedIn && on ? undefined : "Continue with Google to sign in to this account"}
                >
                  <AccountAvatar account={a} size="large" />
                  <span className="col account-copy">
                    <span className="account-name">
                      <strong title="Permanent Mono username">{a.name}</strong>
                      {on && <span className="tag inv">Active</span>}
                      {signedIn ? (
                        <span className="tag signed-tag"><AnyIcon name="check" size={11} />Signed in</span>
                      ) : (
                        <span className="tag lock-tag"><AnyIcon name="lock" size={11} />Signed out</span>
                      )}
                    </span>
                    <span className="account-minecraft">
                      <span className="muted tiny">Minecraft</span>
                      <strong>{mcNameFor}</strong>
                      {a.kind === "mono" && (
                        <span className="muted tiny account-fixed"><AnyIcon name="lock" size={10} />Mono username is permanent</span>
                      )}
                    </span>
                    <span className="uuid" title={a.uuid}>{shortUuid(a.uuid)}</span>
                  </span>
                </button>
                <div className="account-actions">
                  {a.kind === "mono" && (
                    <button
                      className="icon-btn"
                      onClick={() => openSkinEditor(a)}
                      aria-label={`Change skin for ${a.name}`}
                      title="Change skin"
                    >
                      <Icon name="shirt" size={16} />
                    </button>
                  )}
                  {a.kind === "mono" && (
                    <button
                      className="icon-btn"
                      onClick={() => openMcEdit(a)}
                      aria-label={signedIn
                        ? `Change Minecraft player name for ${a.name}`
                        : `Sign in to ${a.name} to change its Minecraft player name`}
                      title={signedIn
                        ? "Change Minecraft player name"
                        : "Sign in with Google to change this Minecraft player name"}
                    >
                      <Icon name="edit" size={15} />
                    </button>
                  )}
                  {signedIn && (
                    <button className="icon-btn" onClick={() => void signOutAccount(a)} aria-label={`Sign out ${a.name} on this PC`} title="Sign out on this PC">
                      <AnyIcon name="lock" size={16} />
                    </button>
                  )}
                  <button className="icon-btn" onClick={() => void copy(a.uuid)} aria-label={`Copy Minecraft UUID for ${a.name}`} title="Copy Minecraft UUID">
                    <Icon name="copy" size={15} />
                  </button>
                  <button className="icon-btn danger-hover" onClick={() => setRemoveTarget(a)} aria-label={`Remove ${a.name} from this PC`} title="Remove from this PC">
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {activeAccount && (
        <p className="muted tiny accounts-foot">
          Launching as <strong>{activeAccount.minecraftName}</strong> · Mono Account <strong>{activeAccount.name}</strong>
          {activeAccount.signedIn ? " · signed in on this PC" : " · signed out — continue with Google when you launch or select it"}.
        </p>
      )}

      <ConfirmModal
        open={Boolean(removeTarget)}
        onClose={() => !removing && setRemoveTarget(null)}
        onConfirm={() => void remove()}
        busy={removing}
        danger
        confirmLabel="Remove from this PC"
        title="Remove account from this PC?"
      >
        Remove <strong>{removeTarget?.name}</strong> from this PC? The hosted Mono Account still exists in the account service and can be signed into with Google again on any PC. Worlds and instances on this computer are left untouched.
      </ConfirmModal>

      <Modal
        open={Boolean(signInTarget)}
        onClose={() => { if (!signInBusy) setSignInTarget(null); }}
        title={signInTitle}
        sub={signInSub}
        size="sm"
        footer={
          <>
            <button
              className="ghost"
              onClick={() => { if (signInBusy) void cancelPendingGoogle(); else setSignInTarget(null); }}
            >
              {signInBusy ? "Cancel sign-in" : "Cancel"}
            </button>
            <button
              className="solid with-icon"
              type="button"
              onClick={() => void signInWithGoogle()}
              disabled={signInBusy}
            >
              <AnyIcon name={signInBusy ? "reset" : "user"} size={15} className={signInBusy ? "spin" : undefined} />
              {signInBusy ? "Waiting for Google…" : "Continue with Google"}
            </button>
          </>
        }
      >
        {liveSignInTarget && (
          <div className="form-stack">
            <div className="account-auth-id">
              <span className="setting-icon"><AnyIcon name="lock" size={17} /></span>
              <div className="col">
                <strong>{liveSignInTarget.name}</strong>
                <span className="muted tiny">
                  {liveSignInTarget.kind === "mono" ? "Hosted Mono Account" : "Microsoft account"}
                  {liveSignInTarget.signedIn ? " · signed in on this PC" : " · signed out"}
                  {liveSignInTarget.kind === "mono" ? ` · Minecraft player ${liveSignInTarget.minecraftName}` : ""}
                </span>
              </div>
            </div>
            <p className="muted small-text">
              Google opens in your browser. Mono keeps the session only in memory for this run. Use the Google account linked to <strong>{liveSignInTarget.name}</strong>.
            </p>
            {signInErr && <p className="error" role="alert">{signInErr}</p>}
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(mcTarget)}
        onClose={() => { if (!mcBusy) setMcTarget(null); }}
        title="Minecraft player name"
        sub={liveMcTarget ? `Mono Account ${liveMcTarget.name}` : ""}
        size="sm"
        footer={
          <>
            <button className="ghost" onClick={() => setMcTarget(null)} disabled={mcBusy}>Cancel</button>
            <button
              className="solid with-icon"
              type="button"
              onClick={() => void saveMcName()}
              disabled={mcBusy || !liveMcTarget || mcName.trim() === "" || mcName.trim() === liveMcTarget.minecraftName}
            >
              <Icon name={mcBusy ? "reset" : "check"} size={15} className={mcBusy ? "spin" : undefined} />
              {mcBusy ? "Saving…" : "Save Minecraft name"}
            </button>
          </>
        }
      >
        {liveMcTarget && (
          <form className="form-stack" onSubmit={(e) => void saveMcName(e)}>
            <div className="account-auth-id">
              <span className="setting-icon"><AnyIcon name="lock" size={17} /></span>
              <div className="col">
                <strong>{liveMcTarget.name}</strong>
                <span className="muted tiny">Mono username · permanent and cannot be changed</span>
              </div>
            </div>
            <label className="field">
              Minecraft player name
              <input
                value={mcName}
                onChange={(e) => { setMcName(e.target.value); setMcErr(""); }}
                placeholder="3–16 letters, digits or underscores"
                maxLength={16}
                minLength={3}
                pattern="[A-Za-z0-9_]{3,16}"
                spellCheck={false}
                autoComplete="off"
                disabled={mcBusy}
              />
            </label>
            <p className="muted tiny">
              This is the player name Minecraft launches with. It cannot match another Mono user's username or Minecraft name. Changing it also changes your offline player UUID, so existing world data tied to the old UUID may not follow automatically.
            </p>
            {mcErr && <p className="error" role="alert">{mcErr}</p>}
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(skinDraft)}
        onClose={() => { if (skinDraft && !skinDraft.busy && !skinRemoving) setSkinDraft(null); }}
        title="Minecraft skin"
        sub={liveSkinTarget ? `${liveSkinTarget.name} · ${liveSkinTarget.minecraftName}` : ""}
        size="md"
        footer={
          liveSkinTarget ? (
            <>
              {liveSkinTarget.hasSkin && (
                <button
                  type="button"
                  className="ghost danger-hover"
                  onClick={() => void removeSkin()}
                  disabled={Boolean(skinDraft?.busy) || skinRemoving || !liveSkinTarget.signedIn}
                >
                  {skinRemoving ? "Removing…" : "Remove skin"}
                </button>
              )}
              <span className="grow" />
              <button className="ghost" onClick={() => setSkinDraft(null)} disabled={Boolean(skinDraft?.busy) || skinRemoving}>
                Cancel
              </button>
              {!liveSkinTarget.signedIn ? (
                <button
                  type="button"
                  className="solid with-icon"
                  onClick={() => {
                    setSkinDraft(null);
                    openSignIn(liveSkinTarget);
                  }}
                >
                  <AnyIcon name="user" size={15} />Sign in with Google
                </button>
              ) : (
                <button
                  type="button"
                  className="solid with-icon"
                  onClick={() => void saveSkin()}
                  disabled={Boolean(skinDraft?.busy) || skinDraft?.loading || !skinDraft?.data || !skinDirty}
                >
                  <Icon name={skinDraft?.busy ? "reset" : "check"} size={15} className={skinDraft?.busy ? "spin" : undefined} />
                  {skinDraft?.busy ? "Saving…" : "Save skin"}
                </button>
              )}
            </>
          ) : null
        }
      >
        {skinDraft && liveSkinTarget && (
          <div className="skin-editor">
            <div className="skin-stage">
              <div className="skin-stage-art" aria-hidden="true" />
              {skinDraft.loading ? (
                <span className="muted small-text">Loading skin…</span>
              ) : skinDraft.data ? (
                <SkinPreview data={skinDraft.data} model={skinDraft.model} view={skinDraft.view} height={228} />
              ) : (
                <div className="skin-default">
                  <PlayerAvatar size="large" />
                  <span className="muted tiny">Default Steve skin</span>
                </div>
              )}
              <div className="skin-stage-controls">
                <Segmented
                  label="Skin view"
                  value={skinDraft.view}
                  onChange={(view) => setSkinDraft((d) => (d ? { ...d, view } : d))}
                  options={[{ value: "front", label: "Front" }, { value: "back", label: "Back" }]}
                />
              </div>
            </div>

            <div className="skin-controls">
              <div className="skin-control-row">
                <div className="col">
                  <strong>Skin file</strong>
                  <span className="muted tiny">Standard 64x64 PNG, up to 128 KB.</span>
                </div>
                <input
                  ref={skinFileRef}
                  type="file"
                  accept="image/png,.png"
                  className="sr"
                  onChange={(e) => void pickSkinFile(e)}
                  disabled={!liveSkinTarget.signedIn || skinDraft.busy}
                />
                <button
                  type="button"
                  className="soft with-icon"
                  onClick={() => skinFileRef.current?.click()}
                  disabled={!liveSkinTarget.signedIn || skinDraft.busy}
                >
                  <AnyIcon name="upload" size={15} />Choose PNG
                </button>
              </div>

              <div className="skin-control-row">
                <div className="col">
                  <strong>Body model</strong>
                  <span className="muted tiny">Slim uses narrower 3-pixel arms.</span>
                </div>
                <Segmented
                  label="Skin model"
                  value={skinDraft.model === "slim" ? "slim" : "classic"}
                  onChange={(model) => setSkinDraft((d) => (d ? { ...d, model, error: "" } : d))}
                  options={[{ value: "classic", label: "Classic" }, { value: "slim", label: "Slim" }]}
                />
              </div>

              {!liveSkinTarget.signedIn && (
                <p className="muted tiny">
                  Sign in with Google to upload or change the skin for {liveSkinTarget.name}. Saved skins still launch in-game after signing in again.
                </p>
              )}
              {skinDraft.error && <p className="error" role="alert">{skinDraft.error}</p>}
              <p className="muted tiny">
                Saved skins become visible to other Mono players in-game and on your friends list. Removing a skin returns you to the default Minecraft skin.
              </p>
            </div>
          </div>
        )}
      </Modal>
    </section>
  );
}
