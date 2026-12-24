import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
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

let cachedDefaultSkin: string | null = null;

/**
 * A lightweight 64x64 default "Steve" style skin so the 3D viewer always has a
 * full texture to sample, even before an account has uploaded a custom skin.
 */
export function defaultSkinData(): string {
  if (cachedDefaultSkin) return cachedDefaultSkin;
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  const fill = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  const skin = "#b5835a";
  const skinShade = "#9a6843";
  const hair = "#2b1d14";
  const hairLight = "#3a281a";
  const shirt = "#1d9a9a";
  const shirtShade = "#167d7d";
  const pants = "#3b4090";
  const pantsShade = "#2e3374";
  const shoe = "#5b5b62";

  // Head base
  fill(8, 0, 8, 8, hair);
  fill(16, 0, 8, 8, hair);
  fill(0, 8, 8, 8, hair);
  fill(16, 8, 8, 8, hair);
  fill(24, 8, 8, 8, hair);
  fill(8, 8, 8, 8, skin);
  fill(8, 8, 8, 2, hairLight);
  fill(8, 10, 1, 2, hair);
  fill(15, 10, 1, 2, hair);
  fill(9, 11, 1, 1, "#e9e9e9");
  fill(10, 11, 1, 1, "#4a63a8");
  fill(13, 11, 1, 1, "#4a63a8");
  fill(14, 11, 1, 1, "#e9e9e9");
  fill(11, 12, 2, 1, skinShade);
  fill(10, 13, 4, 1, "#70412f");
  fill(11, 14, 2, 1, skinShade);
  fill(8, 14, 8, 2, skinShade);

  // Body base
  fill(20, 16, 8, 4, shirt);
  fill(28, 16, 8, 4, shirtShade);
  fill(16, 20, 4, 12, shirtShade);
  fill(28, 20, 4, 12, shirtShade);
  fill(32, 20, 8, 12, shirt);
  fill(20, 20, 8, 12, shirt);
  fill(20, 29, 8, 3, pantsShade);

  // Right arm base
  fill(44, 16, 4, 4, skin);
  fill(48, 16, 4, 4, skinShade);
  fill(40, 20, 4, 12, skinShade);
  fill(48, 20, 4, 12, skinShade);
  fill(52, 20, 4, 12, skin);
  fill(44, 20, 4, 4, shirt);
  fill(44, 24, 4, 8, skin);

  // Left arm base
  fill(36, 48, 4, 4, skin);
  fill(40, 48, 4, 4, skinShade);
  fill(32, 52, 4, 12, skinShade);
  fill(40, 52, 4, 12, skinShade);
  fill(44, 52, 4, 12, skin);
  fill(36, 52, 4, 4, shirt);
  fill(36, 56, 4, 8, skin);

  // Right leg base
  fill(4, 16, 4, 4, pants);
  fill(8, 16, 4, 4, pantsShade);
  fill(0, 20, 4, 12, pantsShade);
  fill(8, 20, 4, 12, pantsShade);
  fill(12, 20, 4, 12, pants);
  fill(4, 20, 4, 12, pants);
  fill(4, 29, 4, 3, shoe);

  // Left leg base
  fill(20, 48, 4, 4, pants);
  fill(24, 48, 4, 4, pantsShade);
  fill(16, 52, 4, 12, pantsShade);
  fill(24, 52, 4, 12, pantsShade);
  fill(28, 52, 4, 12, pants);
  fill(20, 52, 4, 12, pants);
  fill(20, 61, 4, 3, shoe);

  cachedDefaultSkin = canvas.toDataURL("image/png");
  return cachedDefaultSkin;
}

type Rect = [number, number, number, number];
type FaceKey = "front" | "back" | "right" | "left" | "top" | "bottom";

const FACE_KEYS: FaceKey[] = ["front", "back", "right", "left", "top", "bottom"];

