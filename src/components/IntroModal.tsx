import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { api } from "../lib/api";
import type { Ctx } from "../lib/ctx";
import { errorText } from "../lib/format";
import { loaderName } from "../lib/palette";
import { LINKS } from "../lib/links";
import { Modal } from "./Modal";
import { AnyIcon } from "./icons-extra";
import { AccountAvatar } from "./SkinnedAvatar";
import { useToast } from "./Toasts";
import { Icon } from "./ui";

const STEPS = ["Welcome", "Enjoy your stay", "Mono Account", "Mono Launcher"];

const FEATURES = [
  {
    id: "play",
    icon: "box" as const,
    label: "Your worlds",
    title: "Clean, isolated instances",
    body: "Every instance keeps its own mods, resource packs, worlds, Java and memory — nothing leaks between versions.",
    points: ["Vanilla, Fabric, Quilt, Forge & NeoForge", "Offline / cracked Minecraft supported", "Import .zip backups & .mrpack packs"],
  },
  {
    id: "friends",
    icon: "users" as const,
    label: "Together",
    title: "Friends built in",
    body: "Sign in once with Google and your friends, messages, voice notes and hosted worlds follow you to every PC.",
    points: ["Text & recorded voice notes in the launcher", "One click to host or join a friend's world", "Custom skins visible in-game and in Mono"],
  },
  {
    id: "speed",
    icon: "bolt" as const,
    label: "Performance",
    title: "Faster without the fuss",
    body: "MonoOptimise applies a tuned high-distance preset with one click, and the Optimized modpack adds curated performance mods.",
    points: ["Sodium, Lithium, Ferrite Core & more", "Tuned G1GC flags and render distance presets", "Every mod download is SHA-1 verified"],
  },
];

const isCancelled = (message: string) => /cancelled/i.test(message);

