import type { AccountStore, FriendsView, Instance } from "./api";
import type { GameSession } from "./game";

export type Tab = "Home" | "Instances" | "Friends" | "Accounts" | "Settings";
export type Theme = "dark" | "light";
export type Accent = "green" | "aqua" | "violet" | "amber";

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
  accents: boolean;
  setAccents: (b: boolean) => void;
  accent: Accent;
  setAccent: (a: Accent) => void;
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
