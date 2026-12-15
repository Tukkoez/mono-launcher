import { api } from "./api";
import { VERSION_SUGGESTIONS } from "./palette";

export type GameVersionType = "release" | "snapshot" | "old_beta" | "old_alpha";

export interface GameVersion {
  id: string;
  type: GameVersionType | string;
}

const FALLBACK: GameVersion[] = VERSION_SUGGESTIONS.map((id) => ({ id, type: "release" }));

let cached: GameVersion[] | null = null;

/**
 * Every Minecraft version published in Mojang's manifest, newest first.
 * The manifest is fetched and cached by the Rust core so the webview never
 * downloads or retains it; localStorage is only a last-resort offline list.
 */
export async function loadGameVersions(): Promise<GameVersion[]> {
  if (cached?.length) return cached;
  try {
    const versions = await api.minecraftVersions<GameVersion>();
    if (versions.length) {
      cached = versions;
      return versions;
    }
  } catch {
    // A failed refresh should never make the New Instance dialog unusable.
  }
  return cached ?? FALLBACK;
}

export interface VersionGroup {
  label: string;
  versions: GameVersion[];
}

export function groupVersions(versions: GameVersion[]): VersionGroup[] {
  const releases: GameVersion[] = [];
  const snapshots: GameVersion[] = [];
  const legacy: GameVersion[] = [];

  for (const v of versions) {
    if (v.type === "release") releases.push(v);
    else if (v.type === "snapshot") snapshots.push(v);
    else legacy.push(v);
  }

  return [
    { label: "Releases", versions: releases },
    { label: "Snapshots", versions: snapshots },
    { label: "Old versions", versions: legacy },
  ].filter((g) => g.versions.length > 0);
}
