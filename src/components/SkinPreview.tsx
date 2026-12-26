import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { IdleAnimation, SkinViewer, WalkingAnimation } from "skinview3d";
import { skinDataUrl } from "../lib/skins";
import { defaultSkinData, SkinPreview as CssSkinPreview } from "./PlayerAvatar";

export type Layer = "hat" | "jacket" | "sleeves" | "pants";
export type Motion = "idle" | "walk";

export const DEFAULT_LAYERS: Record<Layer, boolean> = {
  hat: true,
  jacket: true,
  sleeves: true,
  pants: true,
};

const PARTS: Record<Layer, Array<"head" | "body" | "leftArm" | "rightArm" | "leftLeg" | "rightLeg">> = {
  hat: ["head"],
  jacket: ["body"],
  sleeves: ["leftArm", "rightArm"],
  pants: ["leftLeg", "rightLeg"],
};

export interface SkinPreviewHandle {
  resetCamera: () => void;
}

interface Props {
                                                                                 
  skinData?: string | null;
                                             
  capeData?: string | null;
  model?: string;
  elytra?: boolean;
  motion?: Motion;
  layers?: Record<Layer, boolean>;
  height?: number;
  className?: string;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load texture image."));
    img.src = src;
  });
}

function applyOuterLayers(viewer: SkinViewer, layers: Record<Layer, boolean>) {
  const skin = viewer.playerObject.skin;
  (Object.keys(PARTS) as Layer[]).forEach((layer) => {
    PARTS[layer].forEach((part) => {
      const bodyPart = skin[part] as { outerLayer?: { visible: boolean } };
      if (bodyPart.outerLayer) bodyPart.outerLayer.visible = Boolean(layers[layer]);
    });
  });
}

                                                                             
function hasElytraTexture(img: HTMLImageElement) {
  const probe = document.createElement("canvas");
  probe.width = 64;
  probe.height = 32;
  const probeCtx = probe.getContext("2d", { willReadFrequently: true });
  if (!probeCtx) return false;
  probeCtx.imageSmoothingEnabled = false;
  probeCtx.clearRect(0, 0, 64, 32);
  probeCtx.drawImage(img, 0, 0, 64, 32);
  try {
    const data = probeCtx.getImageData(22, 0, 24, 22).data;
    let opaque = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 8) opaque += 1;
    }
                                                                      
    return opaque > 20;
  } catch {
    return false;
  }
}

                                                                           
function drawDefaultElytra(ctx: CanvasRenderingContext2D) {
  const gradient = ctx.createLinearGradient(22, 0, 46, 22);
  gradient.addColorStop(0, "#4a4e5a");
  gradient.addColorStop(0.45, "#292c35");
  gradient.addColorStop(1, "#12141a");
  ctx.fillStyle = gradient;
  ctx.fillRect(22, 0, 24, 22);
  ctx.fillStyle = "rgba(255,255,255,.14)";
  ctx.fillRect(24, 0, 10, 1);
  ctx.fillRect(22, 2, 1, 20);
  ctx.fillStyle = "rgba(0,0,0,.32)";
  ctx.fillRect(36, 2, 1, 20);
  ctx.fillRect(26, 4, 1, 16);
  ctx.fillRect(30, 2, 1, 18);
  ctx.fillRect(40, 4, 1, 16);
}

   
                                                                        
                                                                         
                                                                            
                                                                       
                                                                   
   
async function prepareElytraTexture(capeData?: string | null): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 32;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, 64, 32);
  if (capeData) {
    try {
      const img = await loadImageElement(skinDataUrl(capeData));
      if (hasElytraTexture(img)) return skinDataUrl(capeData);
      drawDefaultElytra(ctx);
                                                                   
                                                                         
                                                                               
                                                                              
      const faces: Array<[number, number, number, number, number, number, number, number]> = [
        [1, 0, 10, 1, 24, 0, 10, 2],         
        [11, 0, 10, 1, 34, 0, 10, 2],           
        [0, 1, 1, 16, 34, 2, 2, 20],                             
        [1, 1, 10, 16, 36, 2, 10, 20],                                  
        [11, 1, 1, 16, 22, 2, 2, 20],                            
        [12, 1, 10, 16, 24, 2, 10, 20],                                
      ];
      faces.forEach(([sx, sy, sw, sh, dx, dy, dw, dh]) => {
        ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
      });
      return canvas.toDataURL("image/png");
    } catch {
                                                       
    }
  }
  drawDefaultElytra(ctx);
  return canvas.toDataURL("image/png");
}

   
                                                                           
                                                                               
               
   
export const SkinPreview = forwardRef<SkinPreviewHandle, Props>(function SkinPreview(
  {
    skinData,
    capeData,
    model = "classic",
    elytra = false,
    motion = "idle",
    layers = DEFAULT_LAYERS,
    height = 360,
    className,
  },
  ref,
) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewerRef = useRef<SkinViewer | null>(null);
  const layersRef = useRef(layers);
  const motionRef = useRef(motion);
  layersRef.current = layers;
  motionRef.current = motion;
  const [failed, setFailed] = useState(false);

  const slim = model.toLowerCase() === "slim";
  const skinUrl = useMemo(() => skinDataUrl(skinData || defaultSkinData()), [skinData]);
  const capeUrl = useMemo(() => (capeData ? skinDataUrl(capeData) : null), [capeData]);

  useImperativeHandle(ref, () => ({
    resetCamera: () => viewerRef.current?.resetCameraPose(),
  }), []);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    let viewer: SkinViewer;
    try {
      const rect = wrap.getBoundingClientRect();
      viewer = new SkinViewer({
        canvas,
        width: Math.max(1, Math.floor(rect.width || 320)),
        height: Math.max(1, Math.floor(rect.height || height)),
        fov: 40,
        pixelRatio: "match-device",
      });
    } catch (err) {
      console.error("Mono 3D skin preview could not start", err);
      setFailed(true);
      return;
    }
    viewer.controls.enablePan = false;
    viewer.controls.enableDamping = true;
    viewer.controls.dampingFactor = 0.08;
    viewer.controls.rotateSpeed = 0.85;
    viewer.animation = motionRef.current === "walk" ? new WalkingAnimation() : new IdleAnimation();
    viewerRef.current = viewer;
    applyOuterLayers(viewer, layersRef.current);
    const ro = new ResizeObserver(() => {
      const r = wrap.getBoundingClientRect();
      if (r.width > 1 && r.height > 1) viewer.setSize(Math.floor(r.width), Math.floor(r.height));
    });
    ro.observe(wrap);
    return () => {
      ro.disconnect();
      viewer.dispose();
      if (viewerRef.current === viewer) viewerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    let alive = true;
    loadImageElement(skinUrl)
      .then((img) => {
        if (!alive || viewerRef.current !== viewer || viewer.disposed) return;
        viewer.loadSkin(img, { model: slim ? "slim" : "default" });
        applyOuterLayers(viewer, layersRef.current);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [skinUrl, slim]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (viewer && !viewer.disposed) applyOuterLayers(viewer, layers);
  }, [layers]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer) return;
    let alive = true;
    (async () => {
      if (!capeUrl && !elytra) {
        if (!viewer.disposed) viewer.resetCape();
        return;
      }
      const source = elytra ? await prepareElytraTexture(capeData) : capeUrl;
      if (!source || !alive || viewerRef.current !== viewer || viewer.disposed) return;
      try {
        const img = await loadImageElement(source);
        if (!alive || viewerRef.current !== viewer || viewer.disposed) return;
        viewer.loadCape(img, { backEquipment: elytra ? "elytra" : "cape" });
      } catch {
        if (alive && viewerRef.current === viewer && !viewer.disposed) viewer.resetCape();
      }
    })();
    return () => { alive = false; };
  }, [capeUrl, capeData, elytra]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.disposed) return;
    const animation = motion === "walk" ? new WalkingAnimation() : new IdleAnimation();
    if (motion === "walk") animation.speed = 0.95;
    viewer.animation = animation;
  }, [motion]);

  if (failed) {
    return (
      <div className={className ? `skin3d-live skin3d-live-fallback ${className}` : "skin3d-live skin3d-live-fallback"}>
        <CssSkinPreview
          data={skinData || defaultSkinData()}
          model={model}
          capeData={capeData}
          height={Math.max(180, height - 24)}
          interactive={false}
          showControls={false}
        />
      </div>
    );
  }

  return (
    <div
      ref={wrapRef}
      className={className ? `skin3d-live ${className}` : "skin3d-live"}
      style={{ height }}
    >
      <canvas
        ref={canvasRef}
        className="skin3d-live-canvas"
        role="img"
        aria-label={`3D Minecraft player preview (${slim ? "slim" : "classic"} model, drag to rotate and scroll to zoom)`}
      />
      <span className="skin3d-live-hint" aria-hidden="true">Drag to rotate · scroll to zoom</span>
    </div>
  );
});

export default SkinPreview;
