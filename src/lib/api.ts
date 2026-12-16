import { invoke } from "@tauri-apps/api/core";

export type Loader = "vanilla" | "fabric" | "quilt" | "forge" | "neoforge";

export interface Instance {
  id: string;
  name: string;
  mcVersion: string;
  loader: Loader;
  loaderVersion: string;
  javaPath: string;
  jvmArgs: string;
  ramMb: number;
  bundleClientMod: boolean;
  friendHosting: boolean;
  performanceProfile: boolean;
}
export interface Account {
  id: string;
  name: string;
  kind: "mono" | "microsoft";
  uuid: string;
  /** True when this account has an unlocked in-memory session for this app run. */
  signedIn: boolean;
}
export interface LegacyAccount { id: string; name: string; uuid: string }
export interface AccountStore { accounts: Account[]; active: string | null; legacy: LegacyAccount[] }

export interface Friend {
  id: string;
  username: string;
  uuid: string;
  online: boolean;
  hosting: boolean;
  world: string | null;
  lastSeen: string;
}
export interface FriendRequest { id: string; username: string; uuid: string; createdAt: string }
export interface FriendsView { friends: Friend[]; incoming: FriendRequest[]; outgoing: FriendRequest[] }
export interface ChatMessage {
  id: string;
  from: string;
  to: string;
  kind: "text" | "voice";
  body: string;
  durationMs: number;
  createdAt: number;
  read: boolean;
}
export interface MessagesView { messages: ChatMessage[] }
export interface UnreadView { counts: Record<string, number>; total: number }
export interface WorldStatus {
  hosting: boolean;
  code: string | null;
  joining: boolean;
  licensed: boolean;
  error: string | null;
}
export interface UpdateProgress { stage: "downloading" | "installing" | "installed"; downloaded: number; total: number }

export interface BoostResult {
  instance: Instance;
  effectiveLoader: Loader;
  installed: string[];
  skipped: string[];
  jvmArgs: string;
}

export interface LauncherSettings {
  skinApi: string;
  skinApiKey: string;
  welcomeSeen: boolean;
}

export interface UpdateInfo {
  current: string;
  latest: string;
  available: boolean;
  url: string;
  notes: string;
  publishedAt: string;
  /** True when this installation can download and install the update in-app. */
  selfUpdate: boolean;
}

export const api = {
  listInstances: () => invoke<Instance[]>("list_instances"),
  createInstance: (name: string, mcVersion: string, loader: Loader, loaderVersion: string | null = null) =>
    invoke<Instance>("create_instance", { name, mcVersion, loader, loaderVersion }),
  updateInstance: (instance: Instance) => invoke<void>("update_instance", { instance }),
  duplicateInstance: (id: string) => invoke<Instance>("duplicate_instance", { id }),
  deleteInstance: (id: string) => invoke<void>("delete_instance", { id }),

  listAccounts: () => invoke<AccountStore>("list_accounts"),
  registerAccount: (username: string, password: string) =>
    invoke<AccountStore>("register_account", { username, password }),
  loginAccount: (username: string, password: string) =>
    invoke<AccountStore>("login_account", { username, password }),
  setActive: (id: string, password: string) =>
    invoke<AccountStore>("set_active_account", { id, password }),
  logoutAccount: (id: string) => invoke<AccountStore>("logout_account", { id }),
  removeAccount: (id: string) => invoke<AccountStore>("remove_account", { id }),
  changePassword: (id: string, currentPassword: string, newPassword: string) =>
    invoke<AccountStore>("change_account_password", { id, currentPassword, newPassword }),
  googleSignIn: () => invoke<AccountStore>("google_sign_in"),

  listFriends: () => invoke<FriendsView>("list_friends"),
  requestFriend: (username: string) => invoke<FriendsView>("request_friend", { username }),
  acceptFriend: (id: string) => invoke<FriendsView>("accept_friend", { id }),
  declineFriend: (id: string) => invoke<FriendsView>("decline_friend", { id }),
  removeFriend: (id: string) => invoke<FriendsView>("remove_friend", { id }),
  getFriendPresence: () => invoke<string | null>("get_friend_presence"),
  setFriendPresence: (world: string | null) =>
    invoke<string | null>("set_friend_presence", { world }),
  listMessages: (friendId: string, after = 0) =>
    invoke<MessagesView>("list_messages", { friendId, after }),
  sendMessage: (friendId: string, kind: "text" | "voice", body: string, durationMs = 0) =>
    invoke<ChatMessage>("send_message", { friendId, kind, body, durationMs }),
  markMessagesRead: (friendId: string) =>
    invoke<void>("mark_messages_read", { friendId }),
  unreadMessages: () => invoke<UnreadView>("unread_messages"),

  worldStatus: (instanceId: string) => invoke<WorldStatus>("world_status", { instanceId }),
  hostWorld: (instanceId: string) => invoke<WorldStatus>("host_world", { instanceId }),
  joinWorld: (instanceId: string, code: string) =>
    invoke<WorldStatus>("join_world", { instanceId, code }),
  stopWorld: (instanceId: string) => invoke<WorldStatus>("stop_world", { instanceId }),

  optimizeInstance: (instanceId: string) => invoke<BoostResult>("optimize_instance", { instanceId }),

  syncCsl: (instanceId: string, playerName: string, skin: number[] | null, cape: number[] | null) =>
    invoke<void>("sync_csl", { instanceId, playerName, skin, cape }),
  saveProfileSkin: (playerUuid: string, bytes: number[]) =>
    invoke<void>("save_profile_skin", { playerUuid, bytes }),
  readProfileSkin: (playerUuid: string) =>
    invoke<number[] | null>("read_profile_skin", { playerUuid }),
  saveProfileCape: (playerUuid: string, bytes: number[]) =>
    invoke<void>("save_profile_cape", { playerUuid, bytes }),
  readProfileCape: (playerUuid: string) =>
    invoke<number[] | null>("read_profile_cape", { playerUuid }),

  getSettings: () => invoke<LauncherSettings>("get_settings"),
  saveSettings: (settings: LauncherSettings) => invoke<LauncherSettings>("save_settings", { settings }),
  shareSkin: (playerName: string, playerUuid: string) =>
    invoke<{ url: string }>("share_skin", { playerName, playerUuid }),
  checkUpdate: () => invoke<UpdateInfo>("check_update"),
  installUpdate: () => invoke<void>("install_update"),
  restartApp: () => invoke<void>("restart_app"),

  minecraftVersions: <T>() => invoke<T[]>("minecraft_versions"),
  minecraftNews: <T>() => invoke<T[]>("minecraft_news"),

  launchGame: (instanceId: string, playerName: string, playerUuid: string, joinCode: string | null = null) =>
    invoke<void>("launch_game", { instanceId, playerName, playerUuid, joinCode }),
  stopGame: (instanceId: string) => invoke<void>("stop_game", { instanceId }),
  runningInstances: () => invoke<string[]>("running_instances"),
  openUrl: (url: string) => invoke<void>("open_url", { url }),

  importInstance: (path: string) => invoke<Instance>("import_instance", { path }),
  exportInstance: (instanceId: string, path: string) =>
    invoke<void>("export_instance", { instanceId, path }),
};

export const fileBytes = async (f: File) => Array.from(new Uint8Array(await f.arrayBuffer()));
