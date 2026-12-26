import type { Accent, CustomTheme, Theme, ThemePreset, ThemeStyle } from "./ctx";
import { TAB_IDS, type Tab } from "./ctx";

export const CUSTOM_THEME_KEY = "mono.customThemes";
export const CUSTOM_THEME_ACTIVE_KEY = "mono.customThemeId";
export const SHORTCUTS_KEY = "mono.tabShortcuts";

                                                           
export const THEME_PRESETS: ThemePreset[] = [
  {
    id: "mono-dark",
    name: "Mono B&W",
    detail: "Black & white · white glow",
    base: "dark",
    style: "mono",
    accent: "mono",
    swatch: ["#070708", "#ffffff"],
    mode: "dark",
  },
  {
    id: "polyglass-dark",
    name: "PolyGlass Blue",
    detail: "OneClient navy · blue glow",
    base: "dark",
    style: "monoglass",
    accent: "blue",
    swatch: ["#0e1319", "#264BFF"],
    mode: "dark",
  },
  {
    id: "mono-light",
    name: "Mono Light",
    detail: "Paper white · ink",
    base: "light",
    style: "mono",
    accent: "mono",
    swatch: ["#f3f3f0", "#141413"],
    mode: "light",
  },
  {
    id: "polyglass-light",
    name: "PolyGlass Light",
    detail: "Ice glass · blue glow",
    base: "light",
    style: "monoglass",
    accent: "blue",
    swatch: ["#eef1f6", "#264BFF"],
    mode: "light",
  },
];

export const ACCENT_OPTIONS: { id: Accent; label: string; color: string }[] = [
  { id: "mono", label: "Monochrome", color: "#ffffff" },
  { id: "blue", label: "Blue", color: "#264BFF" },
  { id: "green", label: "Green", color: "#22c55e" },
  { id: "aqua", label: "Aqua", color: "#22d3ee" },
  { id: "violet", label: "Violet", color: "#8b5cf6" },
  { id: "amber", label: "Amber", color: "#f59e0b" },
  { id: "rose", label: "Rose", color: "#fb7185" },
  { id: "orange", label: "Orange", color: "#fb923c" },
];

export function themePreset(id: string | null | undefined): ThemePreset | null {
  return THEME_PRESETS.find((p) => p.id === id) ?? null;
}

export function matchingPreset(theme: Theme, style: ThemeStyle, accent: Accent, accents: boolean): string | null {
  if (!accents) return null;
  return THEME_PRESETS.find((p) => p.base === theme && p.style === style && p.accent === accent)?.id ?? null;
}

export function normalizeHex(value: string | null | undefined, fallback: string): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  const short = /^#([0-9a-fA-F]{3})$/.exec(trimmed);
  if (short) {
    const [r, g, b] = short[1].split("");
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  return fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = normalizeHex(hex, "#000000").slice(1);
  return [parseInt(clean.slice(0, 2), 16), parseInt(clean.slice(2, 4), 16), parseInt(clean.slice(4, 6), 16)];
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function blendHex(a: string, b: string, amount: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const t = Math.max(0, Math.min(1, amount));
  const mix = (x: number, y: number) => Math.round(x + (y - x) * t);
  const toHex = (n: number) => n.toString(16).padStart(2, "0");
  return `#${toHex(mix(ar, br))}${toHex(mix(ag, bg))}${toHex(mix(ab, bb))}`;
}

export function readableInk(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return luminance > 0.62 ? "#090b0f" : "#ffffff";
}

                                                                   
export function customThemeVars(theme: CustomTheme): Record<string, string> {
  const first = normalizeHex(theme.accent, "#f5f5f3");
  const second = normalizeHex(theme.accent2, blendHex(first, "#000000", 0.3));
  const light = theme.base === "light";
  return {
    "--play": first,
    "--play-2": second,
    "--play-ink": readableInk(first),
    "--glow": rgba(first, light ? 0.2 : 0.28),
    "--ambient": rgba(second, light ? 0.06 : 0.09),
    "--ring-soft": rgba(first, 0.2),
  };
}

const CUSTOM_THEME_VAR_NAMES = ["--play", "--play-2", "--play-ink", "--glow", "--ambient", "--ring-soft"];

export interface ThemeState {
  theme: Theme;
  themeStyle: ThemeStyle;
  accents: boolean;
  accent: Accent;
  custom: CustomTheme | null;
}

                                                                          
export function applyThemeState(root: HTMLElement, state: ThemeState) {
  root.dataset.theme = state.theme;
  root.dataset.themeStyle = state.themeStyle;
  root.dataset.accents = state.accents ? "on" : "off";
  root.dataset.accent = state.custom ? "custom" : state.accent;
  for (const name of CUSTOM_THEME_VAR_NAMES) root.style.removeProperty(name);
  if (state.custom) {
    const vars = customThemeVars(state.custom);
    for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
  }
}

export function parseCustomThemes(raw: string | null): CustomTheme[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: CustomTheme[] = [];
    for (const item of parsed.slice(0, 16)) {
      if (!item || typeof item !== "object") continue;
      const id = typeof item.id === "string" ? item.id.slice(0, 48) : "";
      if (!id) continue;
      const name = typeof item.name === "string" && item.name.trim() ? item.name.trim().slice(0, 28) : "Custom theme";
      const base: Theme = item.base === "light" ? "light" : "dark";
      const style: ThemeStyle = item.style === "monoglass" ? "monoglass" : "mono";
      const accent = normalizeHex(typeof item.accent === "string" ? item.accent : "", "#f5f5f3");
      const accent2 = normalizeHex(typeof item.accent2 === "string" ? item.accent2 : "", blendHex(accent, "#000000", 0.3));
      out.push({ id, name, base, style, accent, accent2 });
    }
    return out;
  } catch {
    return [];
  }
}

export function parseShortcuts(raw: string | null): Tab[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: Tab[] = [];
    for (const value of parsed) {
      if (typeof value === "string" && (TAB_IDS as string[]).includes(value) && !out.includes(value as Tab)) {
        out.push(value as Tab);
      }
    }
    return out;
  } catch {
    return [];
  }
}
