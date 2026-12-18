import { useState } from "react";
import { api, type Account, type LegacyAccount } from "../lib/api";
import type { Ctx } from "../lib/ctx";
import { errorText, shortUuid } from "../lib/format";
import { ConfirmModal, Modal } from "../components/Modal";
import { AnyIcon } from "../components/icons-extra";
import { PlayerAvatar } from "../components/PlayerAvatar";
import { useToast } from "../components/Toasts";
import { EmptyState, Icon, PageHeader } from "../components/ui";

export function Accounts({ c }: { c: Ctx }) {
  const toast = useToast();
  const [googleBusy, setGoogleBusy] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<Account | null>(null);
  const [removing, setRemoving] = useState(false);
  const [signInTarget, setSignInTarget] = useState<Account | null>(null);
  const [signInErr, setSignInErr] = useState("");
  const [signInBusy, setSignInBusy] = useState(false);
  const [legacyBusy, setLegacyBusy] = useState<string | null>(null);

  const activeAccount = c.accounts.accounts.find((a) => a.id === c.accounts.active);

  const googleSignIn = async () => {
    if (googleBusy || signInBusy || legacyBusy) return;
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
      setSignInErr(errorText(e));
    } finally {
      setSignInBusy(false);
    }
  };

  const moveLegacy = async (legacy: LegacyAccount) => {
    if (legacyBusy || googleBusy) return;
    setLegacyBusy(legacy.id);
    try {
      const store = await api.googleSignIn(legacy.name);
      c.setAccounts(store);
      toast(`Moved ${legacy.name} to a hosted Mono Account`, "success");
    } catch (e) {
      toast(errorText(e), "error");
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

  const signInTitle = !signInTarget
    ? ""
    : signInTarget.id === c.accounts.active
      ? `Sign in to ${signInTarget.name}`
      : `Switch to ${signInTarget.name}`;
  const signInSub = !signInTarget
    ? ""
    : "Mono Accounts use Google sign-in only. Continue with Google using the Google account for this Mono username.";

  return (
    <section>
      <PageHeader
        kicker="Profiles"
        title="Accounts"
        sub="Mono Accounts are hosted player accounts backed by FriendsMod's account service. Continue with Google to create your account on the first sign-in or restore it on any PC, and keep your friends, messages and hosted worlds in sync."
        actions={<span className="tag">{c.accounts.accounts.length} {c.accounts.accounts.length === 1 ? "account" : "accounts"}</span>}
      />

      <div className="accounts-layout">
        <form className="panel account-add" onSubmit={(e) => { e.preventDefault(); googleSignIn(); }}>
          <div className="panel-head">
            <div>
              <h2>Continue with Google</h2>
              <p className="muted small-text">
                No Mono password to create or remember. Your first Google sign-in creates your Mono Account; later sign-ins restore it with the same username, UUID, friends and messages.
              </p>
            </div>
            <span className="tag tinted"><span className="tag-dot" />Hosted</span>
          </div>

          <div className="account-preview">
            <PlayerAvatar size="large" />
            <div className="col">
              <span className="tiny muted">How it works</span>
              <strong>Google → Mono Account</strong>
              <span className="tiny muted">
                Google opens in your browser, then Mono receives a session for your account.
              </span>
            </div>
          </div>

          <p className="muted tiny account-safety-note">
            <AnyIcon name="shield" size={12} /> Mono never sees your Google password. Google confirms who you are, then the backend links your Google account ID to one Mono username and player UUID.
          </p>

          <button
            type="submit"
            className="solid wide with-icon google-btn"
            disabled={googleBusy || signInBusy || Boolean(legacyBusy)}
          >
            <AnyIcon name={googleBusy ? "reset" : "user"} size={16} className={googleBusy ? "spin" : undefined} />
            {googleBusy ? "Waiting for Google sign-in…" : "Continue with Google"}
          </button>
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
            <li><AnyIcon name="shield" size={14} />No passwords to remember</li>
            <li><AnyIcon name="globe" size={14} />Sign in anywhere</li>
            <li><AnyIcon name="users" size={14} />Friends &amp; messages sync</li>
            <li><AnyIcon name="globe" size={14} />Friend world hosting</li>
            <li><AnyIcon name="shield" size={14} />Bundled FriendsMod + MonoOptimise</li>
          </ul>
          <p className="muted tiny ms-foot">
            Mono Accounts work without a Microsoft login, including on cracked/offline Minecraft. Your Mono username is derived from your Google email (3–16 letters, digits or underscores), and moving a legacy profile keeps its exact name and UUID when available.
          </p>
        </div>
      </div>

      {c.accounts.legacy.length > 0 && (
        <div className="notice warn-note legacy-panel">
          <span className="notice-icon"><Icon name="alert" size={18} /></span>
          <div className="col legacy-copy">
            <strong>Local profiles are retired — move them to hosted Mono Accounts</strong>
            <p>
              v0.3 replaces local profiles with hosted Mono Accounts. Your old local profiles are listed here for reference and can no longer launch the game. Moving one continues with Google and asks the account service for the same username, keeping its player UUID and worlds when that username is available.
            </p>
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
                    onClick={() => moveLegacy(l)}
                    disabled={legacyBusy !== null || googleBusy}
                  >
                    <AnyIcon name={legacyBusy === l.id ? "reset" : "user"} size={14} className={legacyBusy === l.id ? "spin" : undefined} />
                    {legacyBusy === l.id ? "Waiting for Google…" : "Move with Google"}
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
          <p className="muted small-text">Continue with Google to sign in to a saved account. Only a signed-in Mono Account can launch the game, and signing out forgets the session on this PC.</p>
        </div>
      </div>

      {c.accounts.accounts.length === 0 ? (
        <EmptyState icon="user" title="No Mono Accounts yet">
          Continue with Google above to create or restore a hosted Mono Account and sync friends, messages and hosted worlds.
        </EmptyState>
      ) : (
        <ul className="account-rows">
          {c.accounts.accounts.map((a) => {
            const on = a.id === c.accounts.active;
            const signedIn = a.signedIn;
            return (
              <li key={a.id} className={on ? "on" : ""}>
                <button
                  className="account-select"
                  onClick={() => selectAccount(a)}
                  aria-pressed={on}
                  title={signedIn ? undefined : "Continue with Google to sign in to this account"}
                >
                  <PlayerAvatar />
                  <span className="col account-copy">
                    <span className="account-name">
                      <strong>{a.name}</strong>
                      {on && <span className="tag inv">Active</span>}
                      <span className="tag">{a.kind === "mono" ? "Mono Account" : "Microsoft"}</span>
                      {signedIn ? (
                        <span className="tag lock-tag signed-tag"><AnyIcon name="check" size={11} />Signed in</span>
                      ) : (
                        <span className="tag lock-tag"><AnyIcon name="lock" size={11} />Signed out</span>
                      )}
                    </span>
                    <span className="uuid" title={a.uuid}>{shortUuid(a.uuid)}</span>
                  </span>
                </button>
                <div className="account-actions">
                  {signedIn && (
                    <button className="icon-btn" onClick={() => signOutAccount(a)} aria-label={`Sign out ${a.name} on this PC`} title="Sign out on this PC">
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
          Active account: <strong>{activeAccount.name}</strong>{activeAccount.signedIn ? " · signed in on this PC" : " · signed out — continue with Google when you launch or select it"}.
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
            <button className="ghost" onClick={() => setSignInTarget(null)} disabled={signInBusy}>Cancel</button>
            <button
              className="solid with-icon"
              type="button"
              onClick={signInWithGoogle}
              disabled={signInBusy}
            >
              <AnyIcon name={signInBusy ? "reset" : "user"} size={15} className={signInBusy ? "spin" : undefined} />
              {signInBusy ? "Waiting for Google…" : "Continue with Google"}
            </button>
          </>
        }
      >
        {signInTarget && (
          <div className="form-stack">
            <div className="account-auth-id">
              <span className="setting-icon"><AnyIcon name="lock" size={17} /></span>
              <div className="col">
                <strong>{signInTarget.name}</strong>
                <span className="muted tiny">
                  {signInTarget.kind === "mono" ? "Hosted Mono Account" : "Microsoft account"}
                  {signInTarget.signedIn ? " · signed in on this PC" : " · signed out"}
                </span>
              </div>
            </div>
            <p className="muted small-text">
              Google opens in your browser. Mono keeps the resulting session only in memory for this run — there is no password, and nothing is stored on this PC. Use the Google account linked to <strong>{signInTarget.name}</strong>, or the one you want to link if this is an older saved profile.
            </p>
            {signInErr && <p className="error" role="alert">{signInErr}</p>}
          </div>
        )}
      </Modal>
    </section>
  );
}
