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
export interface Account { id: string; name: string; kind: "offline" | "microsoft"; uuid: string; hasPassword: boolean }
export interface AccountStore { accounts: Account[]; active: string | null }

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
}

export type ContentKind = "mod" | "resourcepack" | "shader";
export interface InstalledEntry {
  kind: ContentKind;
  projectId: string;
  versionId: string;
  filename: string;
  sha1: string;
  sha512: string;
}
export type InstallResult = "installed" | "updated" | "skipped";

export const api = {
  listInstances: () => invoke<Instance[]>("list_instances"),
  createInstance: (name: string, mcVersion: string, loader: Loader, loaderVersion: string | null = null) =>
    invoke<Instance>("create_instance", { name, mcVersion, loader, loaderVersion }),
  updateInstance: (instance: Instance) => invoke<void>("update_instance", { instance }),
  duplicateInstance: (id: string) => invoke<Instance>("duplicate_instance", { id }),
  deleteInstance: (id: string) => invoke<void>("delete_instance", { id }),

  listAccounts: () => invoke<AccountStore>("list_accounts"),
  addOffline: (name: string, password?: string) =>
    invoke<AccountStore>("add_offline_account", { name, password: password || null }),
  setActive: (id: string, password?: string) =>
    invoke<AccountStore>("set_active_account", { id, password: password || null }),
  removeAccount: (id: string, password?: string) =>
    invoke<AccountStore>("remove_account", { id, password: password || null }),
  changePassword: (id: string, currentPassword?: string, newPassword?: string) =>
    invoke<AccountStore>("change_account_password", {
      id, currentPassword: currentPassword || null, newPassword: newPassword || null,
    }),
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

  checkDownload: (instanceId: string, kind: string, projectId: string, versionId: string, sha512?: string) =>
    invoke<{ status: "skip" | "swap" | "download"; filename?: string }>("check_download", {
      instanceId, kind, projectId, versionId, sha512,
    }),

  minecraftVersions: <T>() => invoke<T[]>("minecraft_versions"),
  minecraftNews: <T>() => invoke<T[]>("minecraft_news"),

  modrinthSearch: <T>(a: {
    query: string; projectType: string; mc?: string; loaders?: string[];
    sort: string; offset: number; limit?: number;
  }) => invoke<{ hits: T[]; total_hits: number }>("modrinth_search", a),
  modrinthVersions: <T>(projectId: string, mc?: string, loaders?: string[]) =>
    invoke<T[]>("modrinth_versions", { projectId, mc, loaders }),
  resolveModrinth: <T>(projectId: string, mc: string, loaders: string[], installed: string[]) =>
    invoke<T[]>("resolve_modrinth", { projectId, mc, loaders, installed }),

  launchGame: (instanceId: string, playerName: string, playerUuid: string, playerPassword?: string) =>
    invoke<void>("launch_game", { instanceId, playerName, playerUuid, playerPassword: playerPassword || null }),
  stopGame: (instanceId: string) => invoke<void>("stop_game", { instanceId }),
  runningInstances: () => invoke<string[]>("running_instances"),
  openUrl: (url: string) => invoke<void>("open_url", { url }),

  installContent: (a: {
    instanceId: string; kind: ContentKind; projectId: string; versionId: string;
    url: string; filename: string; sha1?: string; sha512?: string; size?: number;
  }) => invoke<InstallResult>("install_content", a),
  listInstalled: (instanceId: string) => invoke<InstalledEntry[]>("list_installed", { instanceId }),
  removeContent: (instanceId: string, kind: ContentKind, filename: string) =>
    invoke<void>("remove_content", { instanceId, kind, filename }),
  installMrpack: (url: string, name?: string) => invoke<Instance>("install_mrpack", { url, name }),
  importInstance: (path: string) => invoke<Instance>("import_instance", { path }),
  exportInstance: (instanceId: string, path: string, format: "zip" | "mrpack") =>
    invoke<void>("export_instance", { instanceId, path, format }),
};

export const fileBytes = async (f: File) => Array.from(new Uint8Array(await f.arrayBuffer()));
