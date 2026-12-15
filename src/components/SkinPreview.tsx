import { useEffect, useRef } from "react";
import { SkinViewer, IdleAnimation, WalkingAnimation } from "skinview3d";

export type Layer = "hat" | "jacket" | "sleeves" | "pants";
export type Motion = "idle" | "walk";

const PARTS: Record<Layer, string[]> = {
  hat: ["head"],
  jacket: ["body"],
  sleeves: ["leftArm", "rightArm"],
  pants: ["leftLeg", "rightLeg"],
};

interface Props {
  skinUrl?: string;
  capeUrl?: string;
  slim: boolean;
  elytra: boolean;
  motion: Motion;
  layers: Record<Layer, boolean>;
}

/** Drag to rotate, scroll to zoom (built into skinview3d). Every prop change updates the live model. */
export default function SkinPreview({ skinUrl, capeUrl, slim, elytra, motion, layers }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const viewer = useRef<SkinViewer | null>(null);

  useEffect(() => {
    const v = new SkinViewer({ canvas: canvas.current!, width: 320, height: 460 });
    v.controls.enablePan = false;
    v.fov = 40;
    viewer.current = v;
    // Size the renderer from the container, never from CSS alone, so the canvas is never stretched.
    const ro = new ResizeObserver(() => {
      const r = wrap.current!.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) v.setSize(Math.floor(r.width), Math.floor(r.height));
    });
    ro.observe(wrap.current!);
    return () => { ro.disconnect(); v.dispose(); viewer.current = null; };
  }, []);

  useEffect(() => {
    const v = viewer.current; if (!v) return;
    if (skinUrl) v.loadSkin(skinUrl, { model: slim ? "slim" : "default" }).catch(() => {});
    else v.resetSkin();
  }, [skinUrl, slim]);

  useEffect(() => {
    const v = viewer.current; if (!v) return;
    if (capeUrl) v.loadCape(capeUrl, { backEquipment: elytra ? "elytra" : "cape" }).catch(() => {});
    else v.resetCape();
  }, [capeUrl, elytra]);

  useEffect(() => {
    const v = viewer.current; if (!v) return;
    v.animation = motion === "walk" ? new WalkingAnimation() : new IdleAnimation();
  }, [motion]);

  useEffect(() => {
    const v = viewer.current; if (!v) return;
    (Object.keys(PARTS) as Layer[]).forEach((l) =>
      PARTS[l].forEach((p) => { (v.playerObject.skin as any)[p].outerLayer.visible = layers[l]; })
    );
  }, [layers, skinUrl]);

  return (
    <div ref={wrap} className="preview">
      <canvas ref={canvas} />
    </div>
  );
}
