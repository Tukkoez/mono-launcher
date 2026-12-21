import { useEffect, useRef } from "react";
import { skinDataUrl } from "../lib/skins";

export function PlayerAvatar({ size, placeholder = "steve", skinData }: {
  size?: "small" | "large";
  placeholder?: "steve" | "none";
  /** Base64 64x64 PNG data; renders the face instead of the default Steve head. */
  skinData?: string | null;
}) {
  const none = placeholder === "none";
  return (
    <span className={`avatar${size ? ` ${size}` : ""}${none ? " placeholder" : ""}${skinData && !none ? " has-skin" : ""}`} aria-hidden="true">
      {none ? <UserSilhouette /> : skinData ? (
        <span className="skin-face"><img src={skinDataUrl(skinData)} alt="" draggable={false} /></span>
      ) : <SteveHead />}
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

type Rect = [number, number, number, number];

// Front/back faces of the 64x64 skin layout, base + hat/jacket overlay.
const PARTS: Record<"front" | "back", { x: number; y: number; w: number; h: number; base: Rect; overlay: Rect; slimW?: number; slimBase?: Rect; slimOverlay?: Rect }[]> = {
  front: [
    { x: 4, y: 20, w: 4, h: 12, base: [4, 20, 4, 12], overlay: [4, 36, 4, 12] },      // right leg
    { x: 8, y: 20, w: 4, h: 12, base: [20, 52, 4, 12], overlay: [4, 52, 4, 12] },     // left leg
    { x: 0, y: 8, w: 4, h: 12, base: [44, 20, 4, 12], overlay: [44, 36, 4, 12], slimW: 3, slimBase: [44, 20, 3, 12], slimOverlay: [44, 36, 3, 12] }, // right arm
    { x: 12, y: 8, w: 4, h: 12, base: [36, 52, 4, 12], overlay: [52, 52, 4, 12], slimW: 3, slimBase: [36, 52, 3, 12], slimOverlay: [52, 52, 3, 12] }, // left arm
    { x: 4, y: 8, w: 8, h: 12, base: [20, 20, 8, 12], overlay: [20, 36, 8, 12] },     // body
    { x: 4, y: 0, w: 8, h: 8, base: [8, 8, 8, 8], overlay: [40, 8, 8, 8] },           // head
  ],
  back: [
    { x: 4, y: 20, w: 4, h: 12, base: [12, 20, 4, 12], overlay: [12, 36, 4, 12] },    // right leg
    { x: 8, y: 20, w: 4, h: 12, base: [28, 52, 4, 12], overlay: [12, 52, 4, 12] },    // left leg
    { x: 0, y: 8, w: 4, h: 12, base: [52, 20, 4, 12], overlay: [52, 36, 4, 12], slimW: 3, slimBase: [53, 20, 3, 12], slimOverlay: [53, 36, 3, 12] }, // right arm
    { x: 12, y: 8, w: 4, h: 12, base: [44, 52, 4, 12], overlay: [60, 52, 4, 12], slimW: 3, slimBase: [45, 52, 3, 12], slimOverlay: [61, 52, 3, 12] }, // left arm
    { x: 4, y: 8, w: 8, h: 12, base: [32, 20, 8, 12], overlay: [32, 36, 8, 12] },     // body
    { x: 4, y: 0, w: 8, h: 8, base: [24, 8, 8, 8], overlay: [56, 8, 8, 8] },          // head
  ],
};

/** Draws a crisp front/back 2D Minecraft skin preview from a 64x64 PNG. */
export function SkinPreview({ data, model = "classic", view = "front", height = 220, className }: {
  data: string;
  model?: string;
  view?: "front" | "back";
  height?: number;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      const scale = 8;
      const w = 16 * scale;
      const h = 32 * scale;
      canvas.width = w;
      canvas.height = h;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, w, h);
      const slim = model.toLowerCase() === "slim";
      const draw = (rect: Rect, dx: number, dy: number, dw: number, dh: number) => {
        const [sx, sy, sw, sh] = rect;
        const maxW = Math.min(sw, 64 - sx);
        const maxH = Math.min(sh, 64 - sy);
        if (maxW <= 0 || maxH <= 0) return;
        ctx.drawImage(img, sx, sy, maxW, maxH, dx * scale, dy * scale, (maxW / sw) * dw * scale, (maxH / sh) * dh * scale);
      };
      for (const part of PARTS[view]) {
        if (slim && part.slimW && part.slimBase && part.slimOverlay) {
          const slimW = part.w === 4 ? 3 : part.w;
          const x = part.x === 0 ? 1 : part.x === 12 ? 9 : part.x;
          draw(part.slimBase, x, part.y, slimW, part.h);
          draw(part.slimOverlay, x, part.y, slimW, part.h);
        } else {
          draw(part.base, part.x, part.y, part.w, part.h);
          draw(part.overlay, part.x, part.y, part.w, part.h);
        }
      }
    };
    img.src = skinDataUrl(data);
    return () => { cancelled = true; };
  }, [data, model, view]);

  return (
    <canvas
      ref={ref}
      className={className ? `skin-preview-canvas ${className}` : "skin-preview-canvas"}
      style={{ height, width: height / 2 }}
      aria-label={`Minecraft player skin (${view} view)`}
      role="img"
    />
  );
}
