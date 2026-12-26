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

   
                                                                          
                                                                         
   
export async function loadNews(): Promise<NewsItem[]> {
  if (cached?.length) return cached;
  const items = await api.minecraftNews<NewsItem>();
  if (!items.length) throw new Error("Mojang returned no news");
  cached = items;
  return items;
}
