import type { Loader } from "./api";

export interface LoaderMeta {
  id: Loader;
  label: string;
  blurb: string;
}

export const LOADERS: LoaderMeta[] = [
  { id: "mono", label: "Mono", blurb: "OneClient modpack on Fabric, every version" },
  { id: "vanilla", label: "Vanilla", blurb: "Pure Minecraft, no mod loader" },
  { id: "fabric", label: "Fabric", blurb: "Lightweight and quick to update" },
  { id: "quilt", label: "Quilt", blurb: "Fabric-compatible with extras" },
  { id: "forge", label: "Forge", blurb: "The classic modding ecosystem" },
  { id: "neoforge", label: "NeoForge", blurb: "Modern fork of Forge" },
];

export const loaderMeta = (loader: Loader) =>
  LOADERS.find((l) => l.id === loader) ?? LOADERS[0];

export const loaderName = (loader: Loader) => loaderMeta(loader).label;

export const VERSION_SUGGESTIONS = [
  "26.4",
  "26.3",
  "26.2",
  "26.1.2",
  "1.21.11",
  "1.21.4",
  "1.21.1",
  "1.20.6",
  "1.20.1",
  "1.19.4",
  "1.18.2",
  "1.16.5",
  "1.12.2",
  "1.8.9",
];

export const initials = (name: string) => {
  const clean = name.trim();
  if (!clean) return "?";
  const parts = clean.split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]!.toUpperCase()).join("") || "?";
};
