const fs = require("fs");
const http = require("http");
const path = require("path");
const { spawn, execFile } = require("child_process");
const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  clipboard,
  globalShortcut,
  ipcMain,
  nativeImage,
  screen,
  session,
  shell,
} = require("electron");

const WINDOW_WIDTH = 470;
const WINDOW_HEIGHT = 365;
const DOODLE_URL = "http://localhost:3000";
const BRIDGE_PORT = 3001;
const STARTUP_DIR = path.join(__dirname, ".doodle");
const STARTUP_CONFIG_PATH = path.join(STARTUP_DIR, "startup-config.json");
const HOTKEY_CONFIG_PATH = path.join(STARTUP_DIR, "live-hotkey.json");
const ISLAND_SETTINGS_PATH = path.join(STARTUP_DIR, "island-settings.json");
const DEFAULT_ISLAND_SETTINGS = {
  introAnimation: true,
  inboxNotifications: true,
};
const DEFAULT_LIVE_HOTKEY = "CommandOrControl+Return";
let currentLiveHotkey = null;
const STARTUP_REG_KEY = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
const STARTUP_REG_VALUE = "Doodle";

let islandWindow = null;
let liveHostWindow = null;
let liveHostUnlocked = false;
let splashWindow = null;
let splashDismissing = false;
let tray = null;
let spawnedServerPid = null;
let bridgeServer = null;
const sseClients = new Set();
const hostSseClients = new Set();

let liveState = {
  source: "standby",
  state: "idle", // idle | connecting | listening | speaking | muted | error
  volume: 0,
  isMuted: false,
  faceEnabled: false,
  userText: "",
  assistantText: "",
  error: "",
  browserLinked: false,
  lastBrowserPing: 0,
};

let discordActivity = {
  active: false,
  count: 0,
  senderName: "",
  lastActiveAt: 0,
};
let discordHideTimer = null;

let focusState = {
  running: false,
  paused: false,
  mode: "focus",
  remainingSeconds: 0,
  totalSeconds: 25 * 60,
  endAt: 0,
  focusTask: null,
  updatedAt: 0,
};

function getLiveFocusStatus() {
  const remainingSeconds =
    focusState.running && focusState.endAt > 0
      ? Math.max(0, Math.round((focusState.endAt - Date.now()) / 1000))
      : Math.max(0, Number(focusState.remainingSeconds) || 0);
  const running = Boolean(focusState.running && remainingSeconds > 0);
  const focusing = Boolean(running && focusState.mode === "focus");
  const mins = Math.floor(remainingSeconds / 60);
  const secs = remainingSeconds % 60;
  const remainingFormatted = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  return {
    ok: true,
    focusing,
    running,
    paused: Boolean(!running && focusState.paused && remainingSeconds > 0),
    mode: focusState.mode || "focus",
    remainingSeconds,
    remainingFormatted,
    totalSeconds: Math.max(60, Number(focusState.totalSeconds) || 25 * 60),
    focusTask: focusState.focusTask || null,
    updatedAt: focusState.updatedAt || 0,
  };
}

function setDiscordActivity(patch) {
  const count = Math.max(0, Number(patch?.count) || 0);
  const active = Boolean(patch?.active) || count > 0;
  const senderName = typeof patch?.senderName === "string" ? patch.senderName.trim() : "";

  if (discordHideTimer) {
    clearTimeout(discordHideTimer);
    discordHideTimer = null;
  }

  if (active) {
    discordActivity = {
      active: true,
      count: count || 1,
      senderName: senderName || discordActivity.senderName || "",
      lastActiveAt: Date.now(),
    };
    broadcastToRenderer("island:discord-state", discordActivity);
  } else {
    // Keep the Discord badge visible for 5 seconds after typing/reply ends
    discordHideTimer = setTimeout(() => {
      discordHideTimer = null;
      discordActivity = {
        active: false,
        count: 0,
        senderName: "",
        lastActiveAt: Date.now(),
      };
      broadcastToRenderer("island:discord-state", discordActivity);
    }, 5000);
  }
}


function broadcastToRenderer(channel, payload) {
  if (islandWindow && !islandWindow.isDestroyed()) {
    islandWindow.webContents.send(channel, payload);
  }
}

