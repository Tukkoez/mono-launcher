import { invoke } from "@tauri-apps/api/core";

export type Loader = "vanilla" | "mono" | "fabric" | "quilt" | "forge" | "neoforge";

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
  viewDistance: number;
  simulationDistance: number;
  optimizedPack: boolean;
}
export interface Account {
  id: string;
                                 
  name: string;
                                                                        
  email: string;
  kind: "mono" | "microsoft";
                                                                       
  uuid: string;
                                                                         
  minecraftName: string;
                                                                                                    
  signedIn: boolean;
                             
  skinModel: string;
  skinUpdatedAt: number;
                                                                                 
  hasSkin: boolean;
  capeUpdatedAt: number;
                                                                                 
  hasCape: boolean;
}
export interface SkinView { data: string; model: string; updatedAt: number }
export interface CapeView { data: string; updatedAt: number }
export interface LegacyAccount { id: string; name: string; uuid: string }
export interface AccountStore { accounts: Account[]; active: string | null; legacy: LegacyAccount[] }

                                                                                                 
export interface Friend {
  name: string;
  minecraftName: string;
  online: boolean;
  hosting: boolean;
  host: string | null;
  skinModel: string;
  skinUpdatedAt: number;
  capeUpdatedAt?: number;
}
                                                                                 
export interface FriendsView { friends: Friend[]; incoming: string[]; outgoing: string[] }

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
  address: string | null;
  joining: boolean;
  loggedIn: boolean;
  username: string | null;
  backend: string | null;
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

export interface CuratedMod {
  slug: string;
  name: string;
  role: string;
}
export interface OptimizedPackInfo {
  mcVersion: string;
  loader: Loader;
  mods: CuratedMod[];
}
export interface InstalledPackMod {
  name: string;
  version: string;
  role: string;
}
export interface OptimizedPackResult {
  instance: Instance;
  mods: InstalledPackMod[];
  modCount: number;
  jvmArgs: string;
}
                                                                       
export interface TaskProgress {
  id: string;
  label: string;
  done: number;
  total: number;
}

export interface LauncherSettings {
  welcomeSeen: boolean;
}

export interface BootstrapPayload {
  instances: Instance[];
  accounts: AccountStore;
  settings: LauncherSettings;
}

export interface UpdateInfo {
  current: string;
  latest: string;
  available: boolean;
  url: string;
  notes: string;
  publishedAt: string;
                                                                                
  selfUpdate: boolean;
}

