import type { Account, Friend } from "../lib/api";
import { useAccountCape, useAccountSkin, useFriendCape, useFriendSkin } from "../lib/skins";
import { PlayerAvatar, SkinPreview } from "./PlayerAvatar";

                                                                         
export function AccountAvatar({ account, size, placeholder = "steve" }: {
  account?: Account | null;
  size?: "small" | "large";
  placeholder?: "steve" | "none";
}) {
  const skin = useAccountSkin(account);
  if (!account) return <PlayerAvatar size={size} placeholder="none" />;
  return <PlayerAvatar size={size} placeholder={placeholder} skinData={skin?.data ?? null} />;
}

                                                                              
export function FriendAvatarView({ friend, skinData, size }: {
  friend?: Friend | null;
  skinData?: string | null;
  size?: "small" | "large";
}) {
  const fetched = useFriendSkin(skinData === undefined ? friend : null);
  return <PlayerAvatar size={size} skinData={skinData ?? fetched?.data ?? null} />;
}

                                                                                 
export function AccountDoll({ account, model, view = "front", height = 220, className }: {
  account?: Account | null;
  model?: string;
  view?: "front" | "back";
  height?: number;
  className?: string;
}) {
  const skin = useAccountSkin(account);
  const cape = useAccountCape(account);
  if (!skin) return <PlayerAvatar size="large" placeholder={account ? "steve" : "none"} />;
  return (
    <SkinPreview
      data={skin.data}
      model={model ?? skin.model ?? account?.skinModel ?? "classic"}
      capeData={cape?.data ?? null}
      view={view}
      height={height}
      className={className}
    />
  );
}

                                                                                  
export function FriendDoll({ friend, skinData, capeData, view = "front", height = 220, className }: {
  friend?: Friend | null;
  skinData?: string | null;
  capeData?: string | null;
  view?: "front" | "back";
  height?: number;
  className?: string;
}) {
  const skin = useFriendSkin(skinData === undefined ? friend : null);
  const cape = useFriendCape(capeData === undefined ? friend : null);
  const data = skinData ?? skin?.data ?? null;
  const capeValue = capeData ?? cape?.data ?? null;
  if (!data) return <PlayerAvatar size="large" />;
  return (
    <SkinPreview
      data={data}
      model={friend?.skinModel ?? skin?.model ?? "classic"}
      capeData={capeValue}
      view={view}
      height={height}
      className={className}
    />
  );
}
