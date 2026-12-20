import { useState, type FormEvent } from "react";
import { api, type Account, type LegacyAccount } from "../lib/api";
import type { Ctx } from "../lib/ctx";
import { errorText, shortUuid } from "../lib/format";
import { USERNAME_RE } from "../lib/mono";
import { ConfirmModal, Modal } from "../components/Modal";
import { AnyIcon } from "../components/icons-extra";
import { PlayerAvatar } from "../components/PlayerAvatar";
import { useToast } from "../components/Toasts";
import { EmptyState, Icon, PageHeader } from "../components/ui";

const isCancelled = (message: string) => /cancelled/i.test(message);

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

  const accounts = c.accounts.accounts;
  const hasAccounts = accounts.length > 0;
  const activeAccount = accounts.find((a) => a.id === c.accounts.active);
  // Keep modals on the latest saved copy of an account after background refreshes.
  const liveSignInTarget = signInTarget
    ? accounts.find((a) => a.id === signInTarget.id) ?? signInTarget
    : null;
  const liveMcTarget = mcTarget ? accounts.find((a) => a.id === mcTarget.id) ?? mcTarget : null;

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
      // Reflect whatever the backend actually saved, even after a failed or
      // cancelled browser sign-in, so the launcher never stays stuck.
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

  const signInTitle = !liveSignInTarget
    ? ""
    : liveSignInTarget.id === c.accounts.active
      ? `Sign in to ${liveSignInTarget.name}`
      : `Switch to ${liveSignInTarget.name}`;
  const signInSub = !liveSignInTarget
    ? ""
    : "Mono Accounts use Google sign-in only. Continue with Google using the Google account for this Mono username.";

  return (
    <section>
      <PageHeader
        kicker="Profiles"
        title="Accounts"
        sub="A Mono Account is your hosted identity: a permanent Mono username for friends and a separate, editable Minecraft player name for in-game play."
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
        <div className="accounts-layout">
          <form className="panel account-add" onSubmit={(e) => { e.preventDefault(); void addAccount(); }}>
            <div className="panel-head">
              <div>
                <h2>Continue with Google</h2>
                <p className="muted small-text">
                  No Mono password to create or remember. Your first Google sign-in creates your Mono Account; later sign-ins restore your permanent Mono username, Minecraft player name, friends and messages.
                </p>
              </div>
              <span className="tag tinted"><span className="tag-dot" />Hosted</span>
            </div>

            <div className="account-preview">
              <PlayerAvatar size="large" />
              <div className="col">
                <span className="tiny muted">How it works</span>
                <strong>Google → Mono Account + Minecraft player</strong>
                <span className="tiny muted">
                  Google opens in your browser, then Mono saves one permanent Mono username and a separate Minecraft name you can edit in Accounts.
                </span>
              </div>
            </div>

            <p className="muted tiny account-safety-note">
              <AnyIcon name="shield" size={12} /> Mono never sees your Google password. Google confirms who you are, then the backend links your Google account ID to one Mono username and player profile. Mono usernames are fixed and cannot be renamed later.
            </p>

            <button
              type="submit"
              className="solid wide with-icon google-btn"
              disabled={addBusy || signInBusy || Boolean(legacyBusy)}
            >
              <AnyIcon name={addBusy ? "reset" : "user"} size={16} className={addBusy ? "spin" : undefined} />
              {addBusy ? "Waiting for Google sign-in…" : "Continue with Google"}
            </button>
            {addBusy && (
              <button
                type="button"
                className="ghost wide"
                onClick={() => void cancelPendingGoogle()}
              >
                Cancel sign-in
              </button>
            )}
            {addErr && <p className="error" role="alert">{addErr}</p>}
            <p className="muted tiny account-google-note">
              Google opens in your browser and returns to Mono on this PC. Your Google account ID and email address are used to create or match your Mono Account. Session tokens stay in memory and are never written to disk, so continue with Google again after closing Mono.
            </p>
          </form>

          <div className="panel ms-panel">
            <div className="panel-head">
              <div>
                <h2>Why hosted Mono Accounts?</h2>
                <p className="muted small-text">One Google sign-in for every PC and every Minecraft setup.</p>
              </div>
              <span className="ms-mark">M</span>
            </div>
            <ul className="ms-features">
              <li><AnyIcon name="user" size={14} />Google-only sign-in</li>
              <li><AnyIcon name="lock" size={14} />Permanent Mono username</li>
              <li><AnyIcon name="edit" size={14} />Editable Minecraft name</li>
              <li><AnyIcon name="globe" size={14} />Sign in anywhere</li>
              <li><AnyIcon name="users" size={14} />Friends &amp; messages sync</li>
              <li><AnyIcon name="globe" size={14} />Friend world hosting</li>
              <li><AnyIcon name="shield" size={14} />Bundled FriendsMod + MonoOptimise</li>
              <li><AnyIcon name="shield" size={14} />No passwords to remember</li>
            </ul>
            <p className="muted tiny ms-foot">
              Mono Accounts work without a Microsoft login, including on cracked/offline Minecraft. Your Mono username is derived from your Google email (3–16 letters, digits or underscores) and can never be changed; your Minecraft player name starts the same and can be changed in Accounts. Minecraft names cannot collide with another Mono user's username or Minecraft name.
            </p>
          </div>
        </div>
      )}

      {c.accounts.legacy.length > 0 && (
        <div className="notice warn-note legacy-panel">
          <span className="notice-icon"><Icon name="alert" size={18} /></span>
          <div className="col legacy-copy">
            <strong>Local profiles are retired — move them to hosted Mono Accounts</strong>
            <p>
              v0.3 replaces local profiles with hosted Mono Accounts. Your old local profiles are listed here for reference and can no longer launch the game. Moving one continues with Google and asks the account service for the same permanent Mono username; its Minecraft player name can be changed later in Accounts.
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

      <div className="section-head accounts-head">
        <div>
          <h2>Your accounts</h2>
          <p className="muted small-text">
            Mono usernames are permanent and identify you to friends. Each account also has a separate Minecraft player name, editable while signed in and unique across other Mono users' usernames and Minecraft names. Only a signed-in Mono Account can launch the game.
          </p>
        </div>
      </div>

      {!hasAccounts ? (
        <EmptyState icon="user" title="No Mono Accounts yet">
          Continue with Google above to create or restore a hosted Mono Account and sync friends, messages and hosted worlds.
        </EmptyState>
      ) : (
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
                  <PlayerAvatar />
                  <span className="col account-copy">
                    <span className="account-name">
                      <strong title="Permanent Mono username">{a.name}</strong>
                      {on && <span className="tag inv">Active</span>}
                      <span className="tag">{a.kind === "mono" ? "Mono Account" : "Microsoft"}</span>
                      {signedIn ? (
                        <span className="tag lock-tag signed-tag"><AnyIcon name="check" size={11} />Signed in</span>
                      ) : (
                        <span className="tag lock-tag"><AnyIcon name="lock" size={11} />Signed out</span>
                      )}
                    </span>
                    <span className="account-minecraft">
                      <span className="muted tiny">Minecraft player</span>
                      <strong>{mcNameFor}</strong>
                      {a.kind === "mono" && (
                        <span className="tag fixed-tag" title="Mono usernames cannot be changed">
                          <AnyIcon name="lock" size={10} />Username fixed
                        </span>
                      )}
                    </span>
                    <span className="uuid" title={a.uuid}>{shortUuid(a.uuid)}</span>
                  </span>
                </button>
                <div className="account-actions">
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
          Active account: <strong>{activeAccount.name}</strong> (Mono username, permanent) · Minecraft player <strong>{activeAccount.minecraftName}</strong>{activeAccount.signedIn ? " · signed in on this PC" : " · signed out — continue with Google when you launch or select it"}.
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
              Google opens in your browser. Mono keeps the resulting session only in memory for this run — there is no password, and nothing is stored on this PC. Use the Google account linked to <strong>{liveSignInTarget.name}</strong>, or the one you want to link if this is an older saved profile.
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
              This is the player name Minecraft launches with. It is separate from your Mono username and cannot match another Mono user's username or Minecraft name. Changing it also changes your offline player UUID, so existing world data tied to the old UUID may not follow automatically.
            </p>
            {mcErr && <p className="error" role="alert">{mcErr}</p>}
          </form>
        )}
      </Modal>
    </section>
  );
}
