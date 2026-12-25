import koffi from "koffi";

// Win32 SendInput constants
const INPUT_MOUSE = 0;
const INPUT_KEYBOARD = 1;

const KEYEVENTF_KEYUP = 0x0002;
const KEYEVENTF_UNICODE = 0x0004;

const MOUSEEVENTF_MOVE = 0x0001;
const MOUSEEVENTF_LEFTDOWN = 0x0002;
const MOUSEEVENTF_LEFTUP = 0x0004;
const MOUSEEVENTF_RIGHTDOWN = 0x0008;
const MOUSEEVENTF_RIGHTUP = 0x0010;
const MOUSEEVENTF_MIDDLEDOWN = 0x0020;
const MOUSEEVENTF_MIDDLEUP = 0x0040;
const MOUSEEVENTF_WHEEL = 0x0800;
const MOUSEEVENTF_ABSOLUTE = 0x8000;

const SM_CXSCREEN = 0;
const SM_CYSCREEN = 1;

const MOUSEINPUT = koffi.struct("MOUSEINPUT", {
  dx: "long",
  dy: "long",
  mouseData: "uint32",
  dwFlags: "uint32",
  time: "uint32",
  dwExtraInfo: "uintptr_t",
});

const KEYBDINPUT = koffi.struct("KEYBDINPUT", {
  wVk: "uint16",
  wScan: "uint16",
  dwFlags: "uint32",
  time: "uint32",
  dwExtraInfo: "uintptr_t",
});

const HARDWAREINPUT = koffi.struct("HARDWAREINPUT", {
  uMsg: "uint32",
  wParamL: "uint16",
  wParamH: "uint16",
});

const INPUT_UNION = koffi.union("INPUT_UNION", {
  mi: MOUSEINPUT,
  ki: KEYBDINPUT,
  hi: HARDWAREINPUT,
});

const INPUT = koffi.struct("INPUT", {
  type: "uint32",
  u: INPUT_UNION,
});

let user32: ReturnType<typeof koffi.load> | null = null;
let SendInputFn:
  | ((cInputs: number, pInputs: unknown[], cbSize: number) => number)
  | null = null;
let SetCursorPosFn: ((x: number, y: number) => number) | null = null;
let GetSystemMetricsFn: ((nIndex: number) => number) | null = null;

function ensureUser32() {
  if (user32) return;
  user32 = koffi.load("user32.dll");
  // Enable Per-Monitor DPI Awareness v2 (-4) so GetSystemMetrics and SetCursorPos
  // operate in true physical pixels matching DPI-aware screenshots.
  try {
    const setDpiCtx = user32.func(
      "bool __stdcall SetProcessDpiAwarenessContext(intptr_t value)",
    );
    if (!setDpiCtx(-4)) {
      const setDpiAware = user32.func("bool __stdcall SetProcessDPIAware()");
      setDpiAware();
    }
  } catch {
    try {
      const setDpiAware = user32.func("bool __stdcall SetProcessDPIAware()");
      setDpiAware();
    } catch {
      // Ignore if already set by host process
    }
  }
  SendInputFn = user32.func("uint32 __stdcall SendInput(uint32 cInputs, INPUT *pInputs, int32 cbSize)");
  SetCursorPosFn = user32.func("int32 __stdcall SetCursorPos(int32 X, int32 Y)");
  GetSystemMetricsFn = user32.func("int32 __stdcall GetSystemMetrics(int32 nIndex)");
}

const INPUT_SIZE = koffi.sizeof(INPUT);