function updateLiveState(patch) {
  if (liveErrorResetTimer) {
    clearTimeout(liveErrorResetTimer);
    liveErrorResetTimer = null;
  }
  liveState = { ...liveState, ...patch };
  broadcastToRenderer("island:live-state", liveState);
  if (liveState.state === "error") {
    liveErrorResetTimer = setTimeout(() => {
      liveErrorResetTimer = null;
      if (liveState.state === "error") {
        liveState = { ...liveState, source: "standby", state: "idle", error: "" };
        broadcastToRenderer("island:live-state", liveState);
      }
    }, 3500);
  }
}

function sendBridgeCommand(action, target = "auto") {
  const data = `data: ${JSON.stringify({ type: "command", action })}\n\n`;
  const clients =
    target === "host"
      ? hostSseClients
      : target === "auto" && hostSseClients.size > 0
        ? hostSseClients
        : sseClients;
  for (const res of clients) {
    try {
      res.write(data);
    } catch {
      sseClients.delete(res);
      hostSseClients.delete(res);
    }
  }
}

function isHostLinked() {
  return hostSseClients.size > 0;
}

function isBrowserLinked() {
  return sseClients.size > 0;
}

function unlockLiveHostWindow() {
  if (!liveHostWindow || liveHostWindow.isDestroyed()) return;
  liveHostWindow.webContents
    .executeJavaScript(
      'try { window.sessionStorage.setItem("doodle_app_unlocked", "1"); window.dispatchEvent(new Event("doodle-app-unlock-now")); } catch {}',
    )
    .catch(() => {});
}

function ensureLiveHostWindow() {
  if (liveHostWindow && !liveHostWindow.isDestroyed()) {
    unlockLiveHostWindow();
    return liveHostWindow;
  }

  liveHostWindow = new BrowserWindow({
    width: 480,
    height: 640,
    show: false,
    skipTaskbar: true,
    backgroundColor: "#09090b",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  liveHostWindow.webContents.on("dom-ready", unlockLiveHostWindow);
  liveHostWindow.webContents.on("did-finish-load", unlockLiveHostWindow);
  liveHostWindow.on("closed", () => {
    liveHostWindow = null;
  });

  liveHostWindow.loadURL(`${DOODLE_URL}/?liveHost=1`);
  return liveHostWindow;
}

function startBridgeServer() {
  bridgeServer = http.createServer((req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
    const pathname = reqUrl.pathname;

    if (req.method === "GET" && pathname === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, island: true }));
      return;
    }

    if (req.method === "GET" && pathname === "/focus-status") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(getLiveFocusStatus()));
      return;
    }

    if (req.method === "GET" && pathname === "/events") {
      const isHost = reqUrl.searchParams.get("host") === "electron";
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      });
      res.write(`data: ${JSON.stringify({ type: "connected" })}\n\n`);
      sseClients.add(res);
      if (isHost) hostSseClients.add(res);
      liveState.browserLinked = true;
      liveState.lastBrowserPing = Date.now();
      broadcastToRenderer("island:live-state", liveState);

      req.on("close", () => {
        sseClients.delete(res);
        if (isHost) hostSseClients.delete(res);

        const activeSourceLost =
          (isHost && hostSseClients.size === 0 && liveState.source === "electron") ||
          (!isHost && sseClients.size === 0 && liveState.source === "browser");

        if (sseClients.size === 0 || activeSourceLost) {
          updateLiveState({
            browserLinked: sseClients.size > 0,
            ...(activeSourceLost
              ? { source: "standby", state: "idle", volume: 0 }
              : {}),
          });
        }
      });
      return;
    }

    if (req.method === "POST" && pathname === "/state") {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk;
        if (body.length > 65536) req.destroy();
      });
      req.on("end", () => {
        try {
          const parsed = JSON.parse(body || "{}");
          const clientSource = parsed.source === "electron" ? "electron" : "browser";
          const nextState = parsed.state || "idle";

          // Never let an external browser tab overwrite an active Electron Live session
          if (
            clientSource === "browser" &&
            liveState.source === "electron" &&
            liveState.state !== "idle" &&
            liveState.state !== "error"
          ) {
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: true, ignored: true }));
            return;
          }

          updateLiveState({
            source: nextState !== "idle" ? clientSource : "standby",
            state: nextState,
            volume: typeof parsed.volume === "number" ? parsed.volume : 0,
            isMuted: Boolean(parsed.isMuted),
            userText: typeof parsed.userText === "string" ? parsed.userText : "",
            assistantText:
              typeof parsed.assistantText === "string"
                ? parsed.assistantText
                : "",
            error: typeof parsed.error === "string" ? parsed.error : "",
            browserLinked: true,
            lastBrowserPing: Date.now(),
          });
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true }));
        } catch {
          res.writeHead(400);
          res.end();
        }
      });
      return;
    }

    if (req.method === "POST" && pathname === "/discord-activity") {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk;
        if (body.length > 8192) req.destroy();
      });
      req.on("end", () => {
        try {
          const parsed = JSON.parse(body || "{}");
          setDiscordActivity(parsed);
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true }));
        } catch {
          res.writeHead(400);
          res.end();
        }
      });
      return;
    }

    if (req.method === "POST" && pathname === "/inbox-received") {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk;
        if (body.length > 32768) req.destroy();
      });
      req.on("end", () => {
        let parsed = {};
        try {
          parsed = JSON.parse(body || "{}");
        } catch {}
        broadcastToRenderer("island:inbox-received", {
          at: parsed?.at || Date.now(),
          message: parsed?.message || null,
        });
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      });
      return;
    }

    if (req.method === "POST" && pathname === "/hotkey-sync") {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk;
        if (body.length > 4096) req.destroy();
      });
      req.on("end", () => {
        try {
          const parsed = JSON.parse(body || "{}");
          const ok = registerLiveHotkey(parsed?.accelerator || readLiveHotkey());
          res.writeHead(ok ? 200 : 400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok, accelerator: currentLiveHotkey }));
        } catch {
          res.writeHead(400);
          res.end();
        }
      });
      return;
    }

    if (req.method === "POST" && pathname === "/startup-sync") {
      let body = "";
      req.on("data", (chunk) => {
        body += chunk;
        if (body.length > 4096) req.destroy();
      });
      req.on("end", () => {
        rebuildTrayMenu();
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      });
      return;
    }

    res.writeHead(404);
    res.end();
  });

  bridgeServer.on("error", () => {
    // Port 3001 already in use (e.g. another instance); keep running standalone
  });
  bridgeServer.listen(BRIDGE_PORT, "127.0.0.1");
}

