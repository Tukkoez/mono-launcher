import type { Instance } from "./api";

/**
 * The bundled first-party mods (FriendsMod and MonoOptimise) currently target
 * Minecraft 1.21.1. Mono injects both through Fabric on Vanilla, Fabric and
 * Quilt instances (Vanilla runs with Fabric added just for this launch).
 */
export const BUNDLED_MOD_MC_VERSION = "1.21.1";
const BUNDLED_MOD_LOADERS = new Set(["vanilla", "fabric", "quilt"]);

/** True when Mono can inject FriendsMod + MonoOptimise into this instance. */
export function supportsBundledMods(inst: Pick<Instance, "mcVersion" | "loader"> | undefined | null): boolean {
  return Boolean(inst && inst.mcVersion === BUNDLED_MOD_MC_VERSION && BUNDLED_MOD_LOADERS.has(inst.loader));
}

/** FriendsMod usernames: 3–16 letters, digits or underscores. */
export const USERNAME_RE = /^[A-Za-z0-9_]{3,16}$/;
