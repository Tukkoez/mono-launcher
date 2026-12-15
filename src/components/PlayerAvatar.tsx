import { useEffect, useState } from "react";

/**
 * Crop the face (and hat layer) out of a Minecraft skin so it can be used as
 * a profile picture. Supports classic 64x64, legacy 64x32 and HD skins.
 */
function useSkinHead(src?: string) {
  const [result, setResult] = useState<{ src: string; head: string }>();

  useEffect(() => {
    if (!src) return;

    let alive = true;
    const image = new Image();
    image.onload = () => {
      if (!alive) return;
      const unit = image.naturalWidth / 64;
      if (!Number.isFinite(unit) || unit < 1 || image.naturalHeight < 32 * unit) return;

      const canvas = document.createElement("canvas");
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(image, 8 * unit, 8 * unit, 8 * unit, 8 * unit, 0, 0, 64, 64);
      if (image.naturalWidth >= 64 * unit && image.naturalHeight >= 64 * unit) {
        ctx.drawImage(image, 40 * unit, 8 * unit, 8 * unit, 8 * unit, 0, 0, 64, 64);
      }
      setResult({ src, head: canvas.toDataURL("image/png") });
    };
    image.src = src;

    return () => {
      alive = false;
    };
  }, [src]);

  // Only use a crop that belongs to the current src, so switching accounts can
  // never flash the previous account's skin.
  return src && result?.src === src ? result.head : undefined;
}

export function PlayerAvatar({ src, size, placeholder = "steve" }: {
  src?: string;
  size?: "small" | "large";
  placeholder?: "steve" | "none";
}) {
  const head = useSkinHead(src);
  return (
    <span className={`avatar${size ? ` ${size}` : ""}${head ? " has-skin" : ""}${!head && placeholder === "none" ? " placeholder" : ""}`} aria-hidden="true">
      {head ? <img src={head} alt="" /> : placeholder === "none" ? <UserSilhouette /> : <SteveHead />}
    </span>
  );
}

function UserSilhouette() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" focusable="false">
      <circle cx="12" cy="8" r="3.6" />
      <path d="M4.8 20.2c.6-3.8 3.6-5.7 7.2-5.7s6.6 1.9 7.2 5.7" />
    </svg>
  );
}

function SteveHead() {
  return (
    <svg viewBox="0 0 8 8" shapeRendering="crispEdges" focusable="false">
      <rect width="8" height="8" fill="#2b1d14" />
      <rect x="1" y="2" width="6" height="5" fill="#b5835a" />
      <rect x="0" y="2" width="1" height="4" fill="#2b1d14" />
      <rect x="7" y="2" width="1" height="4" fill="#2b1d14" />
      <rect x="1" y="2" width="6" height="1" fill="#3a281a" />
      <rect x="1" y="3" width="1" height="1" fill="#e9e9e9" />
      <rect x="2" y="3" width="1" height="1" fill="#4a63a8" />
      <rect x="5" y="3" width="1" height="1" fill="#4a63a8" />
      <rect x="6" y="3" width="1" height="1" fill="#e9e9e9" />
      <rect x="3" y="4" width="2" height="1" fill="#9a6843" />
      <rect x="2" y="5" width="4" height="1" fill="#70412f" />
      <rect x="1" y="6" width="6" height="1" fill="#9a6843" />
      <rect x="2" y="7" width="4" height="1" fill="#8a5a3c" />
    </svg>
  );
}