interface PartDef {
  id: string;
  /** Center x in skin pixels inside the 16-wide model box. */
  cx: number;
  /** Center y in skin pixels inside the 32-tall model box. */
  cy: number;
  w: number;
  baseW: number;
  h: number;
  d: number;
  base: Record<FaceKey, Rect>;
  overlay: Record<FaceKey, Rect>;
}

function partDef(
  id: string,
  cx: number,
  cy: number,
  w: number,
  baseW: number,
  h: number,
  d: number,
  base: Record<FaceKey, Rect>,
  overlay: Record<FaceKey, Rect>,
): PartDef {
  return { id, cx, cy, w, baseW, h, d, base, overlay };
}

function boxUv(u: number, v: number, dx: number, dy: number, dz: number): Record<FaceKey, Rect> {
  // Standard Minecraft box unwrap: right, front, left, back side strip in a row.
  return {
    front: [u + dz, v + dz, dx, dy],
    back: [u + dz + dx + dz, v + dz, dx, dy],
    right: [u, v + dz, dz, dy],
    left: [u + dz + dx, v + dz, dz, dy],
    top: [u + dz, v, dx, dz],
    bottom: [u + dz + dx, v, dx, dz],
  };
}

function makeParts(slim: boolean): PartDef[] {
  const armW = slim ? 3 : 4;
  return [
    partDef("head", 8, 4, 8, 8, 8, 8, boxUv(0, 0, 8, 8, 8), boxUv(32, 0, 8, 8, 8)),
    partDef("body", 8, 14, 8, 8, 12, 4, boxUv(16, 16, 8, 12, 4), boxUv(16, 32, 8, 12, 4)),
    partDef("arm-right", 4 - armW / 2, 14, armW, 4, 12, 4,
      boxUv(40, 16, armW, 12, 4), boxUv(40, 32, armW, 12, 4)),
    partDef("arm-left", 12 + armW / 2, 14, armW, 4, 12, 4,
      boxUv(32, 48, armW, 12, 4), boxUv(48, 48, armW, 12, 4)),
    partDef("leg-right", 6, 26, 4, 4, 12, 4, boxUv(0, 16, 4, 12, 4), boxUv(0, 32, 4, 12, 4)),
    partDef("leg-left", 10, 26, 4, 4, 12, 4, boxUv(16, 48, 4, 12, 4), boxUv(0, 48, 4, 12, 4)),
  ];
}

function faceGeometry(part: PartDef, key: FaceKey): { w: number; h: number; rotation: string; z: number } {
  switch (key) {
    case "front":
      return { w: part.w, h: part.h, rotation: "", z: (part.d / 2) * 1 };
    case "back":
      return { w: part.w, h: part.h, rotation: "rotateY(180deg)", z: (part.d / 2) * 1 };
    case "right":
      return { w: part.d, h: part.h, rotation: "rotateY(-90deg)", z: part.w / 2 };
    case "left":
      return { w: part.d, h: part.h, rotation: "rotateY(90deg)", z: part.w / 2 };
    case "top":
      return { w: part.w, h: part.d, rotation: "rotateX(90deg)", z: part.h / 2 };
    case "bottom":
      return { w: part.w, h: part.d, rotation: "rotateX(-90deg)", z: part.h / 2 };
  }
}

/**
 * Dependency-free CSS 3D Minecraft player preview rendered from a 64x64 skin
 * and optional 64x32 cape. Drag to rotate, or use the Front / Back / Reset
 * buttons. Uses background UV sampling so layers stay crisp at any size.
 */
