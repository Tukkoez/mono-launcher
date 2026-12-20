import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type Account, type Instance } from "./api";
import { errorText } from "./format";

export interface LogEntry { id: number; stream: "out" | "err" | "sys"; line: string }
export interface LaunchProgress { stage: string; done: number; total: number }

export interface GameSession {
  running: Record<string, boolean>;
  busy: Record<string, boolean>;
  progress: Record<string, LaunchProgress | undefined>;
  logs: Record<string, LogEntry[]>;
  exits: Record<string, number | null | undefined>;
  launch: (inst: Instance, player: Account, joinFriend?: string | null) => Promise<string | null>;
  stop: (id: string) => Promise<void>;
  clear: (id: string) => void;
}

const MAX_LINES = 3000;

/** Tracks launch progress, live console output and exit codes for every instance. */
export function useGame(onError: (message: string) => void): GameSession {
  const [running, setRunning] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [progress, setProgress] = useState<Record<string, LaunchProgress | undefined>>({});
  const [logs, setLogs] = useState<Record<string, LogEntry[]>>({});
  const [exits, setExits] = useState<Record<string, number | null | undefined>>({});
  const pending = useRef<Record<string, LogEntry[]>>({});
  const counter = useRef(0);
  const exitedAt = useRef<Record<string, number>>({});

  const push = useCallback((id: string, stream: LogEntry["stream"], line: string) => {
    (pending.current[id] ??= []).push({ id: counter.current++, stream, line });
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      const batch = pending.current;
      if (!Object.keys(batch).length) return;
      pending.current = {};
      setLogs((prev) => {
        const next = { ...prev };
        for (const [id, lines] of Object.entries(batch)) next[id] = [...(next[id] ?? []), ...lines].slice(-MAX_LINES);
        return next;
      });
    }, 120);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let dead = false;
    const subs = [
      listen<{ instanceId: string; stream: "out" | "err"; line: string }>("game-log", (e) =>
        push(e.payload.instanceId, e.payload.stream, e.payload.line)),
      listen<{ instanceId: string; stage: string; done: number; total: number }>("launch-progress", (e) => {
        const { instanceId, stage, done, total } = e.payload;
        setProgress((p) => ({ ...p, [instanceId]: { stage, done, total } }));
      }),
      listen<{ instanceId: string; code: number | null }>("game-exit", (e) => {
        const { instanceId, code } = e.payload;
        exitedAt.current[instanceId] = Date.now();
        setRunning((r) => ({ ...r, [instanceId]: false }));
        setBusy((b) => ({ ...b, [instanceId]: false }));
        setProgress((p) => ({ ...p, [instanceId]: undefined }));
        setExits((x) => ({ ...x, [instanceId]: code }));
        push(instanceId, "sys", `Game exited${code === null ? "" : ` with code ${code}`}.`);
      }),
    ];
    api.runningInstances().then((ids) => {
      if (!dead) setRunning(Object.fromEntries(ids.map((i) => [i, true])));
    }).catch(() => {});
    return () => {
      dead = true;
      subs.forEach((s) => s.then((un) => un()).catch(() => {}));
    };
  }, [push]);

  const launch = useCallback(async (inst: Instance, player: Account, joinFriend?: string | null) => {
    setBusy((b) => ({ ...b, [inst.id]: true }));
    setExits((x) => ({ ...x, [inst.id]: undefined }));
    setProgress((p) => ({ ...p, [inst.id]: { stage: "Starting", done: 0, total: 1 } }));
    const mcName = player.minecraftName || player.name;
    push(inst.id, "sys", `Launching ${inst.name} (Minecraft ${inst.mcVersion}, ${inst.loader}) as ${mcName} (Mono Account ${player.name})…`);
    if (joinFriend) push(inst.id, "sys", `Will join ${joinFriend}'s world once Minecraft loads.`);
    const startedAt = Date.now();
    try {
      await api.launchGame(inst.id, mcName, player.uuid, joinFriend || null);
      // A very fast crash can emit game-exit before invoke resolves. Do not
      // flip the instance back to "running" in that case.
      const exited = (exitedAt.current[inst.id] ?? 0) >= startedAt;
      setRunning((r) => ({ ...r, [inst.id]: !exited }));
      return null;
    } catch (e) {
      const message = errorText(e);
      push(inst.id, "sys", `Launch failed: ${message}`);
      setExits((x) => ({ ...x, [inst.id]: -1 }));
      onError(message);
      setProgress((p) => ({ ...p, [inst.id]: undefined }));
      return message;
    } finally {
      setBusy((b) => ({ ...b, [inst.id]: false }));
    }
  }, [onError, push]);

  const stop = useCallback(async (id: string) => {
    try { await api.stopGame(id); } catch (e) { onError(errorText(e)); }
  }, [onError]);

  const clear = useCallback((id: string) => {
    pending.current[id] = [];
    setLogs((l) => ({ ...l, [id]: [] }));
  }, []);

  return { running, busy, progress, logs, exits, launch, stop, clear };
}

export function lineLevel(line: string): "error" | "warn" | "plain" {
  if (/\b(ERROR|FATAL|SEVERE)\b|Exception|Caused by:|^\s+at [\w.$]+\(|Error:/.test(line)) return "error";
  if (/\bWARN(ING)?\b/.test(line)) return "warn";
  return "plain";
}

/** Plain-language hint for the most common ways a launch goes wrong. */
export function diagnose(lines: string[]): string | null {
  const text = lines.slice(-600).join("\n");
  const rules: [RegExp, string][] = [
    [/OutOfMemoryError|Could not reserve enough space/, "The game ran out of memory. Raise the memory for this instance in Settings."],
    [/UnsupportedClassVersionError|class file version/, "The Java version doesn't match this Minecraft version. Clear the Java path in Settings so Mono can pick the right one."],
    [/duplicate mod /i, "This instance already has a copy of a bundled mod (FriendsMod, MonoOptimise or Fabric API) in its mods folder. Remove the duplicate jar and launch again."],
    [/Incompatible mod set|requires (?:any version|version).*of (?:fabric|minecraft)|Mod resolution failed|Missing or unsupported mandatory dependencies/i, "A mod needs a dependency or a different Minecraft version. Remove or update the mod named in the log inside this instance's mods folder."],
    [/Mixin apply failed|InvalidInjectionException|MixinTransformerError/, "A mod failed to patch the game, usually because it targets another Minecraft version or conflicts with another mod."],
    [/NoClassDefFoundError|ClassNotFoundException/, "A mod is missing a library it depends on, or a mod was built for a different loader."],
    [/GLFW error|OpenGL|failed to create window/i, "Your graphics driver rejected the game window. Update your GPU drivers."],
  ];
  for (const [re, hint] of rules) if (re.test(text)) return hint;
  return null;
}
