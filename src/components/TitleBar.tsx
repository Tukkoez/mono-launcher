import { getCurrentWindow } from "@tauri-apps/api/window";
import type { Tab, Theme } from "../lib/ctx";
import { AnyIcon } from "./icons-extra";

/** Custom window frame so the title bar follows the launcher theme instead of the OS theme. */
export function TitleBar({ theme, tab, onToggleTheme }: {
  theme: Theme;
  tab: Tab;
  onToggleTheme: () => void;
}) {
  const win = getCurrentWindow();
  return (
    <header className="titlebar" data-tauri-drag-region
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest("button")) return;
        win.toggleMaximize().catch(() => {});
      }}>
      <span className="tb-title" data-tauri-drag-region>
        <span className="tb-dot" data-tauri-drag-region />
        <span data-tauri-drag-region>Mono Launcher</span>
        <span className="tb-sep" data-tauri-drag-region>/</span>
        <span className="tb-page" data-tauri-drag-region>{tab}</span>
      </span>
      <div className="tb-drag-fill" data-tauri-drag-region />
      <div className="tb-controls">
        <button
          type="button"
          className="tb-theme"
          aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          onClick={onToggleTheme}
        >
          <AnyIcon name={theme === "dark" ? "sun" : "moon"} size={14} />
        </button>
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
