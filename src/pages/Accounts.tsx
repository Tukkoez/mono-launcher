import { useState } from "react";
import { api, type Account, type AccountStore } from "../lib/api";
import type { Ctx } from "../lib/ctx";
import { errorText, shortUuid } from "../lib/format";
import { ConfirmModal, Modal } from "../components/Modal";
import { AnyIcon } from "../components/icons-extra";
import { PlayerAvatar } from "../components/PlayerAvatar";
import { useToast } from "../components/Toasts";
import { EmptyState, Icon, PageHeader } from "../components/ui";

type AuthMode = "activate" | "remove" | "change";
interface AuthState { mode: AuthMode; account: Account }

export function Accounts({ c }: { c: Ctx }) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [adding, setAdding] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<Account | null>(null);
  const [removing, setRemoving] = useState(false);
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [authPass, setAuthPass] = useState("");
  const [newPass, setNewPass] = useState("");
  const [newPass2, setNewPass2] = useState("");
  const [authErr, setAuthErr] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  const run = async (fn: () => Promise<AccountStore>, success?: string) => {
    try {
      c.setAccounts(await fn());
      if (success) toast(success, "success");
      return true;
    } catch (e) {
      toast(errorText(e), "error");
      return false;
    }
  };

  const add = async () => {
    if (!name.trim() || adding) return;
    if (password !== confirm) {
      toast("Passwords don't match.", "error");
      return;
    }
    if (password && password.length < 4) {
      toast("Mono Account passwords need at least 4 characters.", "error");
      return;
    }
    setAdding(true);
    const ok = await run(
      () => api.addOffline(name.trim(), password || undefined),
      `Added ${name.trim()}`,
    );
    if (ok) {
      setName("");
      setPassword("");
      setConfirm("");
    }
    setAdding(false);
  };

  const openAuth = (mode: AuthMode, account: Account) => {
    setAuthPass("");
    setNewPass("");
    setNewPass2("");
    setAuthErr("");
    setAuth({ mode, account });
  };

  const selectAccount = (a: Account) => {
    if (a.id === c.accounts.active) return;
    if (a.hasPassword) openAuth("activate", a);
    else run(() => api.setActive(a.id), `${a.name} is now active`);
  };

  const remove = async () => {
    if (!removeTarget) return;
    const target = removeTarget;
    if (target.hasPassword) {
      setRemoveTarget(null);
      openAuth("remove", target);
      return;
    }
    setRemoving(true);
    if (await run(() => api.removeAccount(target.id), `Removed ${target.name}`)) setRemoveTarget(null);
    setRemoving(false);
  };

  const submitAuth = async () => {
    if (!auth || authBusy) return;
    setAuthErr("");
    if (auth.mode === "change") {
      if (newPass !== newPass2) {
        setAuthErr("New passwords don't match.");
        return;
      }
      if (newPass && newPass.length < 4) {
        setAuthErr("The new password needs at least 4 characters.");
        return;
      }
      if (auth.account.hasPassword && !authPass) {
        setAuthErr("Enter your current password first.");
        return;
      }
    } else if (auth.account.hasPassword && !authPass) {
      setAuthErr("Enter your Mono Account password.");
      return;
    }

    setAuthBusy(true);
    try {
      if (auth.mode === "activate") {
        const store = await api.setActive(auth.account.id, authPass);
        c.setAccounts(store);
        toast(`${auth.account.name} is now active`, "success");
      } else if (auth.mode === "remove") {
        const store = await api.removeAccount(auth.account.id, authPass);
        c.setAccounts(store);
        toast(`Removed ${auth.account.name}`, "success");
      } else {
        const store = await api.changePassword(
          auth.account.id,
          auth.account.hasPassword ? authPass : undefined,
          newPass || undefined,
        );
        c.setAccounts(store);
        toast(newPass ? `Password updated for ${auth.account.name}` : `Password removed from ${auth.account.name}`, "success");
      }
      setAuth(null);
    } catch (e) {
      setAuthErr(errorText(e));
    } finally {
      setAuthBusy(false);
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

  const authTitle = !auth
    ? ""
    : auth.mode === "activate"
      ? `Unlock ${auth.account.name}`
      : auth.mode === "remove"
        ? `Remove ${auth.account.name}`
        : `Password for ${auth.account.name}`;
  const authSub = !auth
    ? ""
    : auth.mode === "activate"
      ? "Enter this Mono Account's password to make it active."
      : auth.mode === "remove"
        ? "Confirm this Mono Account's password before removing it."
        : auth.account.hasPassword
          ? "Change the password, or leave the new password empty to remove protection."
          : "Add a password to protect this Mono Account on this PC.";
  const authSubmitDisabled = authBusy
    || (auth?.mode === "change" && !auth.account.hasPassword && !newPass);

  return (
    <section>
      <PageHeader
        kicker="Profiles"
        title="Accounts"
        sub="Mono Accounts are local player profiles for playing without a Microsoft login. Lock any profile with a password; the active account is used for skins, capes and launching."
        actions={<span className="tag">{c.accounts.accounts.length} {c.accounts.accounts.length === 1 ? "account" : "accounts"}</span>}
      />

      <div className="accounts-layout">
        <form className="panel account-add" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <div className="panel-head">
            <div>
              <h2>Create a Mono Account</h2>
              <p className="muted small-text">Pick a player name, then add an optional password to lock this profile on this PC. Mono generates your player UUID from the name, just like vanilla offline mode.</p>
            </div>
            <span className="tag tinted"><span className="tag-dot" />Local &amp; private</span>
          </div>
          <div className="account-preview">
            <PlayerAvatar size="large" placeholder="none" />
            <div className="col">
              <span className="tiny muted">Account preview</span>
              <strong>{name.trim() || "Player name"}</strong>
              <span className="tiny muted">
                1–16 letters, digits or underscores{password ? " · password protected" : ""}
              </span>
            </div>
          </div>
          <label className="field">Player name
            <input value={name} maxLength={16} placeholder="Steve" onChange={(e) => setName(e.target.value)} autoComplete="off" spellCheck={false} />
          </label>
          <div className="two account-passwords">
            <label className="field">Password <span className="optional">optional</span>
              <input
                type="password"
                value={password}
                maxLength={128}
                placeholder="4+ characters"
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
              />
            </label>
            <label className="field">Confirm password
              <input
                type="password"
                value={confirm}
                maxLength={128}
                placeholder="Repeat password"
                onChange={(e) => setConfirm(e.target.value)}
                autoComplete="new-password"
              />
            </label>
          </div>
          <button className="solid wide with-icon" disabled={adding || !name.trim()}>
            <Icon name="plus" size={16} />{adding ? "Creating…" : "Create Mono Account"}
          </button>
        </form>

        <div className="panel ms-panel">
          <div className="panel-head">
            <div>
              <h2>Microsoft sign-in</h2>
              <p className="muted small-text">Online profiles, real skins and multiplayer access.</p>
            </div>
            <span className="ms-mark">MS</span>
          </div>
          <ul className="ms-features">
            <li><Icon name="user" size={14} />Online UUID</li>
            <li><Icon name="shirt" size={14} />Real skin</li>
            <li><Icon name="layers" size={14} />Realms access</li>
            <li><Icon name="sparkles" size={14} />Multiplayer</li>
          </ul>
          <button disabled className="with-icon"><Icon name="clock" size={16} />Coming in a later update</button>
        </div>
      </div>

      <div className="section-head accounts-head">
        <div>
          <h2>Your accounts</h2>
          <p className="muted small-text">Click an account to make it active. Protected accounts ask for their password when switching, removing or launching.</p>
        </div>
      </div>

      {c.accounts.accounts.length === 0 ? (
        <EmptyState icon="user" title="No accounts yet">
          Create a Mono Account above to start syncing skins and capes.
        </EmptyState>
      ) : (
        <ul className="account-rows">
          {c.accounts.accounts.map((a) => {
            const on = a.id === c.accounts.active;
            return (
              <li key={a.id} className={on ? "on" : ""}>
                <button className="account-select" onClick={() => selectAccount(a)} aria-pressed={on}>
                  <PlayerAvatar src={c.skinHeads[a.uuid]} />
                  <span className="col account-copy">
                    <span className="account-name">
                      <strong>{a.name}</strong>
                      {on && <span className="tag inv">Active</span>}
                      <span className="tag">{a.kind === "offline" ? "Mono Account" : "Microsoft"}</span>
                      {a.hasPassword && <span className="tag lock-tag"><AnyIcon name="lock" size={11} />Password</span>}
                    </span>
                    <span className="uuid" title={a.uuid}>{shortUuid(a.uuid)}</span>
                  </span>
                </button>
                <div className="account-actions">
                  {a.kind === "offline" && (
                    <button className="icon-btn" onClick={() => openAuth("change", a)} aria-label={`Change password for ${a.name}`} title={a.hasPassword ? "Change password" : "Set password"}>
                      <AnyIcon name="key" size={16} />
                    </button>
                  )}
                  <button className="icon-btn" onClick={() => copy(a.uuid)} aria-label={`Copy UUID for ${a.name}`} title="Copy UUID">
                    <Icon name="copy" size={15} />
                  </button>
                  <button className="icon-btn danger-hover" onClick={() => setRemoveTarget(a)} aria-label={`Remove ${a.name}`} title="Remove">
                    <Icon name="trash" size={15} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmModal
        open={Boolean(removeTarget)}
        onClose={() => !removing && setRemoveTarget(null)}
        onConfirm={remove}
        busy={removing}
        danger
        confirmLabel="Remove account"
        title="Remove account?"
      >
        Remove <strong>{removeTarget?.name}</strong> from this launcher? Skin files already applied to instances are left untouched.
      </ConfirmModal>

      <Modal
        open={Boolean(auth)}
        onClose={() => { if (!authBusy) setAuth(null); }}
        title={authTitle}
        sub={authSub}
        size="sm"
        footer={
          <>
            <button className="ghost" onClick={() => setAuth(null)} disabled={authBusy}>Cancel</button>
            <button
              className={auth?.mode === "remove" ? "solid danger" : "solid"}
              type="submit"
              form="account-auth-form"
              disabled={authSubmitDisabled}
            >
              {authBusy
                ? "Working…"
                : auth?.mode === "activate"
                  ? "Unlock & switch"
                  : auth?.mode === "remove"
                    ? "Remove account"
                    : auth?.account.hasPassword && !newPass
                      ? "Remove password"
                      : "Save password"}
            </button>
          </>
        }
      >
        {auth && (
          <form id="account-auth-form" className="form-stack" onSubmit={(e) => { e.preventDefault(); submitAuth(); }}>
            <div className="account-auth-id">
              <span className="setting-icon"><AnyIcon name="lock" size={17} /></span>
              <div className="col">
                <strong>{auth.account.name}</strong>
                <span className="muted tiny">
                  {auth.account.hasPassword ? "Password protected Mono Account" : "No password set yet"}
                </span>
              </div>
            </div>

            {auth.mode === "change" ? (
              <>
                {auth.account.hasPassword && (
                  <label className="field">Current password
                    <input
                      autoFocus
                      type="password"
                      value={authPass}
                      onChange={(e) => { setAuthPass(e.target.value); setAuthErr(""); }}
                      autoComplete="current-password"
                    />
                  </label>
                )}
                <label className="field">New password
                  <input
                    autoFocus={!auth.account.hasPassword}
                    type="password"
                    value={newPass}
                    maxLength={128}
                    placeholder={auth.account.hasPassword ? "Leave empty to remove protection" : "4+ characters"}
                    onChange={(e) => { setNewPass(e.target.value); setAuthErr(""); }}
                    autoComplete="new-password"
                  />
                </label>
                <label className="field">Confirm new password
                  <input
                    type="password"
                    value={newPass2}
                    maxLength={128}
                    placeholder="Repeat new password"
                    onChange={(e) => { setNewPass2(e.target.value); setAuthErr(""); }}
                    autoComplete="new-password"
                  />
                </label>
              </>
            ) : (
              <label className="field">Mono Account password
                <input
                  autoFocus
                  type="password"
                  value={authPass}
                  onChange={(e) => { setAuthPass(e.target.value); setAuthErr(""); }}
                  autoComplete="current-password"
                />
              </label>
            )}
            {authErr && <p className="error" role="alert">{authErr}</p>}
          </form>
        )}
      </Modal>
    </section>
  );
}
