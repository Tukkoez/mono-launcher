import type { Account, Friend } from "../lib/api";
import { useAccountSkin, useFriendSkin } from "../lib/skins";
import { PlayerAvatar } from "./PlayerAvatar";

/** Player head for a Mono Account, preferring the cached custom skin. */
export function AccountAvatar({ account, size, placeholder = "steve" }: {
  account?: Account | null;
  size?: "small" | "large";
  placeholder?: "steve" | "none";
}) {
  const skin = useAccountSkin(account);
  if (!account) return <PlayerAvatar size={size} placeholder="none" />;
  return <PlayerAvatar size={size} placeholder={placeholder} skinData={skin?.data ?? null} />;
}

/** Player head for a friend, loading their public skin when they have one. */
export function FriendAvatarView({ friend, skinData, size }: {
  friend?: Friend | null;
  skinData?: string | null;
  size?: "small" | "large";
}) {
  const fetched = useFriendSkin(skinData === undefined ? friend : null);
  return <PlayerAvatar size={size} skinData={skinData ?? fetched?.data ?? null} />;
}
