import type { Ctx } from "../lib/ctx";
import { gb } from "../lib/format";
import { initials, loaderName } from "../lib/palette";
import { instanceUsedAt } from "../lib/recent";
import { supportsBundledMods } from "../lib/mono";
import { NewsFeed } from "../components/NewsFeed";
import { AnyIcon } from "../components/icons-extra";
import { Icon, PageHeader } from "../components/ui";

export function Home({ c }: { c: Ctx }) {
  const player = c.accounts.accounts.find((a) => a.id === c.accounts.active);
  const active = c.active;
  const ready = Boolean(active && player);

  const ordered = [...c.instances].sort((a, b) => {
    const activeRank = Number(b.id === active?.id) - Number(a.id === active?.id);
    return activeRank || instanceUsedAt(b.id) - instanceUsedAt(a.id) || a.name.localeCompare(b.name);
  });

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
        kicker="Dashboard"
        title={`Welcome back${player ? `, ${player.name}` : ""}`}
        sub="Everything is staged here. Pick an instance and jump into the game."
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
            <p className="kicker"><span className="pulse-dot" />Primary instance</p>
            <h2 className="hero-title">{active.name}</h2>
            <p className="hero-sub">
              Minecraft {active.mcVersion} with {loaderName(active.loader)}
            </p>
            <div className="hero-tags">
              <span className="tag loader-tag" data-loader={active.loader}>
                <span className="tag-dot" />{loaderName(active.loader)}
              </span>
              <span className="tag">{gb(active.ramMb)}</span>
              {supportsBundledMods(active) && (
                <span className="tag"><AnyIcon name="shield" size={11} />FriendsMod + MonoOptimise</span>
              )}
              {active.optimizedPack ? (
                <span className="tag boost-tag"><AnyIcon name="bolt" size={11} />Optimized pack{active.performanceProfile ? ` · ${active.viewDistance} chunks` : ""}</span>
              ) : active.performanceProfile && (
                <span className="tag boost-tag"><AnyIcon name="bolt" size={11} />Mono Boost · {active.viewDistance} chunks</span>
              )}
              {player ? (
                <span className="tag" title={`Mono Account ${player.name}`}><span className="tag-dot ok-dot" />MC: {player.minecraftName}</span>
              ) : (
                <span className="tag warn-tag"><span className="tag-dot" />No account</span>
              )}
            </div>
          </div>

          <div className="hero-launch">
            <button className="launch-cta" onClick={() => c.openLaunch()}>
              <span className="launch-orb"><Icon name="play" size={22} /></span>
              <span className="launch-copy">
                <strong>Launch Minecraft</strong>
                <span>Ready to play</span>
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
            <h2 className="hero-title">Set up your world</h2>
            <p className="hero-sub">Create an isolated instance with its own mods, packs, Java and memory.</p>
          </div>
          <div className="hero-launch">
            <button className="solid with-icon launch-empty-btn" onClick={() => c.openCreateInstance()}>
              <Icon name="plus" size={17} />Create an instance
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

      {c.instances.length > 0 ? (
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
      ) : (
        <div className="start-steps">
          <Step n="01" title="Create an instance" text="Name it, pick a Minecraft version and a loader." onClick={() => c.openCreateInstance()} />
          <Step n="02" title="Add a Mono Account" text="Continue with Google to create or restore your hosted Mono Account, then launch. Add more later with + in Accounts." onClick={() => c.navigate("Accounts")} />
          <Step n="03" title="Add friends & chat" text="Send friend requests, swap text or voice notes and join each other's worlds." onClick={() => c.navigate("Friends")} />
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

function Step({ n, title, text, onClick }: { n: string; title: string; text: string; onClick: () => void }) {
  return (
    <button className="step-card" onClick={onClick}>
      <span className="step-num">{n}</span>
      <strong>{title}</strong>
      <span className="muted small-text">{text}</span>
      <Icon name="arrowRight" size={16} className="step-arrow" />
    </button>
  );
}