function createIslandWindow() {
  const { workArea } = screen.getPrimaryDisplay();
  const x = Math.round(workArea.x + (workArea.width - WINDOW_WIDTH) / 2);
  const y = workArea.y;

  islandWindow = new BrowserWindow({
    width: WINDOW_WIDTH,
    height: WINDOW_HEIGHT,
    x,
    y,
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    focusable: true,
    show: false,
    icon: path.join(__dirname, "public", "doodle-icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "electron-island-preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  islandWindow.setAlwaysOnTop(true, "screen-saver");
  islandWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  islandWindow.setIgnoreMouseEvents(true, { forward: true });

  islandWindow.loadFile(path.join(__dirname, "dynamic-island.html"));

  islandWindow.once("ready-to-show", () => {
    const revealIsland = () => {
      if (!islandWindow || islandWindow.isDestroyed()) return;
      islandWindow.showInactive();
      islandWindow.setAlwaysOnTop(true, "screen-saver");
      broadcastToRenderer("island:live-state", liveState);
      broadcastToRenderer("island:reveal");
    };
    const settings = readIslandSettings();
    if (settings.introAnimation) {
      showIntroSplash(revealIsland);
    } else {
      revealIsland();
    }
  });

  islandWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  islandWindow.on("closed", () => {
    islandWindow = null;
  });

  // Collapse Dynamic Island when user clicks outside the HUD (desktop/other apps)
  islandWindow.on("blur", () => {
    setTimeout(() => {
      if (!islandWindow || islandWindow.isDestroyed()) return;
      if (!islandWindow.isFocused()) {
        broadcastToRenderer("island:collapse");
      }
    }, 60);
  });
}

function showIntroSplash(onRevealIsland, durationMs = 10000) {
  if (splashWindow && !splashWindow.isDestroyed()) {
    // Already showing an intro animation; just let it finish
    return;
  }
  splashDismissing = false;
  const { workArea } = screen.getPrimaryDisplay();
  const splashH = Math.min(workArea.height, 640);
  splashWindow = new BrowserWindow({
    width: workArea.width,
    height: splashH,
    x: workArea.x,
    y: workArea.y,
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    focusable: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  splashWindow.setAlwaysOnTop(true, "screen-saver");
  splashWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  splashWindow.setIgnoreMouseEvents(true);
  splashWindow.loadFile(path.join(__dirname, "island-intro.html"));

  let revealed = false;
  const reveal = () => {
    if (revealed) return;
    revealed = true;
    onRevealIsland?.();
  };

  splashWindow.once("ready-to-show", () => {
    if (!splashWindow || splashWindow.isDestroyed()) return;
    splashWindow.showInactive();
    if (onRevealIsland) setTimeout(reveal, 1050);
  });

  // Safety fallback if splash fails to load
  if (onRevealIsland) setTimeout(reveal, 2000);

  // Auto-hide intro animation after durationMs
  setTimeout(dismissIntroSplash, Math.max(1500, Number(durationMs) || 10000));
}

function dismissIntroSplash() {
  if (!splashWindow || splashWindow.isDestroyed() || splashDismissing) return;
  splashDismissing = true;
  const win = splashWindow;
  win.webContents
    .executeJavaScript("window.__reverseAndClose?.()")
    .catch(() => {});
  setTimeout(() => {
    if (!win.isDestroyed()) win.destroy();
    if (splashWindow === win) splashWindow = null;
  }, 800);
}

ipcMain.on("island:dismiss-intro", () => {
  dismissIntroSplash();
});

ipcMain.on("island:move-window", (_event, payload) => {
  if (!islandWindow || islandWindow.isDestroyed() || !payload) return;
  const dx = Math.round(Number(payload.dx) || 0);
  const dy = Math.round(Number(payload.dy) || 0);
  if (!dx && !dy) return;
  const [x, y] = islandWindow.getPosition();
  islandWindow.setPosition(x + dx, y + dy);
});

ipcMain.on("island:focus-state", (_event, payload) => {
  if (!payload || typeof payload !== "object") return;
  const running = Boolean(payload.running);
  const remainingSeconds = Math.max(0, Math.round(Number(payload.remainingSeconds) || 0));
  focusState = {
    running,
    paused: Boolean(payload.paused),
    mode: payload.mode === "break" ? "break" : "focus",
    remainingSeconds,
    totalSeconds: Math.max(60, Math.round(Number(payload.totalSeconds) || 25 * 60)),
    endAt: running && payload.endAt ? Number(payload.endAt) : 0,
    focusTask: typeof payload.focusTask === "string" && payload.focusTask.trim() ? payload.focusTask.trim() : null,
    updatedAt: Date.now(),
  };
});

function stopBackendServer(onDone) {
  const pidsToKill = new Set();
  if (spawnedServerPid) {
    pidsToKill.add(String(spawnedServerPid));
    spawnedServerPid = null;
  }

  const finishKill = () => {
    if (process.platform !== "win32") {
      if (onDone) onDone();
      return;
    }
    const list = [...pidsToKill];
    if (list.length === 0) {
      if (onDone) onDone();
      return;
    }
    let remaining = list.length;
    for (const pid of list) {
      execFile(
        "taskkill",
        ["/PID", pid, "/T", "/F"],
        { windowsHide: true },
        () => {
          remaining -= 1;
          if (remaining === 0 && onDone) onDone();
        },
      );
    }
  };

  if (process.platform === "win32") {
    execFile("netstat", ["-ano", "-p", "tcp"], { windowsHide: true }, (_err, stdout) => {
      if (stdout) {
        const lines = stdout.split(/\r?\n/);
        for (const line of lines) {
          if (line.includes(":3000") && line.includes("LISTENING")) {
            const parts = line.trim().split(/\s+/);
            const pid = parts[parts.length - 1];
            if (pid && /^\d+$/.test(pid) && pid !== "0") {
              pidsToKill.add(pid);
            }
          }
        }
      }
      finishKill();
    });
  } else {
    finishKill();
  }
}

function exitAppAndBackend() {
  if (bridgeServer) {
    try {
      bridgeServer.close();
    } catch {}
    bridgeServer = null;
  }
  if (liveHostWindow) {
    try {
      if (!liveHostWindow.isDestroyed()) liveHostWindow.destroy();
    } catch {}
    liveHostWindow = null;
  }
  if (splashWindow) {
    try {
      if (!splashWindow.isDestroyed()) splashWindow.destroy();
    } catch {}
    splashWindow = null;
  }
  if (tray) {
    try {
      tray.destroy();
    } catch {}
    tray = null;
  }
  stopBackendServer(() => {
    app.exit(0);
  });
  // Safety fallback in case taskkill takes too long
  setTimeout(() => app.exit(0), 2500);
}

function readStartupEnabled() {
  try {
    if (!fs.existsSync(STARTUP_CONFIG_PATH)) return true;
    const raw = fs.readFileSync(STARTUP_CONFIG_PATH, "utf8");
    const parsed = JSON.parse(raw);
    return typeof parsed?.enabled === "boolean" ? parsed.enabled : true;
  } catch {
    return true;
  }
}

function applyStartupRegistry(enabled) {
  if (process.platform !== "win32") return;
  const vbsPath = path.join(__dirname, "launch-doodle.vbs");
  const args = enabled
    ? ["add", STARTUP_REG_KEY, "/v", STARTUP_REG_VALUE, "/t", "REG_SZ", "/d", `wscript.exe "${vbsPath}"`, "/f"]
    : ["delete", STARTUP_REG_KEY, "/v", STARTUP_REG_VALUE, "/f"];
  execFile("reg.exe", args, { windowsHide: true }, () => {});
}

function setStartupEnabled(enabled) {
  const next = Boolean(enabled);
  try {
    if (!fs.existsSync(STARTUP_DIR)) {
      fs.mkdirSync(STARTUP_DIR, { recursive: true });
    }
    fs.writeFileSync(STARTUP_CONFIG_PATH, JSON.stringify({ enabled: next }, null, 2), "utf8");
  } catch {}
  applyStartupRegistry(next);
  rebuildTrayMenu();
}

function ensureStartupInitialized() {
  if (!fs.existsSync(STARTUP_CONFIG_PATH)) {
    try {
      if (!fs.existsSync(STARTUP_DIR)) {
        fs.mkdirSync(STARTUP_DIR, { recursive: true });
      }
      fs.writeFileSync(STARTUP_CONFIG_PATH, JSON.stringify({ enabled: true }, null, 2), "utf8");
    } catch {}
    applyStartupRegistry(true);
    return;
  }
  applyStartupRegistry(readStartupEnabled());
}

function toggleIslandFromTray() {
  if (!islandWindow || islandWindow.isDestroyed()) return;
  const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  islandWindow.setPosition(
    Math.round(d.bounds.x + (d.bounds.width - WINDOW_WIDTH) / 2),
    d.bounds.y,
  );
  islandWindow.show();
  islandWindow.focus();
  islandWindow.webContents.send("toggle");
}

function rebuildTrayMenu() {
  if (!tray) return;
  const contextMenu = Menu.buildFromTemplate([
    {
      label: "Show / Toggle Doodle",
      click: toggleIslandFromTray,
    },
    {
      label: "Open in Browser",
      click: () => shell.openExternal(DOODLE_URL),
    },
    {
      label: "Settings",
      submenu: [
        {
          label: "Run at Startup",
          type: "checkbox",
          checked: readStartupEnabled(),
          click: (menuItem) => {
            setStartupEnabled(Boolean(menuItem.checked));
          },
        },
      ],
    },
    { type: "separator" },
    {
      label: "Stop Backend Server",
      click: () => {
        stopBackendServer(() => {});
      },
    },
    {
      label: "Exit",
      click: () => exitAppAndBackend(),
    },
  ]);
  tray.setContextMenu(contextMenu);
}

function createTray() {
  const iconPath = path.join(__dirname, "public", "doodle-icon.png");
  let icon = nativeImage.createFromPath(iconPath);
  if (!icon.isEmpty()) {
    icon = icon.resize({ width: 16, height: 16 });
  }
  tray = new Tray(icon);
  tray.setToolTip("Doodle");
  rebuildTrayMenu();
  tray.on("click", toggleIslandFromTray);
}

ipcMain.on("island:set-interactive", (_event, interactive) => {
  if (!islandWindow || islandWindow.isDestroyed()) return;
  if (interactive) {
    islandWindow.setIgnoreMouseEvents(false);
  } else {
    islandWindow.setIgnoreMouseEvents(true, { forward: true });
  }
});

ipcMain.handle("clip", () => clipboard.readText());
ipcMain.on("quit", () => exitAppAndBackend());

let liveLaunchSeq = 0;
let liveErrorResetTimer = null;

async function waitFor(fn, timeoutMs, intervalMs = 150) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fn()) return true;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return fn();
}

async function handleLiveStart() {
  if (isHostLinked()) {
    updateLiveState({ source: "electron", state: "connecting", error: "" });
    sendBridgeCommand("start", "host");
    return;
  }

  const mySeq = ++liveLaunchSeq;
  updateLiveState({ source: "standby", state: "connecting", error: "" });

  let locked = false;
  let faceEnabled = false;
  try {
    const res = await fetch(`${DOODLE_URL}/api/app-lock`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      locked = Boolean(data?.enabled);
      faceEnabled = Boolean(data?.faceEnabled && data?.hasFace);
    }
  } catch {}
  if (liveLaunchSeq !== mySeq) return;

  if (locked && !liveHostUnlocked) {
    if (islandWindow && !islandWindow.isDestroyed()) {
      islandWindow.setIgnoreMouseEvents(false);
      islandWindow.focus();
    }
    updateLiveState({ source: "standby", state: "pin-required", faceEnabled, error: "" });
    return;
  }

  // Host Live Mode inside a hidden Electron window so no browser tab is opened or required
  ensureLiveHostWindow();
  if (await waitFor(() => hostSseClients.size > 0, 12000)) {
    if (liveLaunchSeq !== mySeq) return;
    updateLiveState({ source: "electron", state: "connecting", error: "" });
    sendBridgeCommand("start", "host");
  } else {
    updateLiveState({
      source: "standby",
      state: "error",
      error: "Could not start Live Mode. Make sure Doodle server is running.",
    });
  }
}

ipcMain.handle("island:verify-pin-for-live", async (_event, pin) => {
  const cleanPin = String(pin || "").trim();
  if (!/^\d{6}$/.test(cleanPin)) {
    return { ok: false, error: "Enter 6 digits" };
  }
  try {
    const res = await fetch(`${DOODLE_URL}/api/app-lock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "verify", pin: cleanPin }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok) {
      return { ok: false, error: "Incorrect PIN" };
    }
  } catch {
    return { ok: false, error: "Verification failed" };
  }

  liveHostUnlocked = true;
  updateLiveState({ source: "electron", state: "connecting", error: "" });
  ensureLiveHostWindow();
  const linked = await waitFor(() => hostSseClients.size > 0, 12000);
  if (linked) {
    sendBridgeCommand("start", "host");
    return { ok: true };
  }
  updateLiveState({ source: "standby", state: "error", error: "Could not start Live Mode." });
  return { ok: false, error: "Could not start Live Mode." };
});

ipcMain.handle("island:verify-face-for-live", async (_event, faceImage) => {
  const clean = String(faceImage || "").trim();
  if (!clean) {
    return { ok: false, error: "Missing camera frame" };
  }
  const storedKey = "";
  try {
    const res = await fetch(`${DOODLE_URL}/api/app-lock`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(storedKey ? { "x-google-api-key": storedKey } : {}),
      },
      body: JSON.stringify({ action: "verify-face", faceImage: clean }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || "Face not recognized" };
    }
  } catch {
    return { ok: false, error: "Face verification failed" };
  }

  liveHostUnlocked = true;
  updateLiveState({ source: "electron", state: "connecting", faceEnabled: false, error: "" });
  ensureLiveHostWindow();
  const linked = await waitFor(() => hostSseClients.size > 0, 12000);
  if (linked) {
    sendBridgeCommand("start", "host");
    return { ok: true };
  }
  updateLiveState({ source: "standby", state: "error", error: "Could not start Live Mode." });
  return { ok: false, error: "Could not start Live Mode." };
});

ipcMain.on("island:live-start", () => {
  void handleLiveStart();
});

ipcMain.on("island:live-stop", () => {
  liveLaunchSeq++;
  if (isHostLinked()) {
    sendBridgeCommand("stop", "host");
  } else if (isBrowserLinked()) {
    sendBridgeCommand("stop", "auto");
  }
  updateLiveState({
    source: "standby",
    state: "idle",
    volume: 0,
    userText: "",
    assistantText: "",
    error: "",
  });
});

function readLiveHotkey() {
  try {
    if (!fs.existsSync(HOTKEY_CONFIG_PATH)) return DEFAULT_LIVE_HOTKEY;
    const raw = fs.readFileSync(HOTKEY_CONFIG_PATH, "utf8");
    const parsed = JSON.parse(raw);
    const acc = typeof parsed?.accelerator === "string" ? parsed.accelerator.trim() : "";
    return acc || DEFAULT_LIVE_HOTKEY;
  } catch {
    return DEFAULT_LIVE_HOTKEY;
  }
}

function toggleLiveFromHotkey() {
  dismissIntroSplash();
  const activeOrPin = ["connecting", "listening", "speaking", "muted", "pin-required"].includes(
    liveState.state,
  );
  if (activeOrPin) {
    liveLaunchSeq++;
    if (isHostLinked()) {
      sendBridgeCommand("stop", "host");
    } else if (isBrowserLinked()) {
      sendBridgeCommand("stop", "auto");
    }
    updateLiveState({
      source: "standby",
      state: "idle",
      volume: 0,
      userText: "",
      assistantText: "",
      error: "",
    });
    return;
  }
  if (islandWindow && !islandWindow.isDestroyed() && !islandWindow.isVisible()) {
    islandWindow.showInactive();
  }
  void handleLiveStart();
}

function registerLiveHotkey(accelerator) {
  const next = typeof accelerator === "string" && accelerator.trim()
    ? accelerator.trim()
    : DEFAULT_LIVE_HOTKEY;
  if (currentLiveHotkey) {
    try {
      globalShortcut.unregister(currentLiveHotkey);
    } catch {}
    currentLiveHotkey = null;
  }
  try {
    const ok = globalShortcut.register(next, toggleLiveFromHotkey);
    if (ok) {
      currentLiveHotkey = next;
      return true;
    }
  } catch {}
  // Fallback to default if the requested accelerator couldn't be registered
  if (next !== DEFAULT_LIVE_HOTKEY) {
    try {
      const ok = globalShortcut.register(DEFAULT_LIVE_HOTKEY, toggleLiveFromHotkey);
      if (ok) currentLiveHotkey = DEFAULT_LIVE_HOTKEY;
    } catch {}
  }
  return false;
}

ipcMain.on("island:live-toggle-mute", () => {
  if (isHostLinked()) {
    sendBridgeCommand("toggleMute", "host");
  } else if (isBrowserLinked()) {
    sendBridgeCommand("toggleMute", "auto");
  }
});

// Dynamic Island settings (intro animation & inbox notifications)
function readIslandSettings() {
  try {
    if (!fs.existsSync(ISLAND_SETTINGS_PATH)) {
      return { ...DEFAULT_ISLAND_SETTINGS };
    }
    const raw = fs.readFileSync(ISLAND_SETTINGS_PATH, "utf8");
    const parsed = JSON.parse(raw);
    return {
      introAnimation:
        typeof parsed?.introAnimation === "boolean"
          ? parsed.introAnimation
          : DEFAULT_ISLAND_SETTINGS.introAnimation,
      inboxNotifications:
        typeof parsed?.inboxNotifications === "boolean"
          ? parsed.inboxNotifications
          : DEFAULT_ISLAND_SETTINGS.inboxNotifications,
    };
  } catch {
    return { ...DEFAULT_ISLAND_SETTINGS };
  }
}

function writeIslandSettings(patch) {
  const current = readIslandSettings();
  const next = {
    introAnimation:
      typeof patch?.introAnimation === "boolean"
        ? patch.introAnimation
        : current.introAnimation,
    inboxNotifications:
      typeof patch?.inboxNotifications === "boolean"
        ? patch.inboxNotifications
        : current.inboxNotifications,
  };
  try {
    fs.mkdirSync(STARTUP_DIR, { recursive: true });
    fs.writeFileSync(ISLAND_SETTINGS_PATH, JSON.stringify(next, null, 2), "utf8");
  } catch {
    // ignore write error
  }
  broadcastToRenderer("island:settings-changed", next);
  return next;
}

ipcMain.handle("island:settings-get", () => readIslandSettings());
ipcMain.handle("island:settings-set", (_event, patch) =>
  writeIslandSettings(patch && typeof patch === "object" ? patch : {}),
);

// App Lock & Inbox IPC handlers for Dynamic Island
ipcMain.handle("island:app-lock-status", async () => {
  try {
    const res = await fetch(`${DOODLE_URL}/api/app-lock`, { cache: "no-store" });
    if (!res.ok) return { enabled: false, hasPin: false, reachable: false };
    const data = await res.json().catch(() => ({}));
    return {
      enabled: Boolean(data?.enabled),
      hasPin: Boolean(data?.hasPin),
      reachable: true,
    };
  } catch {
    return { enabled: false, hasPin: false, reachable: false };
  }
});

ipcMain.handle("island:verify-pin", async (_event, pin) => {
  const cleanPin = String(pin || "").trim();
  if (!/^\d{6}$/.test(cleanPin)) {
    return { ok: false, error: "Enter 6 digits" };
  }
  try {
    const res = await fetch(`${DOODLE_URL}/api/app-lock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "verify", pin: cleanPin }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok) {
      return { ok: false, error: "Incorrect PIN" };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "Verification failed" };
  }
});

ipcMain.handle("island:inbox-get", async () => {
  try {
    const res = await fetch(`${DOODLE_URL}/api/inbox`, { cache: "no-store" });
    if (!res.ok) return { ok: false, messages: [], unreadCount: 0, error: "Could not load inbox" };
    const data = await res.json().catch(() => ({}));
    return {
      ok: true,
      messages: Array.isArray(data?.messages) ? data.messages : [],
      unreadCount: typeof data?.unreadCount === "number" ? data.unreadCount : 0,
    };
  } catch {
    return { ok: false, messages: [], unreadCount: 0, error: "Doodle server offline" };
  }
});

ipcMain.handle("island:inbox-update", async (_event, payload) => {
  try {
    const res = await fetch(`${DOODLE_URL}/api/inbox`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload || {}),
    });
    if (!res.ok) return { ok: false, error: "Update failed" };
    const data = await res.json().catch(() => ({}));
    return {
      ok: true,
      messages: Array.isArray(data?.messages) ? data.messages : [],
      unreadCount: typeof data?.unreadCount === "number" ? data.unreadCount : 0,
    };
  } catch {
    return { ok: false, error: "Doodle server offline" };
  }
});