export function SkinPreview({
  data,
  model = "classic",
  view = "front",
  height = 220,
  className,
  capeData,
  interactive = true,
  showControls = true,
  unit: unitProp,
}: {
  data: string;
  model?: string;
  view?: "front" | "back";
  height?: number;
  className?: string;
  /** Base64 64x32 cape data, rendered behind the body. */
  capeData?: string | null;
  interactive?: boolean;
  showControls?: boolean;
  /** Pixels per skin pixel; derived from height when omitted. */
  unit?: number;
}) {
  const initialYaw = view === "back" ? 180 : -24;
  const initialPitch = view === "back" ? 4 : 6;
  const [yaw, setYaw] = useState(initialYaw);
  const [pitch, setPitch] = useState(initialPitch);
  const dragRef = useRef<{ x: number; y: number; yaw: number; pitch: number; id: number } | null>(null);

  useEffect(() => {
    setYaw(view === "back" ? 180 : -24);
    setPitch(view === "back" ? 4 : 6);
  }, [view]);

  const slim = model.toLowerCase() === "slim";
  const parts = useMemo(() => makeParts(slim), [slim]);
  const unit = unitProp ?? Math.max(3.6, Math.min(9, height / 36));
  const skinUrl = useMemo(() => skinDataUrl(data || defaultSkinData()), [data]);
  const capeUrl = useMemo(() => (capeData ? skinDataUrl(capeData) : null), [capeData]);
  const modelH = 32 * unit;
  const modelW = 16 * unit;

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* synthetic or inactive pointer */ }
    dragRef.current = { x: e.clientX, y: e.clientY, yaw, pitch, id: e.pointerId };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    setYaw(drag.yaw + dx * 0.55);
    setPitch(Math.max(-55, Math.min(55, drag.pitch - dy * 0.4)));
  };
  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current && dragRef.current.id === e.pointerId) {
      dragRef.current = null;
      try { e.currentTarget.releasePointerCapture?.(e.pointerId); } catch { /* pointer already released */ }
    }
  };

  const faceStyle = (url: string, uv: Rect, fw: number, fh: number, texH: number, rotation: string, z: number): CSSProperties => {
    const [u, v, sw, sh] = uv;
    // Keep the sampled source rectangle aligned to the rendered face dims.
    const scaleX = fw / sw;
    const scaleY = fh / sh;
    const bgW = 64 * unit * scaleX;
    const bgH = texH * unit * scaleY;
    return {
      width: `${fw * unit}px`,
      height: `${fh * unit}px`,
      marginLeft: `${(-fw * unit) / 2}px`,
      marginTop: `${(-fh * unit) / 2}px`,
      backgroundImage: `url("${url}")`,
      backgroundSize: `${bgW}px ${bgH}px`,
      backgroundPosition: `${-u * unit * scaleX}px ${-v * unit * scaleY}px`,
      transform: `${rotation ? `${rotation} ` : ""}translateZ(${z}px)`,
    };
  };

  const eps = 0.55;
  const stageClass = className ? `skin3d-stage ${className}` : "skin3d-stage";

  return (
    <div className="skin3d-viewer">
      <div
        className={stageClass}
        role="img"
        aria-label={`3D Minecraft player preview (${slim ? "slim" : "classic"} model, drag to rotate)`}
        tabIndex={interactive ? 0 : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={() => { if (interactive) { setYaw(initialYaw); setPitch(initialPitch); } }}
        onKeyDown={(e) => {
          if (!interactive) return;
          if (e.key === "ArrowLeft") { e.preventDefault(); setYaw((v) => v - 12); }
          if (e.key === "ArrowRight") { e.preventDefault(); setYaw((v) => v + 12); }
          if (e.key === "ArrowUp") { e.preventDefault(); setPitch((v) => Math.max(-55, v - 8)); }
          if (e.key === "ArrowDown") { e.preventDefault(); setPitch((v) => Math.min(55, v + 8)); }
        }}
      >
        <div
          className="skin3d-model"
          style={{
            width: `${modelW}px`,
            height: `${modelH}px`,
            transform: `rotateX(${pitch}deg) rotateY(${yaw}deg)`,
          }}
        >
          {parts.map((part) => (
            <div
              key={part.id}
              className="skin3d-part"
              style={{
                left: `${part.cx * unit}px`,
                top: `${part.cy * unit}px`,
                width: `${part.w * unit}px`,
                height: `${part.h * unit}px`,
                transform: "translate(-50%, -50%)",
              }}
            >
              {FACE_KEYS.map((key) => {
                const geo = faceGeometry(part, key);
                const baseUv = part.base[key];
                const style = faceStyle(skinUrl, baseUv, geo.w, geo.h, 64, geo.rotation, geo.z * unit);
                return (
                  <span
                    key={`${part.id}-${key}-base`}
                    className="skin3d-face"
                    style={style}
                    data-face={`${part.id}:${key}:base`}
                  />
                );
              })}
              {FACE_KEYS.map((key) => {
                const geo = faceGeometry(part, key);
                const overlayUv = part.overlay[key];
                const style = faceStyle(skinUrl, overlayUv, geo.w, geo.h, 64, geo.rotation, geo.z * unit + eps);
                return (
                  <span
                    key={`${part.id}-${key}-overlay`}
                    className="skin3d-face skin3d-overlay"
                    style={style}
                    data-face={`${part.id}:${key}:overlay`}
                  />
                );
              })}
            </div>
          ))}

          {capeUrl && (
            <div
              className="skin3d-cape"
              style={{
                left: `${3 * unit}px`,
                top: `${8 * unit}px`,
                width: `${10 * unit}px`,
                height: `${16 * unit}px`,
                transform: `translateZ(${-2.7 * unit}px) rotateX(-4deg)`,
              }}
            >
              <span
                className="skin3d-face cape-outside"
                style={{
                  left: 0,
                  top: 0,
                  width: "100%",
                  height: "100%",
                  marginLeft: 0,
                  marginTop: 0,
                  backgroundImage: `url("${capeUrl}")`,
                  backgroundSize: `${64 * unit}px ${32 * unit}px`,
                  backgroundPosition: `${-1 * unit}px ${-1 * unit}px`,
                  transform: "rotateY(180deg) translateZ(-1px)",
                }}
                data-face="cape:outside"
              />
              <span
                className="skin3d-face cape-inside"
                style={{
                  left: 0,
                  top: 0,
                  width: "100%",
                  height: "100%",
                  marginLeft: 0,
                  marginTop: 0,
                  backgroundImage: `url("${capeUrl}")`,
                  backgroundSize: `${64 * unit}px ${32 * unit}px`,
                  backgroundPosition: `${-12 * unit}px ${-1 * unit}px`,
                  transform: "translateZ(1px)",
                }}
                data-face="cape:inside"
              />
            </div>
          )}
        </div>
        {interactive && <span className="skin3d-hint">Drag to rotate</span>}
      </div>
      {showControls && interactive && (
        <div className="skin3d-controls">
          <button type="button" className="skin3d-btn" onClick={() => { setYaw(0); setPitch(0); }}>Front</button>
          <button type="button" className="skin3d-btn" onClick={() => { setYaw(180); setPitch(0); }}>Back</button>
          <button type="button" className="skin3d-btn" onClick={() => { setYaw(initialYaw); setPitch(initialPitch); }}>Reset</button>
        </div>
      )}
    </div>
  );
}

/** Draws a crisp 64x32 cape swatch (front/outside or back/inside face). */
export function CapePreview({ data, view = "front", height = 160, className }: {
  data: string;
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
      canvas.width = 10 * scale;
      canvas.height = 16 * scale;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const u = view === "back" ? 12 : 1;
      ctx.drawImage(img, u, 1, 10, 16, 0, 0, 10 * scale, 16 * scale);
    };
    img.src = skinDataUrl(data);
    return () => { cancelled = true; };
  }, [data, view]);
  return (
    <canvas
      ref={ref}
      className={className ? `skin-preview-canvas cape-preview-canvas ${className}` : "skin-preview-canvas cape-preview-canvas"}
      style={{ height, width: height * (10 / 16) }}
      aria-label={`Minecraft cape (${view} face)`}
      role="img"
    />
  );
}
