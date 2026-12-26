import { useEffect, useState } from "react";
import { motion } from "motion/react";

const STEPS = [
  "Waking the glass",
  "Preparing your instances",
  "Restoring Mono Accounts",
  "Polishing the interface",
];

   
                                                                          
                                                                       
   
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
        <motion.span
          className="splash-mark"
          aria-hidden="true"
          animate={{ scale: [1, 1.08, 1], opacity: [1, 0.82, 1] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
        >
          <svg viewBox="0 0 24 24" width="30" height="30" fill="currentColor">
            <path d="M12 1.5c.7 5.6 4.9 9.8 10.5 10.5-5.6.7-9.8 4.9-10.5 10.5C11.3 16.9 7.1 12.7 1.5 12 7.1 11.3 11.3 7.1 12 1.5z" />
          </svg>
        </motion.span>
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
        <span>Mono B&amp;W</span>
        <span className="splash-foot-dot" aria-hidden="true" />
        <span>Mono Accounts</span>
        <span className="splash-foot-dot" aria-hidden="true" />
        <span>FriendsMod</span>
      </div>
    </div>
  );
}
