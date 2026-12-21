import { useEffect, useState } from "react";
import { api, type Account, type Friend, type SkinView } from "./api";

const cache = new Map<string, Promise<SkinView | null>>();

function loadCached(key: string, loader: () => Promise<SkinView | null>) {
  let pending = cache.get(key);
  if (!pending) {
    pending = loader().catch(() => null);
    cache.set(key, pending);
    // A failed lookup is retried next time.
    pending.then((value) => {
      if (!value) cache.delete(key);
    });
  }
  return pending;
}

export function skinDataUrl(data: string) {
  return data.startsWith("data:") ? data : `data:image/png;base64,${data}`;
}

/** Cached skin for a Mono Account, keyed by id + revision. */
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
    loadCached(key, () => api.getAccountSkin(account.id)).then((value) => {
      if (alive) setSkin(value);
    });
    return () => { alive = false; };
  }, [key, account?.id, account?.hasSkin]);
  return skin;
}

/** Public skin for a friend, keyed by Minecraft name + revision. */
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
    loadCached(key, () => api.getPublicSkin(lookup)).then((value) => {
      if (alive) setSkin(value);
    });
    return () => { alive = false; };
  }, [key, lookup]);
  return skin;
}
