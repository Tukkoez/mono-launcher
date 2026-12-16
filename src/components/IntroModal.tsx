import { useEffect, useState } from "react";
import { Modal } from "./Modal";
import { AnyIcon, type ExtraIconName } from "./icons-extra";
import { Icon, type IconName } from "./ui";

interface Slide {
  icon: IconName | ExtraIconName;
  kicker: string;
  title: string;
  body: string;
  points: string[];
}

const SLIDES: Slide[] = [
  {
    icon: "sparkles",
    kicker: "Welcome · v0.3.0 Beta",
    title: "Mono just left Alpha behind",
    body: "Mono Launcher is now in Beta: hosted Mono Accounts with Google sign-in, synced friends with text and voice messaging, first-party world hosting, a single bundled Mono mod and signed updates.",
    points: [
      "Everything stays monochrome, tiny and instance-isolated",
      "Cracked/offline Minecraft works — no Microsoft login required",
      "Existing worlds, instances and skins stay untouched",
    ],
  },
  {
    icon: "lock",
    kicker: "Mono Accounts",
    title: "One hosted account, anywhere",
    body: "Mono Accounts live on the hosted Mono Accounts service with a mandatory password or Google sign-in. Sign in on any PC and your identity, skins, friends, messages and worlds follow you.",
    points: [
      "3–16 letters, digits or underscores; passwords are 8+ characters and hashed on the server",
      "Use username + password or continue with Google",
      "Mono never saves your password or session token on disk — unlock lasts until the launcher closes",
      "Old local profiles can be moved in Accounts with the same username and UUID",
    ],
  },
  {
    icon: "users",
    kicker: "Friends, chat & voice",
    title: "Stay in sync, on every PC",
    body: "Add friends by Mono username, accept requests and see who's online. Chat with text messages or recorded voice notes right in Mono, or open the in-game Mono screen with F8.",
    points: [
      "Friends, presence, unread counts and history sync through your hosted account",
      "Voice notes are recorded in the launcher and kept up to 30 days like text messages",
      "Only accepted Mono friends can message you or join your world",
    ],
  },
  {
    icon: "globe",
    kicker: "Mono mod & world hosting",
    title: "One first-party mod. No downloads.",
    body: "Mono bundles its own Fabric mod for Minecraft 1.21.1 on Vanilla, Fabric and Quilt. It verifies your Mono session at launch, adds safe optimizations, an in-game friend list and first-party world hosting — nothing is downloaded from third-party mod sites.",
    points: [
      "Optimizations: unfocused FPS cap and distant entity culling, plus tuned G1GC flags from Mono Boost",
      "Host a loaded singleplayer world from Friends, F8 or /mono host to get an ABCD-1234 code",
      "Friends join the code from their Friends page; gameplay traffic is relayed through Mono's servers with no port forwarding",
      "Other versions and loaders launch normally with Mono features disabled for that instance",
    ],
  },
  {
    icon: "bolt",
    kicker: "Updates, privacy & credit",
    title: "Faster play, safer updates",
    body: "Mono checks for new signed releases and verifies updates before installing them in place. Mono takes no player data; only the connections needed for accounts, messaging and world relay pass through Mono's servers.",
    points: [
      "Self-update works for AppImage, .deb, .rpm, Windows installer and macOS app bundles",
      "Arch/CachyOS pacman packages and unsupported formats open the release page instead",
      "Privacy policy and CC BY 4.0 license (credit to Tukkoez) are linked in Settings",
      "Reopen this tour any time from Settings → About",
    ],
  },
];

export function IntroModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (open) setStep(0);
  }, [open]);

  const slide = SLIDES[step];
  const last = step === SLIDES.length - 1;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={slide.title}
      sub={slide.kicker}
      size="lg"
      footer={
        <>
          <button type="button" className="ghost" onClick={onClose}>
            {last ? "Close" : "Skip intro"}
          </button>
          <span className="grow" />
          {step > 0 && (
            <button type="button" className="soft" onClick={() => setStep((s) => Math.max(0, s - 1))}>
              Back
            </button>
          )}
          {last ? (
            <button type="button" className="solid with-icon" onClick={onClose}>
              <Icon name="check" size={16} />Start using Mono
            </button>
          ) : (
            <button type="button" className="solid with-icon" onClick={() => setStep((s) => Math.min(SLIDES.length - 1, s + 1))}>
              Next<Icon name="arrowRight" size={15} />
            </button>
          )}
        </>
      }
    >
      <div className="intro-slide">
        <div className="intro-art" aria-hidden="true">
          <span className="intro-icon-ring"><AnyIcon name={slide.icon} size={34} /></span>
          <span className="intro-orbit o1" />
          <span className="intro-orbit o2" />
          <span className="intro-orbit o3" />
        </div>
        <p className="intro-body">{slide.body}</p>
        <ul className="intro-points">
          {slide.points.map((point) => (
            <li key={point}><Icon name="check" size={15} /><span>{point}</span></li>
          ))}
        </ul>
      </div>
      <div className="intro-dots" role="tablist" aria-label="Introduction steps">
        {SLIDES.map((s, i) => (
          <button
            key={s.kicker}
            type="button"
            className={i === step ? "intro-dot on" : "intro-dot"}
            aria-label={`Step ${i + 1}: ${s.kicker}`}
            aria-current={i === step ? "step" : undefined}
            onClick={() => setStep(i)}
          />
        ))}
      </div>
    </Modal>
  );
}
