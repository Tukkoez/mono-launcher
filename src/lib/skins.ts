import { useEffect, useState } from "react";
import { api, type Account, type CapeView, type Friend, type SkinView } from "./api";

const skinCache = new Map<string, Promise<SkinView | null>>();
const capeCache = new Map<string, Promise<CapeView | null>>();

function loadCached<T>(cache: Map<string, Promise<T | null>>, key: string, loader: () => Promise<T | null>) {
  let pending = cache.get(key);
  if (!pending) {
    pending = loader().catch(() => null);
    cache.set(key, pending);
                                            
    pending.then((value) => {
      if (!value) cache.delete(key);
    });
  }
  return pending;
}

export function skinDataUrl(data: string) {
  return data.startsWith("data:") ? data : `data:image/png;base64,${data}`;
}

export const capeDataUrl = skinDataUrl;

                                                              
export function useAccountSkin(account?: Account | null) {
  const key = account?.hasSkin ? `account:${account.id}:${account.skinUpdatedAt}` : "";
  const [skin, setSkin] = useState<SkinView | null>(null);
  useEffect(() => {
    let alive = true;
    if (!account?.hasSkin) {
      setSkin(null);
      return;
    }
    setSkin(null);
    loadCached(skinCache, key, () => api.getAccountSkin(account.id)).then((value) => {
      if (alive) setSkin(value);
    });
    return () => { alive = false; };
  }, [key, account?.id, account?.hasSkin]);
  return skin;
}

                                                              
export function useAccountCape(account?: Account | null) {
  const key = account?.hasCape ? `account-cape:${account.id}:${account.capeUpdatedAt}` : "";
  const [cape, setCape] = useState<CapeView | null>(null);
  useEffect(() => {
    let alive = true;
    if (!account?.hasCape) {
      setCape(null);
      return;
    }
    setCape(null);
    loadCached(capeCache, key, () => api.getAccountCape(account.id)).then((value) => {
      if (alive) setCape(value);
    });
    return () => { alive = false; };
  }, [key, account?.id, account?.hasCape]);
  return cape;
}

                                                                    
export function useFriendSkin(friend?: Friend | null) {
  const lookup = friend?.minecraftName || friend?.name || "";
  const key = friend && friend.skinUpdatedAt > 0 && lookup ? `friend:${lookup.toLowerCase()}:${friend.skinUpdatedAt}` : "";
  const [skin, setSkin] = useState<SkinView | null>(null);
  useEffect(() => {
    let alive = true;
    if (!key) {
      setSkin(null);
      return;
    }
    loadCached(skinCache, key, () => api.getPublicSkin(lookup)).then((value) => {
      if (alive) setSkin(value);
    });
    return () => { alive = false; };
  }, [key, lookup]);
  return skin;
}

                                                                    
export function useFriendCape(friend?: Friend | null) {
  const lookup = friend?.minecraftName || friend?.name || "";
  const updatedAt = friend?.capeUpdatedAt ?? 0;
  const key = friend && updatedAt > 0 && lookup ? `friend-cape:${lookup.toLowerCase()}:${updatedAt}` : "";
  const [cape, setCape] = useState<CapeView | null>(null);
  useEffect(() => {
    let alive = true;
    if (!key) {
      setCape(null);
      return;
    }
    loadCached(capeCache, key, () => api.getPublicCape(lookup)).then((value) => {
      if (alive) setCape(value);
    });
    return () => { alive = false; };
  }, [key, lookup]);
  return cape;
}
