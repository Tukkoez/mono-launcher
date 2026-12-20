import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import type { Ctx } from "../lib/ctx";
import { errorText } from "../lib/format";
import { diagnose, lineLevel } from "../lib/game";
import { loaderName } from "../lib/palette";
import { supportsBundledMods, USERNAME_RE } from "../lib/mono";
import { Modal } from "./Modal";
import { AnyIcon } from "./icons-extra";
import { Icon } from "./ui";

const gb = (mb: number) => `${+(mb / 1024).toFixed(1)} GB`;
const SEGMENTS = 28;

export function LaunchDialog({ c, open, onClose }: { c: Ctx; open: boolean; onClose: () => void }) {
  const player = c.accounts.accounts.find((a) => a.id === c.accounts.active);
  const active = c.active;
  const ready = Boolean(active && player);
  const id = active?.id ?? "";
  const g = c.game;
  const running = Boolean(g.running[id]);
  const busy = Boolean(g.busy[id]);
  const progress = g.progress[id];
  const lines = g.logs[id] ?? [];
  const exit = g.exits[id];
  const consoleRef = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const [signingIn, setSigningIn] = useState(false);
  const [joinFriend, setJoinFriend] = useState("");
  const [launchErr, setLaunchErr] = useState<string | null>(null);
  const modSupported = supportsBundledMods(active);
  // Launching requires an active, signed-in hosted Mono Account. After an app
  // restart (or switching accounts) the account is signed out until you
  // continue with Google through the hosted FriendsMod account service.
  const locked = Boolean(player && !player.signedIn);
  const working = busy || signingIn;

  useEffect(() => {
    const el = consoleRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [lines.length, open]);

  useEffect(() => {
    if (!open) {
      setSigningIn(false);
      setJoinFriend("");
      setLaunchErr(null);
      return;
    }
    setJoinFriend(c.pendingJoinFriend ?? "");
  }, [open, c.pendingJoinFriend]);

  useEffect(() => {
    setSigningIn(false);
    setLaunchErr(null);
  }, [player?.id, active?.id, player?.signedIn]);

  const doLaunch = async () => {
    if (!active || !player || working) return;
    setLaunchErr(null);
    let friend: string | null = null;
    if (joinFriend.trim()) {
      if (!modSupported) {
        setLaunchErr("Joining a friend's world needs Minecraft 1.21.1 on Vanilla, Fabric or Quilt.");
        return;
      }
      const typed = joinFriend.trim();
      if (!USERNAME_RE.test(typed)) {
        setLaunchErr("Enter your friend's Mono username (3–16 letters, digits or underscores).");
        return;
      }
      const known = c.friends?.friends.find((f) => f.name.toLowerCase() === typed.toLowerCase());
      friend = known?.name ?? typed;
    }
    if (locked) {
      setSigningIn(true);
      try {
        const store = await api.googleSignIn(player.name);
        c.setAccounts(store);
        const signed = store.accounts.find((a) => a.id === store.active);
        if (!signed || signed.id !== player.id) {
          setLaunchErr(
            `Google signed in as ${signed?.name ?? "another account"}. Select ${player.name} in Accounts and continue with Google again to launch it.`,
          );
          return;
        }
      } catch (e) {
        setLaunchErr(errorText(e));
        await c.refreshAccounts();
        return;
      } finally {
        setSigningIn(false);
      }
    }
    const err = await g.launch(active, player, friend);
    if (err) {
      setLaunchErr(err);
      return;
    }
    if (friend) {
      setJoinFriend("");
      c.setPendingJoinFriend(null);
    }
  };

  const cancelSignIn = async () => {
    try {
      await api.cancelGoogleSignIn();
    } catch (e) {
      setLaunchErr(errorText(e));
    }
  };

  const go = (tab: "Accounts" | "Settings" | "Friends") => {
    onClose();
    c.navigate(tab);
  };

  const createInstance = () => {
    onClose();
    c.openCreateInstance();
  };

  const filled = progress ? Math.round((progress.done / Math.max(progress.total, 1)) * SEGMENTS) : running ? SEGMENTS : 0;
  const crashed = exit !== undefined && exit !== 0 && !running;
  const hint = crashed ? diagnose(lines.map((l) => l.line)) : null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Launch Minecraft"
      sub={active ? `${active.name} · Minecraft ${active.mcVersion} · ${loaderName(active.loader)}` : "Create an instance to start playing"}
      size="lg"
      footer={
        !active ? (
          <button className="solid with-icon" onClick={createInstance}><Icon name="plus" size={16} />Create an instance</button>
        ) : !player ? (
          <>
            <button className="ghost" onClick={onClose}>Close</button>
            <button className="solid with-icon" onClick={() => go("Accounts")}><Icon name="user" size={16} />Add an account</button>
          </>
        ) : (
          <>
            <button className="ghost" onClick={() => go("Settings")}>Instance settings</button>
            <button className="soft" onClick={onClose}>Close</button>
            {signingIn && (
              <button className="soft with-icon" onClick={() => void cancelSignIn()}>
                <Icon name="x" size={14} />Cancel sign-in
              </button>
            )}
            {running ? (
              <button className="solid danger with-icon" onClick={() => g.stop(id)}><AnyIcon name="stop" size={14} />Stop game</button>
            ) : (
              <button className="solid with-icon" disabled={working} onClick={() => void doLaunch()}>
                <AnyIcon name={signingIn ? "reset" : locked ? "user" : "play"} size={14} className={signingIn ? "spin" : undefined} />
                {signingIn ? "Waiting for Google…" : busy ? "Preparing…" : locked ? "Sign in with Google & launch" : "Launch game"}
              </button>
            )}
          </>
        )
      }
    >
      <div className="summary-grid">
        <div className="summary-cell"><span className="summary-label">Minecraft player</span><strong>{player?.minecraftName ?? "None"}</strong></div>
        <div className="summary-cell"><span className="summary-label">Mono Account</span><strong>{player?.name ?? "None"}</strong></div>
        <div className="summary-cell"><span className="summary-label">Version</span><strong className="mono">{active?.mcVersion ?? "—"}</strong></div>
        <div className="summary-cell"><span className="summary-label">Loader</span><strong>{active ? loaderName(active.loader) : "—"}</strong></div>
        <div className="summary-cell"><span className="summary-label">Memory</span><strong className="mono">{active ? gb(active.ramMb) : "—"}</strong></div>
        <div className="summary-cell"><span className="summary-label">Java</span><strong>{active?.javaPath ? "Custom" : "Automatic"}</strong></div>
      </div>

      {active && (
        <div className="launch-features">
          <span className={modSupported ? "tag feature-tag" : "tag warn-tag"}>
            <AnyIcon name="shield" size={12} />
            {modSupported ? "FriendsMod + MonoOptimise ready" : "Bundled mods not available here"}
          </span>
          {modSupported && (
            <span className="tag feature-tag"><AnyIcon name="bolt" size={12} />Optimizations included</span>
          )}
          {player?.signedIn && (
            <span className="tag lock-tag signed-tag"><AnyIcon name="check" size={11} />Mono Account signed in</span>
          )}
        </div>
      )}

      {active && player && (
        <div className="launch-account-state">
          <span className="setting-icon"><AnyIcon name="globe" size={17} /></span>
          <div className="col">
            <strong>{player.minecraftName} · Minecraft player</strong>
            <span className="muted tiny">
              Mono Account: {player.name} (permanent) · {player.signedIn
                ? "Signed in on this PC for this launcher session. Friends, messages and hosted worlds are in sync."
                : "Signed out — continue with Google to verify your Mono Account before launching. No password needed."}
            </span>
          </div>
        </div>
      )}

      {active && player && locked && (
        <div className="launch-signin">
          <div className="launch-signin-head">
            <span className="setting-icon"><AnyIcon name="lock" size={17} /></span>
            <div className="col">
              <strong>Sign in to {player.name} with Google</strong>
              <span className="muted tiny">Google opens in your browser. Mono verifies your permanent Mono username and launches Minecraft as {player.minecraftName}. The session stays only in memory for this run — nothing is stored on this PC.</span>
            </div>
          </div>
        </div>
      )}

      {signingIn && (
        <div className="notice launch-waiting" role="status">
          <span className="notice-icon"><AnyIcon name="reset" size={18} className="spin" /></span>
          <div className="col grow">
            <strong>Waiting for Google sign-in in your browser…</strong>
            <p>If you closed the browser or changed your mind, cancel sign-in and Mono will reset right away.</p>
          </div>
          <button type="button" className="soft small" onClick={() => void cancelSignIn()}>Cancel sign-in</button>
        </div>
      )}

      {launchErr && <p className="error launch-error" role="alert">{launchErr}</p>}

      {active && modSupported && (
        <div className="notice host-note">
          <span className="notice-icon"><AnyIcon name="globe" size={18} /></span>
          <div>
            <strong>FriendsMod and MonoOptimise load with this instance</strong>
            <p>
              FriendsMod connects to the account service with your signed-in session and has no in-game screen. Use{" "}
              <kbd>/friend list</kbd>, <kbd>/dm &lt;name&gt; &lt;message&gt;</kbd>, <kbd>/host</kbd> and{" "}
              <kbd>/joinf &lt;name&gt;</kbd> in Minecraft chat — or open{" "}
              <button type="button" className="link-btn" onClick={() => go("Friends")}>Friends</button>{" "}
              here for chat history, voice notes and world hosting. MonoOptimise adds <kbd>/mono boost</kbd> and{" "}
              <kbd>/mono restore</kbd>.
            </p>
          </div>
        </div>
      )}

      {active && !modSupported && (
        <div className="notice warn-note">
          <span className="notice-icon"><Icon name="info" size={18} /></span>
          <div>
            <strong>Bundled mods need Minecraft 1.21.1 on Vanilla, Fabric or Quilt</strong>
            <p>
              This instance ({loaderName(active.loader)} {active.mcVersion}) starts normally without FriendsMod and
              MonoOptimise. Hosted accounts and launcher messaging still work; in-game friends, chat, world hosting
              and Mono Boost presets stay disabled.
            </p>
          </div>
        </div>
      )}

      {active && modSupported && (
        <label className="field launch-join-friend">
          Join a friend's world after launch <span className="muted tiny">optional</span>
          <input
            value={joinFriend}
            onChange={(e) => { setJoinFriend(e.target.value); setLaunchErr(null); }}
            placeholder="Friend's Mono username"
            maxLength={16}
            spellCheck={false}
            autoComplete="off"
          />
        </label>
      )}

      {active && (
        <div className="launch-quick-links">
          <button type="button" className="ghost small with-icon" onClick={() => go("Friends")}>
            <AnyIcon name="users" size={14} />Friends, chat &amp; worlds
          </button>
          <button type="button" className="ghost small with-icon" onClick={() => go("Settings")}>
            <AnyIcon name="sliders" size={14} />Instance settings
          </button>
        </div>
      )}

      {ready && (
        <div className="launch-status">
          <div className="launch-status-head">
            <span className={running ? "status-pill ok" : busy ? "status-pill warn" : "status-pill"}>
              <span className="status-dot" />{running ? "Running" : busy ? (progress?.stage ?? "Preparing") : crashed ? "Stopped with errors" : "Ready"}
            </span>
            {busy && progress && progress.total > 1 && <span className="muted tiny mono">{progress.done} / {progress.total}</span>}
          </div>
          <div className="seg-progress" role="progressbar" aria-valuemin={0} aria-valuemax={SEGMENTS} aria-valuenow={filled}>
            {Array.from({ length: SEGMENTS }, (_, i) => <span key={i} className={i < filled ? "on" : ""} />)}
          </div>
          {!running && !busy && exit === undefined && (
            <p className="muted small-text">The first launch downloads the game, libraries and assets, and a Java runtime if you don't have one. Later launches start fast.</p>
          )}
        </div>
      )}

      {crashed && (
        <div className="notice crash">
          <span className="notice-icon"><Icon name="alert" size={18} /></span>
          <div>
            <strong>Minecraft closed unexpectedly{exit !== null && exit !== -1 ? ` (code ${exit})` : ""}</strong>
            <p>{hint ?? "Check the highlighted lines in the console below for the cause."}</p>
          </div>
        </div>
      )}

      {(active && player) && (
        <div className="console-wrap">
          <div className="console-head">
            <span className="with-icon"><AnyIcon name="terminal" size={15} />Console</span>
            <span className="grow" />
            <button className="ghost" onClick={() => navigator.clipboard?.writeText(lines.map((l) => l.line).join("\n"))} disabled={!lines.length}>Copy</button>
            <button className="ghost" onClick={() => g.clear(id)} disabled={!lines.length}>Clear</button>
          </div>
          <div
            className="console"
            ref={consoleRef}
            onScroll={(e) => {
              const el = e.currentTarget;
              stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
            }}
          >
            {lines.length === 0 ? (
              <span className="console-empty">Game output appears here once you launch.</span>
            ) : (
              lines.map((l) => (
                <div key={l.id} className={l.stream === "sys" ? "cl sys" : `cl ${lineLevel(l.line)}`}>{l.line}</div>
              ))
            )}
          </div>
        </div>
      )}

      {(!active || !player) && (
        <div className="setup-hints">
          {!active && <p><strong>No instance yet.</strong> Create one and press Play to launch Minecraft.</p>}
          {!player && <p><strong>No account.</strong> Use the plus button in Accounts (or Continue with Google on first run) to create or restore a hosted Mono Account.</p>}
        </div>
      )}
    </Modal>
  );
}
