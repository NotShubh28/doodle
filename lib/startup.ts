import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { readJsonStore, writeJsonStore } from "@/lib/doodle-store";

const STARTUP_FILE = "startup-config.json";
const STARTUP_REG_KEY = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
const STARTUP_REG_VALUE = "Doodle";

export interface StartupConfig {
  enabled: boolean;
}

const DEFAULT_STARTUP_CONFIG: StartupConfig = {
  enabled: true,
};

function getStartupCommand(): string {
  const vbsPath = path.join(process.cwd(), "launch-doodle.vbs");
  return `wscript.exe "${vbsPath}"`;
}

function runRegCommand(args: string[]): Promise<void> {
  if (process.platform !== "win32") return Promise.resolve();
  return new Promise((resolve) => {
    execFile("reg.exe", args, { windowsHide: true }, () => {
      resolve();
    });
  });
}

export async function applyStartupRegistry(enabled: boolean): Promise<void> {
  if (process.platform !== "win32") return;
  if (enabled) {
    await runRegCommand([
      "add",
      STARTUP_REG_KEY,
      "/v",
      STARTUP_REG_VALUE,
      "/t",
      "REG_SZ",
      "/d",
      getStartupCommand(),
      "/f",
    ]);
  } else {
    await runRegCommand([
      "delete",
      STARTUP_REG_KEY,
      "/v",
      STARTUP_REG_VALUE,
      "/f",
    ]);
  }
}

export async function getStartupEnabled(): Promise<boolean> {
  const filePath = path.join(process.cwd(), ".doodle", STARTUP_FILE);
  const isFirstInit = !fs.existsSync(filePath);
  const stored = readJsonStore<Partial<StartupConfig>>(
    STARTUP_FILE,
    DEFAULT_STARTUP_CONFIG,
  );
  const enabled =
    typeof stored.enabled === "boolean" ? stored.enabled : DEFAULT_STARTUP_CONFIG.enabled;

  if (isFirstInit) {
    await applyStartupRegistry(enabled);
  }
  return enabled;
}

export async function setStartupEnabled(enabled: boolean): Promise<boolean> {
  const next = Boolean(enabled);
  writeJsonStore<StartupConfig>(STARTUP_FILE, { enabled: next });
  await applyStartupRegistry(next);

  // Notify running Electron Dynamic Island tray to refresh its menu state
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 800);
    await fetch("http://127.0.0.1:3001/startup-sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: next }),
      signal: controller.signal,
    }).catch(() => {});
    clearTimeout(timer);
  } catch {
    // Electron island may not be running
  }

  return next;
}
