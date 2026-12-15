import { useEffect, useRef, useState } from "react";
import type { Ctx } from "../lib/ctx";
import { diagnose, lineLevel } from "../lib/game";
import { loaderName } from "../lib/palette";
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
  const [password, setPassword] = useState("");
  const [launchErr, setLaunchErr] = useState<string | null>(null);
  const needsPassword = Boolean(player?.hasPassword) && !running;

  useEffect(() => {
    const el = consoleRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [lines.length, open]);

  useEffect(() => {
    if (!open) {
      setPassword("");
      setLaunchErr(null);
    }
  }, [open]);

  useEffect(() => {
    setPassword("");
    setLaunchErr(null);
  }, [player?.id, active?.id]);

  useEffect(() => {
    if (!needsPassword) setLaunchErr(null);
  }, [needsPassword]);

  const doLaunch = async () => {
    if (!active || !player || busy || (needsPassword && !password)) return;
    setLaunchErr(null);
    const err = await g.launch(active, player, needsPassword ? password : undefined);
    if (err) setLaunchErr(err);
  };

  const go = (tab: "Accounts" | "Settings") => {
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
            {running ? (
              <button className="solid danger with-icon" onClick={() => g.stop(id)}><AnyIcon name="stop" size={14} />Stop game</button>
            ) : (
              <button className="solid with-icon" disabled={busy || (needsPassword && !password)} onClick={doLaunch}>
                <AnyIcon name={needsPassword ? "lock" : "play"} size={14} />
                {busy ? "Preparing…" : needsPassword ? "Unlock & launch" : "Launch game"}
              </button>
            )}
          </>
        )
      }
    >
      <div className="summary-grid">
        <div className="summary-cell"><span className="summary-label">Account</span><strong>{player?.name ?? "None"}</strong></div>
        <div className="summary-cell"><span className="summary-label">Version</span><strong className="mono">{active?.mcVersion ?? "—"}</strong></div>
        <div className="summary-cell"><span className="summary-label">Memory</span><strong className="mono">{active ? gb(active.ramMb) : "—"}</strong></div>
        <div className="summary-cell"><span className="summary-label">Java</span><strong>{active?.javaPath ? "Custom" : "Automatic"}</strong></div>
      </div>

      {active && (active.friendHosting || active.performanceProfile) && (
        <div className="launch-features">
          {active.performanceProfile && (
            <span className="tag feature-tag"><AnyIcon name="bolt" size={12} />Mono Boost active</span>
          )}
          {active.friendHosting && (
            <span className="tag feature-tag"><AnyIcon name="globe" size={12} />Friends can join</span>
          )}
        </div>
      )}

      {active && player && needsPassword && (
        <div className="launch-unlock">
          <div className="launch-unlock-head">
            <span className="setting-icon"><AnyIcon name="lock" size={17} /></span>
            <div className="col">
              <strong>Protected Mono Account</strong>
              <span className="muted tiny">Enter the password for {player.name} to launch. It is checked locally and never leaves this PC.</span>
            </div>
          </div>
          <input
            type="password"
            value={password}
            onChange={(e) => { setPassword(e.target.value); setLaunchErr(null); }}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void doLaunch(); } }}
            placeholder={`Password for ${player.name}`}
            aria-label="Mono Account password"
            autoComplete="current-password"
          />
        </div>
      )}

      {launchErr && <p className="error launch-error" role="alert">{launchErr}</p>}

      {active?.friendHosting && (
        <div className="notice host-note">
          <span className="notice-icon"><AnyIcon name="globe" size={18} /></span>
          <div>
            <strong>Host your world for friends</strong>
            <p>
              Launch, load a world, press <kbd>Esc</kbd> → <strong>Open to LAN</strong>, then share the e4mc domain shown in chat.
              Friends can join from vanilla or modded Minecraft without installing anything extra.
            </p>
          </div>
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
          {!player && <p><strong>No account.</strong> Create a Mono Account in Accounts.</p>}
        </div>
      )}
    </Modal>
  );
}