ipcMain.handle("island:inbox-delete", async (_event, payload) => {
  try {
    const res = await fetch(`${DOODLE_URL}/api/inbox`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload || {}),
    });
    if (!res.ok) return { ok: false, error: "Delete failed" };
    const data = await res.json().catch(() => ({}));
    return {
      ok: true,
      messages: Array.isArray(data?.messages) ? data.messages : [],
      unreadCount: typeof data?.unreadCount === "number" ? data.unreadCount : 0,
    };
  } catch {
    return { ok: false, error: "Doodle server offline" };
  }
});

ipcMain.handle("island:inbox-reply", async (_event, payload) => {
  try {
    const res = await fetch(`${DOODLE_URL}/api/inbox`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload || {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || "Failed to send reply" };
    }
    return {
      ok: true,
      sentMessage: data?.sentMessage || "",
      messages: Array.isArray(data?.messages) ? data.messages : [],
      unreadCount: typeof data?.unreadCount === "number" ? data.unreadCount : 0,
    };
  } catch {
    return { ok: false, error: "Doodle server offline" };
  }
});

ipcMain.handle("island:discord-status", () => discordActivity);

app.whenReady().then(() => {
  if (process.platform === "darwin") app.dock.hide();
  session.defaultSession.setPermissionRequestHandler(
    (_webContents, permission, callback) => {
      callback(
        permission === "media" ||
          permission === "clipboard-read" ||
          permission === "notifications",
      );
    },
  );
  ensureStartupInitialized();
  startBridgeServer();
  createIslandWindow();
  createTray();

  // Global hotkey to toggle Dynamic Island from any app
  globalShortcut.register("CommandOrControl+Shift+Space", () => {
    if (!islandWindow || islandWindow.isDestroyed()) return;
    const d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    islandWindow.setPosition(
      Math.round(d.bounds.x + (d.bounds.width - WINDOW_WIDTH) / 2),
      d.bounds.y,
    );
    islandWindow.show();
    islandWindow.focus();
    islandWindow.webContents.send("toggle");
  });

  // Global hotkey to toggle Gemini Live Mode in Dynamic Island (default Ctrl+Enter)
  registerLiveHotkey(readLiveHotkey());

  // Clipboard history watcher
  let lastClip = "";
  try {
    const initClip = clipboard.readText();
    if (typeof initClip === "string") lastClip = initClip;
  } catch {}
  setInterval(() => {
    if (!islandWindow || islandWindow.isDestroyed()) return;
    try {
      const t = clipboard.readText();
      if (typeof t === "string" && t && t !== lastClip) {
        lastClip = t;
        islandWindow.webContents.send("clip", t.slice(0, 300));
      }
    } catch {}
  }, 800);

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createIslandWindow();
    }
  });
});

app.on("will-quit", () => globalShortcut.unregisterAll());

app.on("window-all-closed", () => {
  if (bridgeServer) {
    try {
      bridgeServer.close();
    } catch {}
  }
  app.quit();
});
