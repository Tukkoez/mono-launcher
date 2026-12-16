import type { Instance } from "./api";

/** The bundled first-party Mono mod currently targets Minecraft 1.21.1. */
export const MONO_MOD_MC_VERSION = "1.21.1";
const MONO_MOD_LOADERS = new Set(["vanilla", "fabric", "quilt"]);

/** True when Mono can inject its bundled mod into this instance. */
export function supportsMonoMod(inst: Pick<Instance, "mcVersion" | "loader"> | undefined | null): boolean {
  return Boolean(inst && inst.mcVersion === MONO_MOD_MC_VERSION && MONO_MOD_LOADERS.has(inst.loader));
}

/** Normalise typed world codes to ABCD-1234. Returns "" when it isn't a Mono code. */
export function normalizeWorldCode(input: string): string {
  const compact = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (compact.length !== 8) return "";
  return `${compact.slice(0, 4)}-${compact.slice(4)}`;
}

export function friendlyWordCodeError() {
  return "Enter a Mono world code like ABCD-1234.";
}
