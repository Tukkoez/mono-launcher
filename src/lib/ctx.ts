import type { AccountStore, Instance } from "./api";
import type { GameSession } from "./game";

export type Tab = "Home" | "Instances" | "Mods" | "Skins" | "Accounts" | "Settings";
export type Theme = "dark" | "light";
export type Accent = "green" | "aqua" | "violet" | "amber";

export interface Ctx {
  instances: Instance[];
  active?: Instance;
  setActiveId: (id: string) => void;
  refresh: () => Promise<void>;
  accounts: AccountStore;
  setAccounts: (a: AccountStore) => void;
  skinHeads: Record<string, string>;
  capeUrls: Record<string, string>;
  refreshSkins: () => void;
  theme: Theme;
  setTheme: (t: Theme) => void;
  accents: boolean;
  setAccents: (b: boolean) => void;
  accent: Accent;
  setAccent: (a: Accent) => void;
  openLaunch: (instanceId?: string) => void;
  createOpen: boolean;
  setCreateOpen: (open: boolean) => void;
  openCreateInstance: () => void;
  navigate: (tab: Tab) => void;
  loading: boolean;
  game: GameSession;
}
