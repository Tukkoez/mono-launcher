import { useState } from "react";
import { api } from "../lib/api";
import type { Ctx } from "../lib/ctx";
import { errorText, gb } from "../lib/format";
import { initials, loaderName } from "../lib/palette";
import { instanceUsedAt } from "../lib/recent";
import { supportsBundledMods } from "../lib/mono";
import { NewsFeed } from "../components/NewsFeed";
import { AnyIcon } from "../components/icons-extra";
import { AccountAvatar } from "../components/SkinnedAvatar";
import { useToast } from "../components/Toasts";
import { Icon, PageHeader } from "../components/ui";

export function Home({ c }: { c: Ctx }) {
  const toast = useToast();
  const [boosting, setBoosting] = useState(false);
  const player = c.accounts.accounts.find((a) => a.id === c.accounts.active);
  const active = c.active;
  const ready = Boolean(active && player);
  const activeRunning = Boolean(active && c.game.running[active.id]);

  const ordered = [...c.instances].sort((a, b) => {
    const activeRank = Number(b.id === active?.id) - Number(a.id === active?.id);
    return activeRank || instanceUsedAt(b.id) - instanceUsedAt(a.id) || a.name.localeCompare(b.name);
  });

  const boostActive = async () => {
    if (!active || boosting) return;
    setBoosting(true);
    try {
      const result = await api.optimizeInstance(active.id);
      await c.refresh();
      toast(
        result.installed.length
          ? `Mono Boost applied to “${active.name}”`
          : `Mono Boost tuning refreshed for “${active.name}”`,
        "success",
      );
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setBoosting(false);
    }
  };

  const openOptimized = () => {
    c.setOptimizedOpen(true);
    c.navigate("Instances");
  };

  const hasAccount = c.accounts.accounts.length > 0;
  const hasLook = c.accounts.accounts.some((a) => a.hasSkin || a.hasCape);
  const hasFriends = Boolean(c.friends && c.friends.friends.length > 0);
  const setupSteps = [
    {
      id: "instance",
      title: "Create your instance",
      text: "Name it, pick a Minecraft version and a loader.",
      done: c.instances.length > 0,
      onClick: () => c.openCreateInstance(),
    },
    {
      id: "account",
      title: "Add a Mono Account",
      text: "Continue with Google to create or restore your hosted Mono Account, then launch. Add more later with + in Accounts.",
      done: hasAccount,
      onClick: () => c.navigate("Accounts"),
    },
    {
      id: "look",
      title: "Choose your look",
      text: "Upload a 64×64 skin or 64×32 cape and preview your player model in 3D.",
      done: hasLook,
      onClick: () => c.navigate("Skin"),
    },
    {
      id: "friends",
      title: "Add friends",
      text: "Send friend requests, swap text or voice notes and join each other's worlds.",
      done: hasFriends,
      onClick: () => c.navigate("Friends"),
    },
  ];
  const setupDone = setupSteps.filter((step) => step.done).length;
  const setupComplete = setupDone === setupSteps.length;

  if (c.loading) {
    return (
      <section>
        <div className="skeleton skeleton-head" />
        <div className="skeleton skeleton-hero" />
        <div className="skeleton-grid">
          <div className="skeleton skeleton-card" />
          <div className="skeleton skeleton-card" />
          <div className="skeleton skeleton-card" />
        </div>
      </section>
    );
  }

  return (
    <section>
      <PageHeader
        kicker="Play"
        title={player ? `Welcome back, ${player.minecraftName || player.name}` : "Welcome to Mono"}
        sub={ready ? "Pick up where you left off." : "Create your instance and connect your Mono Account to start playing."}
        actions={
          <button className="soft with-icon" onClick={() => c.navigate("Instances")}>
            Manage instances<Icon name="arrowRight" size={16} />
          </button>
        }
      />

      {active ? (
        <article className="hero" data-loader={active.loader}>
          <div className="hero-grid-art" aria-hidden="true" />
          <span className="hero-watermark" aria-hidden="true">{active.loader}</span>
          <div className="hero-copy">
            <p className="kicker"><span className="pulse-dot" />Active instance</p>
            <h2 className="hero-title">{active.name}</h2>
            <p className="hero-sub">
              Minecraft {active.mcVersion} · {loaderName(active.loader)}
            </p>
            <div className="hero-tags">
              <span className="tag loader-tag" data-loader={active.loader}>
                <span className="tag-dot" />{loaderName(active.loader)}
              </span>
              <span className="tag"><AnyIcon name="memory" size={11} />{gb(active.ramMb)}</span>
              {supportsBundledMods(active) && (
                <span className="tag"><AnyIcon name="shield" size={11} />FriendsMod + MonoOptimise</span>
              )}
              {active.optimizedPack ? (
                <span className="tag boost-tag"><AnyIcon name="bolt" size={11} />Optimized pack{active.performanceProfile ? ` · ${active.viewDistance} chunks` : ""}</span>
              ) : active.performanceProfile && (
                <span className="tag boost-tag"><AnyIcon name="bolt" size={11} />Mono Boost · {active.viewDistance} chunks</span>
              )}
            </div>
          </div>

          <div className="hero-launch">
            <button
              type="button"
              className="hero-account-chip"
              onClick={() => c.navigate("Accounts")}
              title="Manage accounts"
            >
              <AccountAvatar account={player} />
              <span className="col">
                <strong>{player ? (player.minecraftName || player.name) : "No account"}</strong>
                <span className="muted tiny">
                  {player ? `Mono · ${player.name}${player.signedIn ? "" : " · signed out"}` : "Add with Google"}
                </span>
              </span>
              {player?.signedIn ? (
                <span className="status-dot ok-dot" title="Signed in" />
              ) : (
                <AnyIcon name="lock" size={13} />
              )}
            </button>
            <button className="launch-cta" onClick={() => c.openLaunch()}>
              <span className="launch-orb"><AnyIcon name={activeRunning ? "terminal" : "play"} size={22} /></span>
              <span className="launch-copy">
                <strong>{activeRunning ? "Game running" : "Launch Minecraft"}</strong>
                <span>{activeRunning ? "Open console" : ready ? "Ready to play" : "Finish setup"}</span>
              </span>
              <Icon name="arrowRight" size={18} className="launch-arrow" />
            </button>
            <span className={`launch-note${ready ? " ok" : ""}`}>
              <span className="status-dot" />
              {ready ? "Instance and account ready" : "Finish setup before launch"}
            </span>
          </div>
        </article>
      ) : (
        <article className="hero hero-setup">
          <div className="hero-grid-art" aria-hidden="true" />
          <div className="hero-copy">
            <p className="kicker"><span className="pulse-dot" />No instances yet</p>
            <h2 className="hero-title">Create your instance</h2>
            <p className="hero-sub">Create an isolated instance with its own mods, packs, Java and memory.</p>
          </div>
          <div className="hero-launch">
            <button className="solid with-icon launch-empty-btn" onClick={() => c.openCreateInstance()}>
              <Icon name="plus" size={17} />Create
            </button>
            <span className="launch-note">Takes about ten seconds</span>
          </div>
        </article>
      )}

      <div className="readiness">
        <ReadyCard icon="user" label="Mono Account" value={player?.name ?? "Not set"} ok={Boolean(player)} />
        <ReadyCard icon="shirt" label="Minecraft player" value={player?.minecraftName ?? "Not set"} ok={Boolean(player)} />
        <ReadyCard icon="memory" label="Memory" value={active ? gb(active.ramMb) : "—"} ok={Boolean(active)} />
        <ReadyCard icon="java" label="Java runtime" value={active ? (active.javaPath ? "Custom path" : "Managed") : "—"} ok={Boolean(active)} />
        <ReadyCard icon="layers" label="Loader" value={active ? loaderName(active.loader) : "—"} ok={Boolean(active)} />
      </div>

      {!setupComplete && (
        <div className="setup-block">
          <div className="setup-checklist-head">
            <div>
              <p className="kicker">Getting started</p>
              <h2>Finish setting up Mono</h2>
            </div>
            <div className="setup-progress-wrap">
              <span className="muted tiny">{setupDone} of {setupSteps.length} complete</span>
              <div className="setup-progress" role="progressbar" aria-valuemin={0} aria-valuemax={setupSteps.length} aria-valuenow={setupDone}>
                <span style={{ width: `${(setupDone / setupSteps.length) * 100}%` }} />
              </div>
            </div>
          </div>
          <div className="setup-checklist">
            {setupSteps.map((step, index) => (
              step.done ? (
                <div key={step.id} className="setup-step done" aria-label={`${step.title} complete`}>
                  <span className="setup-step-check"><Icon name="check" size={14} /></span>
                  <strong>{step.title}</strong>
                </div>
              ) : (
                <button key={step.id} type="button" className="setup-step" onClick={step.onClick}>
                  <span className="setup-step-num">{String(index + 1).padStart(2, "0")}</span>
                  <strong>{step.title}</strong>
                  <span className="muted small-text">{step.text}</span>
                  <Icon name="arrowRight" size={16} className="step-arrow" />
                </button>
              )
            ))}
          </div>
        </div>
      )}

      <div className="perf-showcase">
        <div className="section-head">
          <div>
            <p className="kicker">Performance</p>
            <h2>Faster frames, fewer clicks</h2>
            <p className="muted small-text">Everything runs locally with the bundled mods or verified Modrinth downloads.</p>
          </div>
        </div>
        <div className="perf-grid">
          <article className="perf-card">
            <div className="perf-card-head">
              <span className="perf-icon"><AnyIcon name="bolt" size={19} /></span>
              <span className="tag boost-tag"><AnyIcon name="shield" size={11} />Bundled · no downloads</span>
            </div>
            <h3>Mono Boost</h3>
            <p className="muted small-text">
              Tuned G1GC flags, string deduplication and MonoOptimise's high-distance preset on supported instances across every Minecraft version.
            </p>
            <div className="perf-chips">
              <span>Tuned G1GC</span><span>{active ? `${active.viewDistance} chunk render` : "16 chunk render"}</span><span>Instant apply</span>
            </div>
            <div className="perf-card-foot">
              <button
                type="button"
                className="solid with-icon"
                onClick={() => void boostActive()}
                disabled={!active || activeRunning || boosting}
                title={!active ? "Create your instance first" : activeRunning ? "Stop the game first" : undefined}
              >
                <AnyIcon name={boosting ? "reset" : "bolt"} size={15} className={boosting ? "spin" : undefined} />
                {boosting ? "Optimizing…" : active?.performanceProfile ? "Refresh Boost" : "Boost active instance"}
              </button>
              {active?.performanceProfile && <span className="status-pill ok"><span className="status-dot" />Active</span>}
            </div>
          </article>

          <article className="perf-card perf-card-accent">
            <div className="perf-card-head">
              <span className="perf-icon"><AnyIcon name="sparkles" size={19} /></span>
              <span className="tag"><AnyIcon name="shield" size={11} />SHA-1 verified</span>
            </div>
            <h3>Optimized modpack</h3>
            <p className="muted small-text">
              A curated Fabric performance stack inspired by modern FPS clients — Sodium, Lithium, C2ME, ThreadTweak, Ferrite Core, ImmediatelyFast, Entity Culling and more — profiled for balanced, high-FPS or far-view play.
            </p>
            <div className="perf-chips">
              <span>Higher FPS</span><span>Fast chunks</span><span>Low memory</span>
            </div>
            <div className="perf-card-foot">
              <button type="button" className="solid with-icon" onClick={openOptimized}>
                <AnyIcon name="bolt" size={15} />Build optimized pack
              </button>
            </div>
          </article>
        </div>
      </div>

      {c.instances.length > 0 && (
        <div className="home-instances-block">
          <div className="section-head">
            <div>
              <h2>Your instances</h2>
              <p className="muted small-text">Switch the active instance or launch straight into the game.</p>
            </div>
            <button className="ghost with-icon" onClick={() => c.navigate("Instances")}>
              View all<Icon name="arrowRight" size={15} />
            </button>
          </div>
          <div className="mini-grid">
            {ordered.slice(0, 4).map((i) => {
              const on = i.id === active?.id;
              return (
                <article key={i.id} className={on ? "mini-card on" : "mini-card"} data-loader={i.loader}>
                  <button className="mini-select" onClick={() => c.setActiveId(i.id)} aria-pressed={on}>
                    <span className="mini-top">
                      <span className="mini-letter">{initials(i.name)}</span>
                      <span className="mini-version">MC {i.mcVersion}</span>
                    </span>
                    <strong>{i.name}</strong>
                    <span className="mini-meta">{loaderName(i.loader)} · {gb(i.ramMb)}</span>
                  </button>
                  <button className="mini-play" onClick={() => c.openLaunch(i.id)} aria-label={`Launch ${i.name}`} title={`Launch ${i.name}`}>
                    <Icon name="play" size={14} />
                  </button>
                </article>
              );
            })}
          </div>
        </div>
      )}

      <NewsFeed />
    </section>
  );
}

function ReadyCard({ icon, label, value, ok }: {
  icon: "user" | "shirt" | "memory" | "java" | "layers"; label: string; value: string; ok: boolean;
}) {
  return (
    <div className={ok ? "ready-card ok" : "ready-card warn"}>
      <span className="ready-icon"><Icon name={icon} size={18} /></span>
      <div className="ready-copy">
        <span className="ready-label">{label}</span>
        <strong>{value}</strong>
      </div>
      <span className="ready-state"><Icon name={ok ? "check" : "alert"} size={15} /></span>
    </div>
  );
}

