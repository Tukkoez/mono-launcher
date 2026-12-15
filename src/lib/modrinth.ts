import { api, type Loader } from "./api";

export type ProjectType = "mod" | "modpack" | "resourcepack" | "shader";
export type SortIndex = "relevance" | "downloads" | "follows" | "newest" | "updated";

export interface Hit {
  project_id: string;
  slug: string;
  title: string;
  description: string;
  author: string;
  icon_url: string | null;
  downloads: number;
  follows: number;
  categories: string[];
  project_type: string;
}

export interface MrFile {
  url: string;
  filename: string;
  primary: boolean;
  size?: number;
  hashes: { sha1?: string; sha512?: string };
}

export interface MrVersion {
  id: string;
  project_id: string;
  name: string;
  version_number: string;
  game_versions: string[];
  loaders: string[];
  files: MrFile[];
  dependencies: { project_id: string | null; version_id: string | null; dependency_type: string }[];
}

/** Quilt runs most Fabric mods, so both are searched for Quilt instances. */
export function loaderFilters(loader: Loader): string[] {
  if (loader === "vanilla") return [];
  if (loader === "quilt") return ["quilt", "fabric"];
  return [loader];
}

/** Search Modrinth in Rust; the webview only receives the page it renders. */
export async function searchProjects(o: {
  query: string; type: ProjectType; mc?: string; loaders?: string[];
  sort: SortIndex; offset: number; limit?: number;
}) {
  return api.modrinthSearch<Hit>({
    query: o.query,
    projectType: o.type,
    mc: o.mc,
    loaders: o.loaders,
    sort: o.sort,
    offset: o.offset,
    limit: o.limit,
  });
}

export function projectVersions(projectId: string, mc?: string, loaders?: string[]) {
  return api.modrinthVersions<MrVersion>(projectId, mc, loaders);
}

export const primaryFile = (v: MrVersion) => v.files.find((f) => f.primary) ?? v.files[0];

/** The newest compatible version of a project plus every required dependency (up to 3 levels deep). */
export async function resolveWithDeps(
  projectId: string, mc: string, loaders: string[], alreadyInstalled: Set<string>,
): Promise<MrVersion[]> {
  return api.resolveModrinth<MrVersion>(projectId, mc, loaders, [...alreadyInstalled]);
}

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
export const compactNumber = (n: number) => compact.format(n);
