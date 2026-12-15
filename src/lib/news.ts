import { api } from "./api";

export interface NewsItem {
  id: string;
  title: string;
  summary: string;
  date: string;
  kind: string;
  image?: string;
  link?: string;
}

let cached: NewsItem[] | null = null;

/**
 * The latest Minecraft news, Java Edition stories first. Rust fetches and
 * caches the feed; the webview only receives the three items it renders.
 */
export async function loadNews(): Promise<NewsItem[]> {
  if (cached?.length) return cached;
  const items = await api.minecraftNews<NewsItem>();
  if (!items.length) throw new Error("Mojang returned no news");
  cached = items;
  return items;
}
