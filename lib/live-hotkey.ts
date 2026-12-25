import { readJsonStore, writeJsonStore } from "@/lib/doodle-store";

export const HOTKEY_FILE = "live-hotkey.json";
export const DEFAULT_LIVE_HOTKEY = "CommandOrControl+Return";

export interface LiveHotkeyConfig {
  accelerator: string;
}

const DEFAULT_CONFIG: LiveHotkeyConfig = {
  accelerator: DEFAULT_LIVE_HOTKEY,
};

export function normalizeAccelerator(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim();
  if (!cleaned || cleaned.length > 64) return null;
  // Require at least one modifier or a function key so normal typing isn't hijacked
  const parts = cleaned.split("+").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0 || parts.length > 4) return null;
  const hasModifier = parts.some((p) =>
    ["CommandOrControl", "Ctrl", "Control", "Alt", "Shift", "Super", "Command", "Meta"].includes(p),
  );
  const last = parts[parts.length - 1] ?? "";
  const isFunctionKey = /^F([1-9]|1[0-9]|2[0-4])$/i.test(last);
  if (!hasModifier && !isFunctionKey) return null;
  return parts.join("+");
}

export function getLiveHotkey(): string {
  const stored = readJsonStore<Partial<LiveHotkeyConfig>>(HOTKEY_FILE, DEFAULT_CONFIG);
  return normalizeAccelerator(stored.accelerator) ?? DEFAULT_LIVE_HOTKEY;
}

export async function setLiveHotkey(accelerator: string): Promise<string> {
  const normalized = normalizeAccelerator(accelerator);
  if (!normalized) {
    throw new Error("Invalid hotkey accelerator.");
  }
  writeJsonStore<LiveHotkeyConfig>(HOTKEY_FILE, { accelerator: normalized });

  // Notify running Electron Dynamic Island to re-register the global hotkey immediately
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 800);
    await fetch("http://127.0.0.1:3001/hotkey-sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accelerator: normalized }),
      signal: controller.signal,
    }).catch(() => {});
    clearTimeout(timer);
  } catch {
    // Electron island may not be running
  }

  return normalized;
}
