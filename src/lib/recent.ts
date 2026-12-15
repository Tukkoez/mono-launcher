const KEY = "instanceUsedAt";

function read(): Record<string, number> {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : {};
    return parsed && typeof parsed === "object" ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

export function markInstanceUsed(id: string) {
  const next = read();
  next[id] = Date.now();
  localStorage.setItem(KEY, JSON.stringify(next));
}

export function instanceUsedAt(id: string) {
  return read()[id] ?? 0;
}
