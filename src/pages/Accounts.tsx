import { useState } from "react";
import { api, type Account, type AccountStore } from "../lib/api";
import type { Ctx } from "../lib/ctx";
import { errorText, shortUuid } from "../lib/format";
import { ConfirmModal } from "../components/Modal";
import { PlayerAvatar } from "../components/PlayerAvatar";
import { useToast } from "../components/Toasts";
import { EmptyState, Icon, PageHeader } from "../components/ui";

export function Accounts({ c }: { c: Ctx }) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<Account | null>(null);
  const [removing, setRemoving] = useState(false);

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
    if (!name.trim()) return;
    setAdding(true);
    if (await run(() => api.addOffline(name.trim()), `Added ${name.trim()}`)) setName("");
    setAdding(false);
  };

  const remove = async () => {
    if (!removeTarget) return;
    setRemoving(true);
    if (await run(() => api.removeAccount(removeTarget.id), `Removed ${removeTarget.name}`)) setRemoveTarget(null);
    setRemoving(false);
  };

  const copy = async (uuid: string) => {
    try {
      await navigator.clipboard.writeText(uuid);
      toast("UUID copied to clipboard", "success");
    } catch {
      toast("Couldn't access the clipboard", "error");
    }
  };

  return (
    <section>
      <PageHeader
        kicker="Profiles"
        title="Accounts"
        sub="Mono Accounts are local player profiles for playing without a Microsoft login. The active account's name is used for skins, capes and launching."
        actions={<span className="tag">{c.accounts.accounts.length} {c.accounts.accounts.length === 1 ? "account" : "accounts"}</span>}
      />

      <div className="accounts-layout">
        <form className="panel account-add" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <div className="panel-head">
            <div>
              <h2>Create a Mono Account</h2>
              <p className="muted small-text">No password needed. Mono generates your player UUID from the name, just like vanilla offline mode.</p>
            </div>
            <span className="tag tinted"><span className="tag-dot" />Works now</span>
          </div>
          <div className="account-preview">
            <PlayerAvatar size="large" placeholder="none" />
            <div className="col">
              <span className="tiny muted">Account preview</span>
              <strong>{name.trim() || "Player name"}</strong>
              <span className="tiny muted">1–16 letters, digits or underscores</span>
            </div>
          </div>
          <label className="field">Player name
            <input value={name} maxLength={16} placeholder="Steve" onChange={(e) => setName(e.target.value)} autoComplete="off" spellCheck={false} />
          </label>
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
          <p className="muted small-text">Click an account to make it active.</p>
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
                <button className="account-select" onClick={() => run(() => api.setActive(a.id), `${a.name} is now active`)} aria-pressed={on}>
                  <PlayerAvatar src={c.skinHeads[a.uuid]} />
                  <span className="col account-copy">
                    <span className="account-name">
                      <strong>{a.name}</strong>
                      {on && <span className="tag inv">Active</span>}
                      <span className="tag">{a.kind === "offline" ? "Mono Account" : "Microsoft"}</span>
                    </span>
                    <span className="uuid" title={a.uuid}>{shortUuid(a.uuid)}</span>
                  </span>
                </button>
                <div className="account-actions">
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
    </section>
  );
}
