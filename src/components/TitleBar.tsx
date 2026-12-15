import { getCurrentWindow } from "@tauri-apps/api/window";
import { AnyIcon } from "./icons-extra";

/** Custom window frame so the title bar follows the launcher theme instead of the OS theme. */
export function TitleBar() {
  const win = getCurrentWindow();
  return (
    <header className="titlebar" data-tauri-drag-region
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest("button")) return;
        win.toggleMaximize().catch(() => {});
      }}>
      <span className="tb-title" data-tauri-drag-region>
        <span className="tb-dot" data-tauri-drag-region />
        Mono Launcher
      </span>
      <div className="tb-controls">
        <button type="button" aria-label="Minimize" title="Minimize" onClick={() => win.minimize()}>
          <AnyIcon name="minus" size={14} />
        </button>
        <button type="button" aria-label="Maximize" title="Maximize" onClick={() => win.toggleMaximize()}>
          <AnyIcon name="square" size={12} />
        </button>
        <button type="button" className="tb-close" aria-label="Close" title="Close" onClick={() => win.close()}>
          <AnyIcon name="x" size={14} />
        </button>
      </div>
    </header>
  );
}
