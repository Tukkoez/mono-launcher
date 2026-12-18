import { useRef, useState } from "react";
import { api, type Account, type AccountStore, type LegacyAccount } from "../lib/api";
import type { Ctx } from "../lib/ctx";
import { errorText, shortUuid } from "../lib/format";
import { USERNAME_RE } from "../lib/mono";
import { ConfirmModal, Modal } from "../components/Modal";
import { AnyIcon } from "../components/icons-extra";
import { PlayerAvatar } from "../components/PlayerAvatar";
import { useToast } from "../components/Toasts";
import { EmptyState, Icon, PageHeader, Segmented } from "../components/ui";

type AddMode = "create" | "login";
type AuthMode = "activate" | "change";
interface AuthState { mode: AuthMode; account: Account }

const MIN_PASSWORD = 6;

export function Accounts({ c }: { c: Ctx }) {
  const toast = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  const [mode, setMode] = useState<AddMode>("create");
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
  const [googleBusy, setGoogleBusy] = useState(false);

  const activeAccount = c.accounts.accounts.find((a) => a.id === c.accounts.active);

  const resetPasswords = () => {
    setPassword("");
    setConfirm("");
  };

  const switchMode = (next: AddMode) => {
    setMode(next);
    resetPasswords();
  };

  const submitAdd = async () => {
    if (adding) return;
    const username = name.trim();
    if (!USERNAME_RE.test(username)) {
      toast("Usernames must be 3–16 letters, digits or underscores.", "error");
      return;
    }
    if (mode === "create") {
      if ([...password].length < MIN_PASSWORD) {
        toast(`Mono Account passwords need at least ${MIN_PASSWORD} characters.`, "error");
        return;
      }
      if (password !== confirm) {
        toast("Passwords don't match.", "error");
        return;
      }
    } else if (!password) {
      toast("Enter your Mono Account password.", "error");
      return;
    }
    setAdding(true);
    try {
      const store = mode === "create"
        ? await api.registerAccount(username, password)
        : await api.loginAccount(username, password);
      c.setAccounts(store);
      toast(
        mode === "create" ? `Created hosted Mono Account ${username}` : `Signed in as ${username}`,
        "success",
      );
      setName("");
      resetPasswords();
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setAdding(false);
    }
  };

  const googleSignIn = async () => {
    if (googleBusy || adding) return;
    setGoogleBusy(true);
    try {
      const store = await api.googleSignIn();
      c.setAccounts(store);
      const who = store.accounts.find((a) => a.id === store.active)?.name;
      toast(who ? `Signed in with Google as ${who}` : "Signed in with Google", "success");
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setGoogleBusy(false);
    }
  };

  const moveLegacy = (legacy: LegacyAccount, next: AddMode) => {
    switchMode(next);
    setName(legacy.name);
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const openAuth = (nextMode: AuthMode, account: Account) => {
    setAuthPass("");
    setNewPass("");
    setNewPass2("");
    setAuthErr("");
    setAuth({ mode: nextMode, account });
  };

  const selectAccount = (a: Account) => {
    if (a.id === c.accounts.active && a.signedIn) return;
    openAuth("activate", a);
  };

  const lockAccount = async (a: Account) => {
    try {
      c.setAccounts(await api.logoutAccount(a.id));
      toast(`${a.name} locked on this PC`, "success");
    } catch (e) {
      toast(errorText(e), "error");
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

  const submitAuth = async () => {
    if (!auth || authBusy) return;
    setAuthErr("");
    if (auth.mode === "activate") {
      if (!authPass) {
        setAuthErr("Enter your Mono Account password.");
        return;
      }
    } else {
      if (!authPass) {
        setAuthErr("Enter your current password first.");
        return;
      }
      if ([...newPass].length < MIN_PASSWORD) {
        setAuthErr(`The new password needs at least ${MIN_PASSWORD} characters.`);
        return;
      }
      if (newPass !== newPass2) {
        setAuthErr("New passwords don't match.");
        return;
      }
      if (newPass === authPass) {
        setAuthErr("Pick a new password that is different from the current one.");
        return;
      }
    }

    setAuthBusy(true);
    try {
      if (auth.mode === "activate") {
        const store = await api.setActive(auth.account.id, authPass);
        c.setAccounts(store);
        toast(`${auth.account.name} unlocked and active`, "success");
      } else {
        const store = await api.changePassword(auth.account.id, authPass, newPass);
        c.setAccounts(store);
        toast(`Password updated for ${auth.account.name}`, "success");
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
      ? auth.account.id === c.accounts.active
        ? `Unlock ${auth.account.name}`
        : `Switch to ${auth.account.name}`
      : `Change password for ${auth.account.name}`;
  const authSub = !auth
    ? ""
    : auth.mode === "activate"
      ? "Enter this Mono Account's password. Mono verifies it with the hosted account service and keeps you signed in on this PC until the launcher closes."
      : `Confirm your current password, then choose a new one (${MIN_PASSWORD}+ characters). Changing it signs you out everywhere else.`;
  const authSubmitDisabled = authBusy
    || (auth?.mode === "change"
      ? !authPass || !newPass || !newPass2
      : !authPass);

  const creating = mode === "create";

  return (
    <section>
      <PageHeader
        kicker="Profiles"
        title="Accounts"
        sub="Mono Accounts are hosted player accounts backed by FriendsMod's account service. Create one with a username and password or Google, sign in on any PC, and keep your friends, messages and hosted worlds in sync."
        actions={<span className="tag">{c.accounts.accounts.length} {c.accounts.accounts.length === 1 ? "account" : "accounts"}</span>}
      />

      <div className="accounts-layout">
        <form ref={formRef} className="panel account-add" onSubmit={(e) => { e.preventDefault(); submitAdd(); }}>
          <div className="panel-head">
            <div>
              <h2>{creating ? "Create a Mono Account" : "Sign in to Mono Accounts"}</h2>
              <p className="muted small-text">
                {creating
                  ? `Pick a username and a password (${MIN_PASSWORD}+ characters). The account is created on the hosted account service and works on every PC.`
                  : "Already have a Mono Account? Enter your username and password. On a new PC this adds the account to Mono."}
              </p>
            </div>
            <span className="tag tinted"><span className="tag-dot" />Hosted</span>
          </div>

          <Segmented
            label="Mono Account action"
            value={mode}
            onChange={switchMode}
            options={[
              { value: "create", label: "Create account" },
              { value: "login", label: "Sign in" },
            ]}
          />

          {creating && (
            <div className="account-preview">
              <PlayerAvatar size="large" />
              <div className="col">
                <span className="tiny muted">Account preview</span>
                <strong>{name.trim() || "Player name"}</strong>
                <span className="tiny muted">
                  3–16 letters, digits or underscores · password required
                </span>
              </div>
            </div>
          )}

          <label className="field">Mono Account username
            <input
              value={name}
              maxLength={16}
              placeholder="Steve"
              onChange={(e) => setName(e.target.value)}
              autoComplete="username"
              spellCheck={false}
            />
          </label>

          {creating ? (
            <div className="two account-passwords">
              <label className="field">Password
                <input
                  type="password"
                  value={password}
                  maxLength={128}
                  placeholder={`${MIN_PASSWORD}+ characters`}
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
          ) : (
            <label className="field">Password
              <input
                type="password"
                value={password}
                maxLength={128}
                placeholder="Your Mono Account password"
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
            </label>
          )}

          <p className="muted tiny account-safety-note">
            <AnyIcon name="lock" size={12} /> Passwords are checked by the account service and hashed on the server. Mono never stores your password or session token on disk, so you sign in again after closing the launcher.
          </p>

          <button className="solid wide with-icon" disabled={adding || googleBusy || !name.trim() || !password}>
            <Icon name={creating ? "plus" : "arrowRight"} size={16} />
            {adding ? (creating ? "Creating account…" : "Signing in…") : (creating ? "Create Mono Account" : "Sign in")}
          </button>

          <div className="account-or" role="separator"><span>or</span></div>

          <button
            type="button"
            className="soft wide with-icon google-btn"
            onClick={googleSignIn}
            disabled={googleBusy || adding}
          >
            <AnyIcon name={googleBusy ? "reset" : "user"} size={16} className={googleBusy ? "spin" : undefined} />
            {googleBusy ? "Waiting for Google sign-in…" : creating ? "Create account with Google" : "Continue with Google"}
          </button>
          <p className="muted tiny account-google-note">
            Google opens in your browser and returns to Mono on this PC. Only your Google account ID and email address are used to create or match your Mono Account; your Google password never reaches Mono.
          </p>
        </form>

        <div className="panel ms-panel">
          <div className="panel-head">
            <div>
              <h2>Why hosted Mono Accounts?</h2>
              <p className="muted small-text">One account for every PC and every Minecraft setup.</p>
            </div>
            <span className="ms-mark">M</span>
          </div>
          <ul className="ms-features">
            <li><AnyIcon name="lock" size={14} />Password required</li>
            <li><AnyIcon name="user" size={14} />Google sign-in</li>
            <li><AnyIcon name="globe" size={14} />Sign in anywhere</li>
            <li><AnyIcon name="users" size={14} />Friends &amp; messages sync</li>
            <li><AnyIcon name="globe" size={14} />Friend world hosting</li>
            <li><AnyIcon name="shield" size={14} />Bundled FriendsMod + MonoOptimise</li>
          </ul>
          <p className="muted tiny ms-foot">
            Mono Accounts work without a Microsoft login, including on cracked/offline Minecraft. Passwords and session tokens are never stored on this PC; you unlock the account again after closing Mono.
          </p>
        </div>
      </div>

      {c.accounts.legacy.length > 0 && (
        <div className="notice warn-note legacy-panel">
          <span className="notice-icon"><Icon name="alert" size={18} /></span>
          <div className="col legacy-copy">
            <strong>Local profiles are retired — move them to hosted Mono Accounts</strong>
            <p>
              v0.3 replaces local profiles with hosted Mono Accounts that always require a password. Your old local profiles are listed here for reference and can no longer launch the game. Moving one registers (or signs in to) a hosted account with the same username and capitalization, keeping its player UUID and worlds.
            </p>
            <ul className="legacy-list">
              {c.accounts.legacy.map((l) => (
                <li key={l.id}>
                  <PlayerAvatar />
                  <span className="col account-copy">
                    <strong>{l.name}</strong>
                    <span className="uuid" title={l.uuid}>{shortUuid(l.uuid)}</span>
                  </span>
                  <button type="button" className="solid small with-icon" onClick={() => moveLegacy(l, "create")}>
                    <Icon name="plus" size={14} />Move to Mono Account
                  </button>
                  <button type="button" className="ghost small" onClick={() => moveLegacy(l, "login")}>
                    Sign in instead
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <div className="section-head accounts-head">
        <div>
          <h2>Your accounts</h2>
          <p className="muted small-text">Click a locked account to enter its password. Only a signed-in Mono Account can launch the game, and locking it forgets the session on this PC.</p>
        </div>
      </div>

      {c.accounts.accounts.length === 0 ? (
        <EmptyState icon="user" title="No Mono Accounts yet">
          Create a hosted Mono Account above or sign in on this PC to sync friends, messages and hosted worlds.
        </EmptyState>
      ) : (
        <ul className="account-rows">
          {c.accounts.accounts.map((a) => {
            const on = a.id === c.accounts.active;
            const signedIn = a.signedIn;
            return (
              <li key={a.id} className={on ? "on" : ""}>
                <button className="account-select" onClick={() => selectAccount(a)} aria-pressed={on}>
                  <PlayerAvatar />
                  <span className="col account-copy">
                    <span className="account-name">
                      <strong>{a.name}</strong>
                      {on && <span className="tag inv">Active</span>}
                      <span className="tag">{a.kind === "mono" ? "Mono Account" : "Microsoft"}</span>
                      {signedIn ? (
                        <span className="tag lock-tag signed-tag"><AnyIcon name="check" size={11} />Signed in</span>
                      ) : (
                        <span className="tag lock-tag"><AnyIcon name="lock" size={11} />Locked</span>
                      )}
                    </span>
                    <span className="uuid" title={a.uuid}>{shortUuid(a.uuid)}</span>
                  </span>
                </button>
                <div className="account-actions">
                  {a.kind === "mono" && (
                    <button className="icon-btn" onClick={() => openAuth("change", a)} aria-label={`Change password for ${a.name}`} title="Change password">
                      <AnyIcon name="key" size={16} />
                    </button>
                  )}
                  {signedIn && (
                    <button className="icon-btn" onClick={() => lockAccount(a)} aria-label={`Lock ${a.name} on this PC`} title="Lock on this PC">
                      <AnyIcon name="lock" size={16} />
                    </button>
                  )}
                  <button className="icon-btn" onClick={() => copy(a.uuid)} aria-label={`Copy UUID for ${a.name}`} title="Copy UUID">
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
          Active account: <strong>{activeAccount.name}</strong>{activeAccount.signedIn ? " · signed in on this PC" : " · locked — enter its password when you launch or select it"}.
        </p>
      )}

      <ConfirmModal
        open={Boolean(removeTarget)}
        onClose={() => !removing && setRemoveTarget(null)}
        onConfirm={remove}
        busy={removing}
        danger
        confirmLabel="Remove from this PC"
        title="Remove account from this PC?"
      >
        Remove <strong>{removeTarget?.name}</strong> from this PC? The hosted Mono Account still exists in the account service and can be signed into again on any PC. Worlds and instances on this computer are left untouched.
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
              className="solid"
              type="submit"
              form="account-auth-form"
              disabled={authSubmitDisabled}
            >
              {authBusy
                ? "Working…"
                : auth?.mode === "activate"
                  ? "Unlock & switch"
                  : "Update password"}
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
                  {auth.account.kind === "mono" ? "Hosted Mono Account" : "Microsoft account"}
                  {auth.account.signedIn ? " · signed in on this PC" : " · locked"}
                </span>
              </div>
            </div>

            {auth.mode === "change" ? (
              <>
                <label className="field">Current password
                  <input
                    autoFocus
                    type="password"
                    value={authPass}
                    onChange={(e) => { setAuthPass(e.target.value); setAuthErr(""); }}
                    autoComplete="current-password"
                  />
                </label>
                <label className="field">New password
                  <input
                    type="password"
                    value={newPass}
                    maxLength={128}
                    placeholder={`${MIN_PASSWORD}+ characters`}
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
                  maxLength={128}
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
