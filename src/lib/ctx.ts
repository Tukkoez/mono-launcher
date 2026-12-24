import type { AccountStore, FriendsView, Instance } from "./api";
import type { GameSession } from "./game";

export type Tab = "Home" | "Instances" | "Friends" | "Skin" | "Accounts" | "Settings";
export const TAB_IDS: Tab[] = ["Home", "Instances", "Friends", "Skin", "Accounts", "Settings"];
export type Theme = "dark" | "light";
export type ThemeStyle = "mono" | "monoglass";
export type Accent = "mono" | "blue" | "green" | "aqua" | "violet" | "amber" | "rose" | "orange";

export const ACCENT_IDS: Accent[] = ["mono", "blue", "green", "aqua", "violet", "amber", "rose", "orange"];
export const THEME_STYLE_IDS: ThemeStyle[] = ["mono", "monoglass"];

export function parseAccent(value: string | null): Accent {
  if (value && (ACCENT_IDS as string[]).includes(value)) return value as Accent;
  // Older builds defaulted to blue. Mono's signature look is black & white.
  return "mono";
}

export function parseThemeStyle(value: string | null): ThemeStyle {
  if (value === "monoglass" || value === "polyglass") return "monoglass";
  if (value === "mono" || value === "essentials") return "mono";
  return "mono";
}

export interface CustomTheme {
  id: string;
  name: string;
  base: Theme;
  style: ThemeStyle;
  /** Primary accent colour as #rrggbb. */
  accent: string;
  /** Secondary accent colour as #rrggbb (gradient end). */
  accent2: string;
}

export interface ThemePreset {
  id: string;
  name: string;
  detail: string;
  base: Theme;
  style: ThemeStyle;
  accent: Accent;
  swatch: [string, string];
  mode: "dark" | "light";
}

export interface Ctx {
  instances: Instance[];
  active?: Instance;
  setActiveId: (id: string) => void;
  refresh: () => Promise<void>;
  accounts: AccountStore;
  setAccounts: (a: AccountStore) => void;
  refreshAccounts: () => Promise<void>;
  friends: FriendsView | null;
  setFriends: (f: FriendsView | null) => void;
  refreshFriends: () => Promise<void>;
  unread: Record<string, number>;
  refreshUnread: () => Promise<void>;
  pendingJoinFriend: string | null;
  setPendingJoinFriend: (name: string | null) => void;
  openIntro: () => void;
  theme: Theme;
  setTheme: (t: Theme) => void;
  themeStyle: ThemeStyle;
  setThemeStyle: (s: ThemeStyle) => void;
  accents: boolean;
  setAccents: (b: boolean) => void;
  accent: Accent;
  setAccent: (a: Accent) => void;
  themePreset: string | null;
  applyThemePreset: (id: string) => void;
  customThemes: CustomTheme[];
  activeCustomTheme: CustomTheme | null;
  applyCustomTheme: (theme: CustomTheme) => void;
  saveCustomTheme: (theme: CustomTheme) => void;
  deleteCustomTheme: (id: string) => void;
  shortcuts: Tab[];
  setShortcuts: (tabs: Tab[]) => void;
  openLaunch: (instanceId?: string) => void;
  createOpen: boolean;
  setCreateOpen: (open: boolean) => void;
  openCreateInstance: () => void;
  optimizedOpen: boolean;
  setOptimizedOpen: (open: boolean) => void;
  navigate: (tab: Tab) => void;
  loading: boolean;
  game: GameSession;
}