export function IntroModal({ open, onClose, c }: { open: boolean; onClose: () => void; c: Ctx }) {
  const toast = useToast();
  const [step, setStep] = useState(0);
  const [feature, setFeature] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [added, setAdded] = useState(false);

  useEffect(() => {
    if (open) {
      setStep(0);
      setFeature(0);
      setBusy(false);
      setErr("");
      setAdded(false);
    }
  }, [open]);

  useEffect(() => { setErr(""); }, [step]);

  const accounts = c.accounts.accounts;
  const active = accounts.find((a) => a.id === c.accounts.active) ?? accounts[0];
  const mcName = active?.minecraftName || active?.name;
  const signedIn = Boolean(active?.signedIn);
  const totalSteps = STEPS.length;
  const last = step === totalSteps - 1;
  const activeFeature = FEATURES[feature];

  const signIn = async (asAccount = false) => {
    if (busy) return;
    setErr("");
    setBusy(true);
    try {
      const store = asAccount && active ? await api.googleSignIn(active.name) : await api.googleSignIn();
      c.setAccounts(store);
      const who = store.accounts.find((a) => a.id === store.active);
      setAdded(!active || who?.id !== active.id);
      toast(who ? `Signed in as ${who.name}` : "Signed in with Google", "success");
    } catch (e) {
      const message = errorText(e);
      setErr(message);
      await c.refreshAccounts();
      if (!isCancelled(message)) toast(message, "error");
    } finally {
      setBusy(false);
    }
  };

  const cancelSignIn = async () => {
    try {
      await api.cancelGoogleSignIn();
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  const continueFromAccount = () => {
    if (!signedIn) return;
    setStep(3);
  };

  const finish = (go?: "Instances") => {
    onClose();
    if (go) c.navigate(go);
  };

  const startCreating = () => {
    finish("Instances");
    c.openCreateInstance();
  };

  const title =
    step === 0 ? "Welcome to Mono Launcher" :
    step === 1 ? "Enjoy your stay" :
    step === 2 ? "Make Mono yours" :
    "You're ready to play";

  const sub =
    step === 0 ? "OneClient on Fabric, friends, skins and every Minecraft version — v0.3 Beta" :
    step === 1 ? "Three things Mono does well." :
    step === 2 ? "One Google sign-in creates your permanent Mono Account and opens everything." :
    "Everything is set. Jump straight in.";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      sub={sub}
      size="lg"
      footer={
        <>
          <button type="button" className="soft intro-skip" onClick={onClose}>
            Skip intro
          </button>
          <span className="grow" />
          {step > 0 && !last && (
            <button type="button" className="soft" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={busy}>
              Back
            </button>
          )}
          {step === 0 && (
            <button type="button" className="solid with-icon" onClick={() => setStep(1)}>
              Next: Enjoy your stay<Icon name="arrowRight" size={15} />
            </button>
          )}
          {step === 1 && (
            <button type="button" className="solid with-icon" onClick={() => setStep(2)}>
              Next: Mono Account<Icon name="arrowRight" size={15} />
            </button>
          )}
          {step === 2 && (
            signedIn ? (
              <button type="button" className="solid with-icon" onClick={continueFromAccount}>
                Continue<Icon name="arrowRight" size={15} />
              </button>
            ) : busy ? (
              <button type="button" className="soft" onClick={() => void cancelSignIn()}>
                Cancel sign-in
              </button>
            ) : (
              <button type="button" className="solid with-icon" onClick={() => void signIn(Boolean(active))}>
                <AnyIcon name="user" size={15} />{active ? `Continue with Google as ${active.name}` : "Continue with Google"}
              </button>
            )
          )}
          {last && (
            <button type="button" className="solid with-icon" onClick={() => finish()}>
              <Icon name="check" size={16} />Enter Mono Launcher
            </button>
          )}
        </>
      }
    >
      <div className="intro-shell">
        <ol className="intro-rail" aria-label="Introduction progress">
          {STEPS.map((label, i) => (
            <li key={label}>
              <button
                type="button"
                className={i === step ? "intro-rail-step on" : i < step ? "intro-rail-step done" : "intro-rail-step"}
                onClick={() => {
                  if (!busy && (i <= step || (i === 3 && signedIn))) setStep(i);
                }}
                disabled={busy || (i > step && !(i === 3 && signedIn))}
                aria-current={i === step ? "step" : undefined}
              >
                <span className="intro-rail-num">{i < step ? <Icon name="check" size={12} /> : i + 1}</span>
                <span>{label}</span>
              </button>
            </li>
          ))}
        </ol>

        <div className="intro-stage">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={step}
              className="intro-stage-motion"
              initial={{ opacity: 0, x: 14 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -14 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            >
          {step === 0 && (
            <div className="intro-welcome oc-welcome">
              <div className="oc-welcome-head">
                <span className="oc-welcome-kicker">Welcome to</span>
                <div className="oc-welcome-brand">
                  <svg viewBox="0 0 24 24" width="30" height="30" fill="currentColor" aria-hidden="true">
                    <path d="M12 1.5c.7 5.6 4.9 9.8 10.5 10.5-5.6.7-9.8 4.9-10.5 10.5C11.3 16.9 7.1 12.7 1.5 12 7.1 11.3 11.3 7.1 12 1.5z" />
                  </svg>
                  <strong>MONO</strong>
                </div>
              </div>
              <p className="oc-welcome-lead">
                A fast, clean launcher for Minecraft — OneClient on Fabric, friends, chat, skins and every version in one place.
              </p>
              <p className="oc-welcome-terms muted small-text">
                By continuing you agree to the{" "}
                <button type="button" className="link-btn" onClick={() => void api.openUrl(LINKS.terms).catch(() => {})}>Terms of Service</button>
                {" "}and{" "}
                <button type="button" className="link-btn" onClick={() => void api.openUrl(LINKS.privacy).catch(() => {})}>Privacy Policy</button>
                {" "}to use online features. You can replay this tour any time from Settings.
              </p>
              <div className="intro-pill-row oc-welcome-pills">
                {["OneClient 26.3", "Every version", "Friends & chat", "Skins & capes", "Mono Boost"].map((item) => (
                  <span key={item} className="intro-pill"><Icon name="check" size={12} />{item}</span>
                ))}
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="intro-features">
              <div className="intro-feature-tabs" role="tablist" aria-label="Mono features">
                {FEATURES.map((f, i) => (
                  <button
                    key={f.id}
                    type="button"
                    role="tab"
                    aria-selected={feature === i}
                    className={feature === i ? "intro-feature-tab on" : "intro-feature-tab"}
                    onClick={() => setFeature(i)}
                  >
                    <span className="intro-feature-icon"><AnyIcon name={f.icon} size={19} /></span>
                    <span className="col">
                      <strong>{f.label}</strong>
                      <span className="muted tiny">{f.title}</span>
                    </span>
                  </button>
                ))}
              </div>

              <div className="intro-feature-panel" role="tabpanel">
                <div className="intro-feature-copy">
                  <span className="kicker">{activeFeature.label}</span>
                  <h3>{activeFeature.title}</h3>
                  <p>{activeFeature.body}</p>
                  <ul className="intro-check-list">
                    {activeFeature.points.map((point) => (
                      <li key={point}><Icon name="check" size={14} /><span>{point}</span></li>
                    ))}
                  </ul>
                </div>
                <div className="intro-feature-visual" aria-hidden="true">
                  {activeFeature.id === "play" && (
                    <div className="intro-mock mock-instance">
                      <span className="mock-badge">MC 26.3</span>
                      <span className="mock-tile">MO</span>
                      <strong>Mono Optimized</strong>
                      <span className="mock-sub">Fabric · 4 GB · 16 chunks</span>
                      <span className="mock-play"><Icon name="play" size={13} />Play</span>
                    </div>
                  )}
                  {activeFeature.id === "friends" && (
                    <div className="intro-mock mock-chat">
                      <div className="mock-bubble them">hey, hosting my world!</div>
                      <div className="mock-bubble mine">joining now</div>
                      <div className="mock-bubble them voice"><AnyIcon name="mic" size={13} /><span className="mock-wave" /></div>
                      <div className="mock-host"><AnyIcon name="globe" size={12} />Hosting · 1 online</div>
                    </div>
                  )}
                  {activeFeature.id === "speed" && (
                    <div className="intro-mock mock-fps">
                      <div className="mock-fps-head"><span>FPS</span><strong>240</strong></div>
                      <div className="mock-fps-bars">
                        {[38, 52, 45, 68, 74, 61, 86, 92, 80, 96].map((h, i) => <span key={i} style={{ height: `${h}%` }} />)}
                      </div>
                      <div className="mock-fps-tags"><span>Sodium</span><span>Lithium</span><span>G1GC</span></div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="intro-account">
              {signedIn && active ? (
                <div className="intro-account-card ready">
                  <AccountAvatar account={active} size="large" />
                  <div className="col grow">
                    <span className="tag signed-tag"><AnyIcon name="check" size={11} />Signed in with Google</span>
                    <strong>{active.name}</strong>
                    <span className="muted tiny">Minecraft player: {mcName} · permanent Mono username</span>
                  </div>
                  <Icon name="check" size={20} />
                </div>
              ) : active ? (
                <div className="intro-account-card">
                  <AccountAvatar account={active} size="large" />
                  <div className="col grow">
                    <span className="tag lock-tag"><AnyIcon name="lock" size={11} />Signed out on this PC</span>
                    <strong>{active.name}</strong>
                    <span className="muted tiny">Minecraft player: {mcName} · sign in with the linked Google account to continue.</span>
                  </div>
                </div>
              ) : (
                <div className="intro-account-card">
                  <div className="intro-account-default"><Icon name="user" size={24} /></div>
                  <div className="col grow">
                    <strong>No Mono Account yet</strong>
                    <span className="muted tiny">Your first Google sign-in creates your permanent Mono username and Minecraft profile.</span>
                  </div>
                </div>
              )}

              <div className="intro-account-benefits">
                <span><Icon name="check" size={13} />No Mono password</span>
                <span><Icon name="check" size={13} />Friends &amp; chat</span>
                <span><Icon name="check" size={13} />Custom skin</span>
                <span><Icon name="check" size={13} />World hosting</span>
              </div>

              {!signedIn && (
                <div className="intro-account-action">
                  {busy && (
                    <div className="notice intro-waiting" role="status">
                      <span className="notice-icon"><AnyIcon name="reset" size={18} className="spin" /></span>
                      <div className="col grow">
                        <strong>Waiting for Google in your browser…</strong>
                        <p>Finish signing in, or cancel to choose another time.</p>
                      </div>
                      <button type="button" className="soft small" onClick={() => void cancelSignIn()}>Cancel</button>
                    </div>
                  )}
                  {err && <p className="error" role="alert">{err}</p>}
                  <p className="muted tiny">
                    Google opens in your browser. Mono never sees your Google password and saves your session in your
                    OS keychain so you stay signed in after restarting — never in a plain launcher file.
                  </p>
                </div>
              )}
            </div>
          )}

          {last && (
            <div className="intro-finish">
              <div className="intro-finish-card">
                {active ? <AccountAvatar account={active} size="large" /> : <div className="intro-account-default"><Icon name="user" size={22} /></div>}
                <div className="col grow">
                  <span className="tiny muted">Launching as</span>
                  <strong>{mcName ?? "Add an account in Accounts"}</strong>
                  <span className="muted tiny">{active ? `Mono Account ${active.name}` : "No account yet — you can add one any time"}</span>
                </div>
                {active && <span className="tag signed-tag"><span className="tag-dot ok-dot" />Ready</span>}
              </div>
              <div className="intro-finish-grid">
                <div className="intro-finish-item">
                  <span className="setting-icon"><Icon name="box" size={17} /></span>
                  <div><strong>{c.instances.length} {c.instances.length === 1 ? "instance" : "instances"}</strong><span className="muted tiny">{c.active ? `${c.active.name} · ${loaderName(c.active.loader)} ${c.active.mcVersion}` : "Create one to start playing"}</span></div>
                </div>
                <div className="intro-finish-item">
                  <span className="setting-icon"><AnyIcon name="shield" size={17} /></span>
                  <div><strong>OneClient + bundles</strong><span className="muted tiny">OneClient on Fabric, plus bundled mods when compatible</span></div>
                </div>
              </div>
              <div className="intro-finish-actions">
                {c.instances.length === 0 ? (
                  <button type="button" className="solid with-icon" onClick={startCreating}>
                    <Icon name="plus" size={16} />Create my first instance
                  </button>
                ) : (
                  <button type="button" className="soft with-icon" onClick={() => finish("Instances")}>
                    <Icon name="box" size={16} />Browse instances
                  </button>
                )}
                <button type="button" className="ghost" onClick={c.openIntro}>Replay any time from Settings</button>
              </div>
              {added && <p className="muted tiny">Your new Mono Account is saved on this PC and stays signed in across restarts.</p>}
            </div>
          )}
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="intro-dots" role="tablist" aria-label="Introduction steps">
          {STEPS.map((label, i) => (
            <button
              key={label}
              type="button"
              className={i === step ? "intro-dot on" : "intro-dot"}
              aria-label={`Step ${i + 1}: ${label}`}
              aria-current={i === step ? "step" : undefined}
              disabled={busy || (i > step && !(i === 3 && signedIn))}
              onClick={() => setStep(i)}
            />
          ))}
        </div>
      </div>
    </Modal>
  );
}
