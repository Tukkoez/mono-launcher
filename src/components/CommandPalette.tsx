import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { Friend, Instance } from "../lib/api";
import type { Tab } from "../lib/ctx";
import { loaderName } from "../lib/palette";
import { AnyIcon, type ExtraIconName } from "./icons-extra";
import type { IconName } from "./ui";

type IconKey = IconName | ExtraIconName;

interface Result {
  id: string;
  label: string;
  detail: string;
  kind: "page" | "instance" | "friend" | "action";
  icon: IconKey;
  action: () => void;
}

const PAGES: { name: Tab; icon: IconKey; detail: string }[] = [
  { name: "Home", icon: "home", detail: "Play view and active instance" },
  { name: "Instances", icon: "box", detail: "Create, import and manage instances" },
  { name: "Friends", icon: "users", detail: "Friends, chat and world hosting" },
  { name: "Skin", icon: "shirt", detail: "3D skin and cape look editor" },
  { name: "Accounts", icon: "user", detail: "Mono Accounts and Google sign-in" },
  { name: "Settings", icon: "sliders", detail: "Appearance, updates and performance" },
];

                                            
export function CommandPalette({ open, onClose, navigate, instances, activeId, onSelectInstance, onLaunch, friends }: {
  open: boolean;
  onClose: () => void;
  navigate: (tab: Tab) => void;
  instances: Instance[];
  activeId?: string;
  onSelectInstance: (id: string) => void;
  onLaunch: (id: string) => void;
  friends: FriendsLike | null;
}) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setIndex(0);
    const t = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(t);
  }, [open]);

  const results = useMemo<Result[]>(() => {
    const all: Result[] = [];
    const go = (tab: Tab) => { navigate(tab); onClose(); };
    for (const p of PAGES) {
      all.push({ id: `page:${p.name}`, label: p.name, detail: p.detail, kind: "page", icon: p.icon, action: () => go(p.name) });
    }
    for (const inst of instances) {
      all.push({
        id: `instance:open:${inst.id}`,
        label: inst.name,
        detail: `Open instance · MC ${inst.mcVersion} · ${loaderName(inst.loader)}${inst.id === activeId ? " · active" : ""}`,
        kind: "instance",
        icon: "box",
        action: () => { onSelectInstance(inst.id); navigate("Instances"); onClose(); },
      });
      all.push({
        id: `instance:play:${inst.id}`,
        label: `Launch ${inst.name}`,
        detail: `Start Minecraft ${inst.mcVersion} · ${loaderName(inst.loader)}`,
        kind: "action",
        icon: "play",
        action: () => { onClose(); onLaunch(inst.id); },
      });
    }
    const friendList = friends?.friends ?? [];
    for (const f of friendList) {
      all.push({
        id: `friend:${f.name}`,
        label: f.name,
        detail: `${f.online ? "Online" : "Offline"}${f.hosting ? " · hosting a world" : ""}${f.minecraftName && f.minecraftName !== f.name ? ` · MC ${f.minecraftName}` : ""}`,
        kind: "friend",
        icon: "users",
        action: () => go("Friends"),
      });
    }
    all.push({ id: "action:look", label: "Edit skin & cape", detail: "Open the 3D skin look editor", kind: "action", icon: "shirt", action: () => go("Skin") });
    all.push({ id: "action:theme", label: "Change theme & accent", detail: "Open Settings appearance", kind: "action", icon: "sparkles", action: () => go("Settings") });
    return all;
  }, [instances, activeId, friends, navigate, onClose, onSelectInstance, onLaunch]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      const pages = results.filter((r) => r.kind === "page");
      const rest = results.filter((r) => r.kind !== "page").slice(0, Math.max(0, 10 - pages.length));
      return [...pages, ...rest];
    }
    const terms = q.split(/\s+/);
    return results.filter((r) => {
      const haystack = `${r.label} ${r.detail}`.toLowerCase();
      return terms.every((t) => haystack.includes(t));
    }).slice(0, 12);
  }, [query, results]);

  useEffect(() => {
    setIndex((i) => Math.max(0, Math.min(filtered.length - 1, i)));
  }, [filtered.length]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-cmdk-index="${index}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [index, open]);

                                                                     
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const run = (r?: Result) => {
    if (!r) return;
    onClose();
    r.action();
  };

  return (
    <AnimatePresence>
      {open && (
    <motion.div
      className="cmdk-backdrop"
      role="presentation"
      onMouseDown={onClose}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
    >
      <motion.div
        className="cmdk"
        role="dialog"
        aria-modal="true"
        aria-label="Search Mono Launcher"
        onMouseDown={(e) => e.stopPropagation()}
        initial={{ opacity: 0, scale: 0.96, y: -10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: -6 }}
        transition={{ type: "spring", stiffness: 480, damping: 36, mass: 0.8 }}
      >
        <div className="cmdk-input-row">
          <AnyIcon name="search" size={16} />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setIndex(0); }}
            placeholder="Search pages, instances, friends and actions…"
            spellCheck={false}
            autoComplete="off"
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                if (filtered.length) setIndex((i) => (i + 1) % filtered.length);
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                if (filtered.length) setIndex((i) => (i - 1 + filtered.length) % filtered.length);
              } else if (e.key === "Enter") {
                e.preventDefault();
                run(filtered[index]);
              } else if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              }
            }}
          />
          <kbd>ESC</kbd>
        </div>
        <div className="cmdk-list" ref={listRef} role="listbox" aria-label="Search results">
          {filtered.length === 0 ? (
            <div className="cmdk-empty">
              <strong>No matches</strong>
              <span className="muted tiny">Try a page name, instance, or friend username.</span>
            </div>
          ) : filtered.map((r, i) => (
            <button
              key={r.id}
              type="button"
              role="option"
              aria-selected={i === index}
              data-cmdk-index={i}
              className={i === index ? "cmdk-item on" : "cmdk-item"}
              onMouseEnter={() => setIndex(i)}
              onClick={() => run(r)}
            >
              <span className="cmdk-icon"><AnyIcon name={r.icon} size={15} /></span>
              <span className="col cmdk-copy">
                <strong>{r.label}</strong>
                <span className="muted tiny">{r.detail}</span>
              </span>
              <span className="cmdk-kind">{r.kind}</span>
            </button>
          ))}
        </div>
        <div className="cmdk-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span>
          <span><kbd>Enter</kbd> Open</span>
          <span><kbd>Ctrl</kbd><kbd>K</kbd> Toggle search</span>
        </div>
      </motion.div>
    </motion.div>
      )}
    </AnimatePresence>
  );
}

type FriendsLike = { friends: Friend[]; incoming: string[]; outgoing: string[] };