const VK_MAP: Record<string, number> = {
  backspace: 0x08,
  bs: 0x08,
  tab: 0x09,
  enter: 0x0d,
  return: 0x0d,
  shift: 0x10,
  lshift: 0xa0,
  rshift: 0xa1,
  ctrl: 0x11,
  control: 0x11,
  lctrl: 0xa2,
  rctrl: 0xa3,
  alt: 0x12,
  menu: 0x12,
  lalt: 0xa4,
  ralt: 0xa5,
  pause: 0x13,
  capslock: 0x14,
  esc: 0x1b,
  escape: 0x1b,
  space: 0x20,
  spacebar: 0x20,
  pageup: 0x21,
  pgup: 0x21,
  pagedown: 0x22,
  pgdn: 0x22,
  end: 0x23,
  home: 0x24,
  left: 0x25,
  up: 0x26,
  right: 0x27,
  down: 0x28,
  printscreen: 0x2c,
  prtsc: 0x2c,
  insert: 0x2d,
  ins: 0x2d,
  delete: 0x2e,
  del: 0x2e,
  win: 0x5b,
  lwin: 0x5b,
  windows: 0x5b,
  super: 0x5b,
  meta: 0x5b,
  rwin: 0x5c,
  apps: 0x5d,
  f1: 0x70,
  f2: 0x71,
  f3: 0x72,
  f4: 0x73,
  f5: 0x74,
  f6: 0x75,
  f7: 0x76,
  f8: 0x77,
  f9: 0x78,
  f10: 0x79,
  f11: 0x7a,
  f12: 0x7b,
  volumemute: 0xad,
  mute: 0xad,
  volumedown: 0xae,
  volumeup: 0xaf,
  mediaplaypause: 0xb3,
  playpause: 0xb3,
  medianext: 0xb0,
  mediaprev: 0xb1,
};

function resolveVirtualKey(token: string): number {
  const norm = token.trim().toLowerCase().replace(/[\s_-]+/g, "");
  if (VK_MAP[norm] !== undefined) return VK_MAP[norm]!;
  if (norm.length === 1) {
    const code = norm.toUpperCase().charCodeAt(0);
    if ((code >= 48 && code <= 57) || (code >= 65 && code <= 90)) {
      return code;
    }
  }
  throw new Error(`Unknown key name: "${token}"`);
}

function makeKeyInput(wVk: number, wScan: number, dwFlags: number) {
  return {
    type: INPUT_KEYBOARD,
    u: {
      ki: {
        wVk,
        wScan,
        dwFlags,
        time: 0,
        dwExtraInfo: 0,
      },
    },
  };
}

function makeMouseInput(
  dx: number,
  dy: number,
  mouseData: number,
  dwFlags: number,
) {
  return {
    type: INPUT_MOUSE,
    u: {
      mi: {
        dx,
        dy,
        mouseData,
        dwFlags,
        time: 0,
        dwExtraInfo: 0,
      },
    },
  };
}

export function pressKeyCombo(combo: string): void {
  ensureUser32();
  const parts = combo
    .split("+")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    throw new Error("Key combo cannot be empty.");
  }

  const vks = parts.map(resolveVirtualKey);
  const events = [
    ...vks.map((vk) => makeKeyInput(vk, 0, 0)),
    ...[...vks].reverse().map((vk) => makeKeyInput(vk, 0, KEYEVENTF_KEYUP)),
  ];
  SendInputFn!(events.length, events, INPUT_SIZE);
}

export function typeUnicodeText(text: string): void {
  ensureUser32();
  if (!text) return;

  const events: ReturnType<typeof makeKeyInput>[] = [];
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (ch === "\n") {
      events.push(makeKeyInput(0x0d, 0, 0));
      events.push(makeKeyInput(0x0d, 0, KEYEVENTF_KEYUP));
      continue;
    }
    const code = text.charCodeAt(i);
    events.push(makeKeyInput(0, code, KEYEVENTF_UNICODE));
    events.push(makeKeyInput(0, code, KEYEVENTF_UNICODE | KEYEVENTF_KEYUP));
  }
  if (events.length > 0) {
    SendInputFn!(events.length, events, INPUT_SIZE);
  }
}

function toPhysicalPixels(
  x: number,
  y: number,
  coordSystem: "normalized_1000" | "pixels" = "normalized_1000",
): { px: number; py: number; absX: number; absY: number } {
  ensureUser32();
  const screenW = Math.max(1, GetSystemMetricsFn!(SM_CXSCREEN));
  const screenH = Math.max(1, GetSystemMetricsFn!(SM_CYSCREEN));

  let px: number;
  let py: number;
  if (coordSystem === "normalized_1000") {
    const nx = Math.max(0, Math.min(1000, x));
    const ny = Math.max(0, Math.min(1000, y));
    px = Math.round((nx / 1000) * (screenW - 1));
    py = Math.round((ny / 1000) * (screenH - 1));
  } else {
    px = Math.max(0, Math.min(screenW - 1, Math.round(x)));
    py = Math.max(0, Math.min(screenH - 1, Math.round(y)));
  }

  const absX = Math.round((px * 65535) / Math.max(1, screenW - 1));
  const absY = Math.round((py * 65535) / Math.max(1, screenH - 1));
  return { px, py, absX, absY };
}

