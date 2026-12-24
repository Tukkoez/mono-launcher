import { useEffect, useState } from "react";

const STEPS = [
  "Waking the glass",
  "Preparing your instances",
  "Restoring Mono Accounts",
  "Polishing the interface",
];

/**
 * Boot / loading menu shown while the launcher's first IPC calls resolve.
 * Mirrors the static loader in index.html so the hand-off is seamless.
 */
export function SplashScreen({ visible, error }: { visible: boolean; error?: boolean }) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (!visible) return;
    setStep(0);
    const id = window.setInterval(() => {
      setStep((s) => Math.min(STEPS.length - 1, s + 1));
    }, 620);
    return () => window.clearInterval(id);
  }, [visible]);

  return (
    <div
      className={visible ? "splash on" : "splash"}
      role="status"
      aria-live="polite"
      aria-hidden={!visible}
      aria-label={error ? "Mono Launcher could not finish loading" : "Mono Launcher is loading"}
    >
      <div className="splash-glow a" aria-hidden="true" />
      <div className="splash-glow b" aria-hidden="true" />
      <div className="splash-grid" aria-hidden="true" />

      <div className="splash-card">
        <span className="splash-mark" aria-hidden="true">M<i /></span>
        <div className="splash-word">
          <strong>MONO</strong>
          <span>LAUNCHER</span>
        </div>

        <div className="splash-track" aria-hidden="true">
          <span />
        </div>

        <div className="splash-status">
          <span className={error ? "splash-dot warn" : "splash-dot"} aria-hidden="true" />
          <span>{error ? "Continuing with limited data…" : `${STEPS[step]}…`}</span>
        </div>

        <div className="splash-steps" aria-hidden="true">
          {STEPS.map((label, i) => (
            <span key={label} className={!error && i <= step ? "done" : ""} />
          ))}
        </div>
      </div>

      <div className="splash-foot">
        <span>Mono glass</span>
        <span className="splash-foot-dot" aria-hidden="true" />
        <span>Mono Accounts</span>
        <span className="splash-foot-dot" aria-hidden="true" />
        <span>FriendsMod</span>
      </div>
    </div>
  );
}
