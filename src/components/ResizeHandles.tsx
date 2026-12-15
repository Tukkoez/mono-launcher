import { getCurrentWindow } from "@tauri-apps/api/window";

type Direction =
  | "East" | "North" | "NorthEast" | "NorthWest"
  | "South" | "SouthEast" | "SouthWest" | "West";

const EDGES: { dir: Direction; className: string }[] = [
  { dir: "North", className: "rz-n" },
  { dir: "South", className: "rz-s" },
  { dir: "East", className: "rz-e" },
  { dir: "West", className: "rz-w" },
  { dir: "NorthEast", className: "rz-ne" },
  { dir: "NorthWest", className: "rz-nw" },
  { dir: "SouthEast", className: "rz-se" },
  { dir: "SouthWest", className: "rz-sw" },
];

/**
 * The window uses native decorations off, so these invisible strips restore
 * edge/corner resizing. They sit above page content but below dialogs.
 */
export function ResizeHandles() {
  const win = getCurrentWindow();
  return (
    <>
      {EDGES.map(({ dir, className }) => (
        <div
          key={dir}
          className={`resize-handle ${className}`}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            win.startResizeDragging(dir).catch(() => {});
          }}
          aria-hidden="true"
        />
      ))}
    </>
  );
}