export function moveMouse(
  x: number,
  y: number,
  coordSystem: "normalized_1000" | "pixels" = "normalized_1000",
): { px: number; py: number } {
  const { px, py, absX, absY } = toPhysicalPixels(x, y, coordSystem);
  SetCursorPosFn!(px, py);
  SendInputFn!(
    1,
    [makeMouseInput(absX, absY, 0, MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE)],
    INPUT_SIZE,
  );
  return { px, py };
}

export function clickMouse(
  button: "left" | "right" | "middle" | "double",
  x?: number,
  y?: number,
  coordSystem: "normalized_1000" | "pixels" = "normalized_1000",
): { px?: number; py?: number } {
  ensureUser32();
  let moved: { px: number; py: number } | undefined;
  if (x !== undefined && y !== undefined) {
    moved = moveMouse(x, y, coordSystem);
  }

  if (button === "double") {
    SendInputFn!(
      4,
      [
        makeMouseInput(0, 0, 0, MOUSEEVENTF_LEFTDOWN),
        makeMouseInput(0, 0, 0, MOUSEEVENTF_LEFTUP),
        makeMouseInput(0, 0, 0, MOUSEEVENTF_LEFTDOWN),
        makeMouseInput(0, 0, 0, MOUSEEVENTF_LEFTUP),
      ],
      INPUT_SIZE,
    );
    return moved ? { px: moved.px, py: moved.py } : {};
  }

  const flags =
    button === "right"
      ? [MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP]
      : button === "middle"
        ? [MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP]
        : [MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP];

  SendInputFn!(
    2,
    [makeMouseInput(0, 0, 0, flags[0]!), makeMouseInput(0, 0, 0, flags[1]!)],
    INPUT_SIZE,
  );
  return moved ? { px: moved.px, py: moved.py } : {};
}

export function scrollMouse(delta: number): void {
  ensureUser32();
  // Standard Windows wheel notch is 120; positive scrolls up, negative scrolls down
  const wheelDelta = Math.round(delta) * 120;
  SendInputFn!(
    1,
    [makeMouseInput(0, 0, wheelDelta >>> 0, MOUSEEVENTF_WHEEL)],
    INPUT_SIZE,
  );
}

// Track active repeat/spam timers across requests in the local Node process
type ActiveSpamTask = {
  id: string;
  key: string;
  intervalMs: number;
  timer: ReturnType<typeof setInterval>;
};

const globalKey = "__doodle_active_spam_tasks__";
const g = globalThis as unknown as Record<string, Map<string, ActiveSpamTask>>;
if (!g[globalKey]) {
  g[globalKey] = new Map<string, ActiveSpamTask>();
}
const activeTasks = g[globalKey]!;

export function startKeySpam(
  key: string,
  intervalMs = 250,
  durationMs?: number,
): { id: string; key: string; intervalMs: number } {
  const clampedInterval = Math.max(50, Math.min(10000, Math.round(intervalMs)));
  const id = `spam_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  // Fire once immediately, then repeat on interval
  pressKeyCombo(key);
  const timer = setInterval(() => {
    try {
      pressKeyCombo(key);
    } catch {
      stopAllPcActions();
    }
  }, clampedInterval);

  activeTasks.set(id, { id, key, intervalMs: clampedInterval, timer });

  if (durationMs && durationMs > 0) {
    setTimeout(() => {
      const task = activeTasks.get(id);
      if (task) {
        clearInterval(task.timer);
        activeTasks.delete(id);
      }
    }, durationMs);
  }

  return { id, key, intervalMs: clampedInterval };
}

export function stopAllPcActions(): { stoppedCount: number } {
  const count = activeTasks.size;
  for (const task of activeTasks.values()) {
    clearInterval(task.timer);
  }
  activeTasks.clear();
  return { stoppedCount: count };
}

export function getActivePcTasks(): Array<{
  id: string;
  key: string;
  intervalMs: number;
}> {
  return Array.from(activeTasks.values()).map(({ id, key, intervalMs }) => ({
    id,
    key,
    intervalMs,
  }));
}
