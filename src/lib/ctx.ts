import type { AccountStore, FriendsView, Instance } from "./api";
import type { GameSession } from "./game";

export type Tab = "Home" | "Instances" | "Skins" | "Friends" | "Accounts" | "Settings";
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
  friends: FriendsView | null;
  setFriends: (f: FriendsView | null) => void;
  refreshFriends: () => Promise<void>;
  hostedWorld: string | null;
  unread: Record<string, number>;
  refreshUnread: () => Promise<void>;
  pendingJoinCode: string | null;
  setPendingJoinCode: (code: string | null) => void;
  openIntro: () => void;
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