export const api = {
  bootstrap: () => invoke<BootstrapPayload>("bootstrap"),
  listInstances: () => invoke<Instance[]>("list_instances"),
  createInstance: (name: string, mcVersion: string, loader: Loader, loaderVersion: string | null = null) =>
    invoke<Instance>("create_instance", { name, mcVersion, loader, loaderVersion }),
  updateInstance: (instance: Instance) => invoke<void>("update_instance", { instance }),
  duplicateInstance: (id: string) => invoke<Instance>("duplicate_instance", { id }),
  deleteInstance: (id: string) => invoke<void>("delete_instance", { id }),

  listAccounts: () => invoke<AccountStore>("list_accounts"),
                                                                                      
  refreshAccountProfile: (id: string) =>
    invoke<AccountStore>("refresh_account_profile", { id }),
  logoutAccount: (id: string) => invoke<AccountStore>("logout_account", { id }),
  removeAccount: (id: string) => invoke<AccountStore>("remove_account", { id }),
                                                                                  
  googleSignIn: (username?: string) =>
    invoke<AccountStore>("google_sign_in", { username: username ?? null }),
                                                                                       
  cancelGoogleSignIn: () => invoke<void>("cancel_google_sign_in"),
                                                                               
  updateMinecraftName: (id: string, name: string) =>
    invoke<AccountStore>("update_minecraft_name", { id, name }),
                                                 
  getAccountSkin: (id: string) => invoke<SkinView | null>("get_account_skin", { id }),
                                                                
  getPublicSkin: (name: string) => invoke<SkinView | null>("get_public_skin", { name }),
                                                          
  setAccountSkin: (id: string, data: string, model: string) =>
    invoke<AccountStore>("set_account_skin", { id, data, model }),
  removeAccountSkin: (id: string) => invoke<AccountStore>("remove_account_skin", { id }),
                                                 
  getAccountCape: (id: string) => invoke<CapeView | null>("get_account_cape", { id }),
                                                                
  getPublicCape: (name: string) => invoke<CapeView | null>("get_public_cape", { name }),
                                        
  setAccountCape: (id: string, data: string) =>
    invoke<AccountStore>("set_account_cape", { id, data }),
  removeAccountCape: (id: string) => invoke<AccountStore>("remove_account_cape", { id }),
                                                                                                 
  syncActiveSkin: () => invoke<AccountStore>("sync_active_skin"),

  listFriends: () => invoke<FriendsView>("list_friends"),
  requestFriend: (username: string) => invoke<FriendsView>("request_friend", { username }),
  acceptFriend: (name: string) => invoke<FriendsView>("accept_friend", { name }),
  removeFriend: (name: string) => invoke<FriendsView>("remove_friend", { name }),
  listMessages: (friendName: string, after = 0) =>
    invoke<MessagesView>("list_messages", { friendName, after }),
  sendMessage: (friendName: string, kind: "text" | "voice", body: string, durationMs = 0) =>
    invoke<ChatMessage>("send_message", { friendName, kind, body, durationMs }),
  markMessagesRead: (friendName: string) =>
    invoke<void>("mark_messages_read", { friendName }),
  unreadMessages: () => invoke<UnreadView>("unread_messages"),

  worldStatus: (instanceId: string) => invoke<WorldStatus>("world_status", { instanceId }),
  hostWorld: (instanceId: string) => invoke<WorldStatus>("host_world", { instanceId }),
  joinWorld: (instanceId: string, friendName: string) =>
    invoke<WorldStatus>("join_world", { instanceId, friendName }),
  stopWorld: (instanceId: string) => invoke<WorldStatus>("stop_world", { instanceId }),

  optimizeInstance: (instanceId: string) => invoke<BoostResult>("optimize_instance", { instanceId }),
  optimizedPackInfo: () => invoke<OptimizedPackInfo>("optimized_pack_info"),
  createOptimizedModpack: (name: string, ramMb: number, viewDistance: number, simulationDistance: number) =>
    invoke<OptimizedPackResult>("create_optimized_modpack", { name, ramMb, viewDistance, simulationDistance }),

  getSettings: () => invoke<LauncherSettings>("get_settings"),
  saveSettings: (settings: LauncherSettings) => invoke<LauncherSettings>("save_settings", { settings }),
  checkUpdate: () => invoke<UpdateInfo>("check_update"),
  installUpdate: () => invoke<void>("install_update"),
  restartApp: () => invoke<void>("restart_app"),

  minecraftVersions: <T>() => invoke<T[]>("minecraft_versions"),
  minecraftNews: <T>() => invoke<T[]>("minecraft_news"),

  launchGame: (instanceId: string, playerName: string, playerUuid: string, joinFriend: string | null = null) =>
    invoke<void>("launch_game", { instanceId, playerName, playerUuid, joinFriend }),
  stopGame: (instanceId: string) => invoke<void>("stop_game", { instanceId }),
  runningInstances: () => invoke<string[]>("running_instances"),
  openUrl: (url: string) => invoke<void>("open_url", { url }),

  importInstance: (path: string) => invoke<Instance>("import_instance", { path }),
  exportInstance: (instanceId: string, path: string, format: "zip" | "mrpack" = "zip") =>
    invoke<void>("export_instance", { instanceId, path, format }),
                                                                                     
  openInstanceFolder: (id: string, folder: string = "root") =>
    invoke<void>("open_instance_folder", { id, folder }),
};
