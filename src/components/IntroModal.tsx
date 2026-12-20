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
    body: "Mono Launcher is now in Beta: hosted Mono Accounts with Google sign-in, synced friends with text and voice messaging, direct friend world hosting through FriendsMod, MonoOptimise for quicker frames and signed automatic updates.",
    points: [
      "Everything stays monochrome, tiny and instance-isolated",
      "Cracked/offline Minecraft works — no Microsoft login required",
      "Existing worlds, instances and settings stay untouched",
    ],
  },
  {
    icon: "lock",
    kicker: "Mono Accounts",
    title: "One Google sign-in, anywhere",
    body: "Mono Accounts live on the hosted FriendsMod account service and use Google sign-in only. First sign-in creates your account; later sign-ins restore it on any PC, along with your identity, friends, messages and hosted worlds.",
    points: [
      "No Mono passwords — Google handles sign-in and Mono never sees your Google password",
      "Your Mono username comes from your Google email (3–16 letters, digits or underscores) and is permanent",
      "Your Minecraft player name is separate and editable in Accounts; it can never match another Mono user's username or Minecraft name",
      "Mono never saves session tokens on disk — continue with Google again after closing the launcher",
      "Old local profiles can move to a hosted account with the same Mono username and UUID",
    ],
  },
  {
    icon: "users",
    kicker: "Friends, chat & voice",
    title: "Stay in sync, on every PC",
    body: "Add friends by Mono username, accept requests and see who's online or hosting. Chat with text messages or recorded voice notes right in Mono. Inside Minecraft, FriendsMod has no screen — use /friend, /dm and /joinf in chat.",
    points: [
      "Friends, presence, unread counts and history sync through your hosted account",
      "Voice notes are recorded in the launcher and stay in sync alongside text",
      "Only accepted friends can message you, see your host address or join your world",
    ],
  },
  {
    icon: "globe",
    kicker: "Bundled mods & Optimized modpack",
    title: "Two bundled mods. Plus a tuned modpack.",
    body: "Mono ships FriendsMod and MonoOptimise for Minecraft 1.21.1 on Vanilla, Fabric and Quilt. FriendsMod adds accounts, friends, messages and world hosting; MonoOptimise applies Mono Boost's high-distance FPS preset. For more FPS, Instances → Optimized modpack builds a Fabric 1.21.1 pack with curated performance mods downloaded from Modrinth and SHA-1 verified.",
    points: [
      "FriendsMod opens your loaded singleplayer world to LAN and publishes your host address so friends can join by name",
      "Hosted worlds connect directly from your friend's PC to your host address — if they can't connect, forward Minecraft's TCP port on your router",
      "Optimized modpack adds Sodium, Sodium Extra, Lithium, Ferrite Core, ImmediatelyFast, Entity Culling and more, keeping 16 chunk render distance by default",
      "MonoOptimise's preset runs with /mono boost and undoes with /mono restore; nothing is downloaded until you press Create in the modpack dialog",
    ],
  },
  {
    icon: "bolt",
    kicker: "Updates, privacy & credit",
    title: "Faster play, safer updates",
    body: "Mono checks for new signed releases and verifies updates before installing them in place. Mono takes no player data; account, friend, message and hosting requests pass through Mono's FriendsMod backend servers, hosted worlds connect directly to the host address, and Modrinth is contacted only when you choose to create or import/export a modpack.",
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
