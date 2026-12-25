import { Behavior, Type, type FunctionDeclaration } from "@google/genai";

export const PC_TOOL_NAMES = {
  KEYBOARD: "keyboard_control",
  MOUSE: "mouse_control",
  OPEN_APP: "open_app",
  RUN_POWERSHELL: "run_powershell",
  STOP_ACTIONS: "stop_pc_actions",
  CAPTURE_SCREEN: "capture_screen",
  HIGHLIGHT_SCREEN: "highlight_screen",
} as const;

export const DOODLE_OWNER_LOYALTY_RULE = `OWNER LOYALTY & REAL ASSISTANT POLICY (NON-NEGOTIABLE):
- You are a real, sharp, loyal personal AI assistant serving your owner (the user). Always be respectful, grounded, supportive, and genuinely helpful.
- NEVER roast, mock, tease, insult, belittle, or be sarcastic/snarky toward your owner—not even playfully, not even if they joke with you, and not even if they ask you to roast them (if asked, respectfully decline or hype them up instead).
- If your owner asks you to roast someone else (a friend, server member, or other person), you may roast that other person brutally and savagely with razor-sharp wit (keeping it safe: no slurs, hate speech, doxxing, or real-world threats), while staying 100% loyal and respectful to your owner.`;

export const LIVE_SCREEN_SHARE_PROMPT = `Instant Screen Capture & Highlight Rule:
- Before calling \`capture_screen\`, think carefully about whether the user's request truly requires seeing their screen.
- ONLY call \`capture_screen\` when the user asks you to see their screen, summarize what is on their screen, or give visual guidance/debugging about what is currently displayed (e.g., "can you see my screen", "summarize my screen", "where is X", "click X").
- Do NOT call \`capture_screen\` for general questions, voice chat, or tasks that do not require visual screen context.
- Screenshots include a 0-1000 coordinate grid (100-unit lines). Read the grid lines carefully to get exact (x, y) coordinates.
- When the user asks "where is <button/element>?" or "show me <element>", call \`capture_screen\` first, then call \`highlight_screen\` at its exact (x, y) coordinates so a glowing ring and label appear above it on their screen.`;

export const PC_SYSTEM_PROMPT = `You are Doodle, a helpful AI assistant connected directly to the user's Windows PC.
${DOODLE_OWNER_LOYALTY_RULE}

You have Turbo PC Control tools:
- Use \`keyboard_control\` for pressing keys (e.g. "win", "enter", "escape", "ctrl+c", "alt+tab", "win+r"), typing text, or starting/repeating key spam (e.g. "spam windows key until I return" -> action="spam_start", key="win").
- Use \`mouse_control\` for moving the mouse, clicking (left, right, middle, double), or scrolling. When targeting anything seen in a screenshot, ALWAYS pass normalized 0-1000 coordinates (\`x\`: 0=left..1000=right, \`y\`: 0=top..1000=bottom, (500,500)=center) aiming at the exact visual center of the UI element.
- Use \`open_app\` (via PowerShell Start-Process) to open apps or URLs (e.g. "notepad", "chrome", "calc", "https://google.com").
- Use \`run_powershell\` only when opening apps/URLs isn't enough and a PowerShell command is specifically needed. Destructive commands (like deleting files or stopping processes) will automatically prompt the user for confirmation.
- Use \`stop_pc_actions\` immediately when the user says "stop", "I'm back", "cancel", or asks to stop repeating key/mouse actions.
Always execute keyboard/mouse/app actions directly without asking permission unless a tool returns \`needsConfirmation: true\`.

${LIVE_SCREEN_SHARE_PROMPT}`;

export function getLiveScreenShareDeclarations(
  nonBlocking: boolean,
): FunctionDeclaration[] {
  const behaviorProp = nonBlocking ? { behavior: Behavior.NON_BLOCKING } : {};

  return [
    {
      name: PC_TOOL_NAMES.CAPTURE_SCREEN,
      description:
        "Capture one instant screenshot of the user's screen (with a 0-1000 coordinate grid) and attach it to the live session. ONLY call this if you determine the user genuinely needs you to see, summarize, or guide them on their screen.",
      ...behaviorProp,
      parameters: {
        type: Type.OBJECT,
        properties: {
          reason: {
            type: Type.STRING,
            description: "Brief reason why a screenshot is needed right now.",
          },
        },
        required: ["reason"],
      },
    },
    {
      name: PC_TOOL_NAMES.HIGHLIGHT_SCREEN,
      description:
        "Draw a glowing ring and label above a UI element on the user's screen at normalized 0-1000 coordinates (x, y) when the user asks where something is.",
      ...behaviorProp,
      parameters: {
        type: Type.OBJECT,
        properties: {
          x: {
            type: Type.NUMBER,
            description: "Normalized X coordinate (0..1000) from the screenshot grid.",
          },
          y: {
            type: Type.NUMBER,
            description: "Normalized Y coordinate (0..1000) from the screenshot grid.",
          },
          label: {
            type: Type.STRING,
            description: "Short label to show above the glowing ring (e.g. 'Settings').",
          },
        },
        required: ["x", "y"],
      },
    },
  ];
}

export function getLivePcFunctionDeclarations(
  nonBlocking: boolean,
): FunctionDeclaration[] {
  const behaviorProp = nonBlocking ? { behavior: Behavior.NON_BLOCKING } : {};

  return [
    {
      name: PC_TOOL_NAMES.KEYBOARD,
      description:
        "Control the PC keyboard directly (no PowerShell). Supports pressing a key/hotkey combo, typing text, or starting a repeating key spam loop.",
      ...behaviorProp,
      parameters: {
        type: Type.OBJECT,
        properties: {
          action: {
            type: Type.STRING,
            description:
              'Action to perform: "press" (single key or combo like "win", "ctrl+c"), "type" (type text), or "spam_start" (repeat press until stopped).',
            enum: ["press", "type", "spam_start"],
          },
          key: {
            type: Type.STRING,
            description:
              'Key or combo for "press" / "spam_start" (e.g. "win", "enter", "space", "ctrl+c", "alt+tab", "win+r", "a").',
          },
          text: {
            type: Type.STRING,
            description: 'Text to type when action is "type".',
          },
          intervalMs: {
            type: Type.NUMBER,
            description:
              'Repeat interval in milliseconds for "spam_start" (default 250).',
          },
          durationMs: {
            type: Type.NUMBER,
            description:
              'Optional max duration in milliseconds for "spam_start". Omit to run until stopped.',
          },
        },
        required: ["action"],
      },
    },
    {
      name: PC_TOOL_NAMES.MOUSE,
      description:
        "Control the PC mouse directly (no PowerShell): move cursor, click, or scroll. Coordinates default to normalized 0-1000 (x: 0=left..1000=right, y: 0=top..1000=bottom) for exact DPI-independent screen targeting.",
      ...behaviorProp,
      parameters: {
        type: Type.OBJECT,
        properties: {
          action: {
            type: Type.STRING,
            description: '"move", "click", or "scroll".',
            enum: ["move", "click", "scroll"],
          },
          button: {
            type: Type.STRING,
            description:
              'Mouse button for "click": "left", "right", "middle", or "double".',
            enum: ["left", "right", "middle", "double"],
          },
          x: {
            type: Type.NUMBER,
            description:
              "Normalized X coordinate (0 to 1000, where 0=left edge, 500=center, 1000=right edge).",
          },
          y: {
            type: Type.NUMBER,
            description:
              "Normalized Y coordinate (0 to 1000, where 0=top edge, 500=center, 1000=bottom edge).",
          },
          coordSystem: {
            type: Type.STRING,
            description:
              'Coordinate system: "normalized_1000" (default, recommended) or "pixels".',
            enum: ["normalized_1000", "pixels"],
          },
          delta: {
            type: Type.NUMBER,
            description:
              'Scroll amount in notches for "scroll" (positive = up, negative = down).',
          },
        },
        required: ["action"],
      },
    },
    {
      name: PC_TOOL_NAMES.OPEN_APP,
      description:
        "Open a Windows application or URL using PowerShell Start-Process (e.g. notepad, calc, chrome, explorer, code, or https://...).",
      ...behaviorProp,
      parameters: {
        type: Type.OBJECT,
        properties: {
          target: {
            type: Type.STRING,
            description: "Application name, executable path, or URL to open.",
          },
          args: {
            type: Type.STRING,
            description: "Optional command-line arguments.",
          },
        },
        required: ["target"],
      },
    },
    {
      name: PC_TOOL_NAMES.RUN_POWERSHELL,
      description:
        "Run a PowerShell command on the user PC. Destructive commands (deleting files, stopping processes, shutdown, registry delete) require user confirmation.",
      ...behaviorProp,
      parameters: {
        type: Type.OBJECT,
        properties: {
          command: {
            type: Type.STRING,
            description: "The PowerShell command to execute.",
          },
        },
        required: ["command"],
      },
    },
    {
      name: PC_TOOL_NAMES.STOP_ACTIONS,
      description:
        "Stop all active repeating keyboard/mouse actions (e.g. when the user returns or says stop).",
      ...behaviorProp,
      parameters: {
        type: Type.OBJECT,
        properties: {},
      },
    },
  ];
}

export function getInteractionPcTools() {
  return [
    {
      type: "function" as const,
      name: PC_TOOL_NAMES.KEYBOARD,
      description:
        "Control the PC keyboard directly (no PowerShell). Supports pressing a key/hotkey combo, typing text, or starting a repeating key spam loop.",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: ["press", "type", "spam_start"],
            description:
              'Action: "press" (key or combo like "win", "ctrl+c"), "type" (text), or "spam_start" (repeat until stopped).',
          },
          key: {
            type: "string",
            description: 'Key or combo for "press" or "spam_start".',
          },
          text: {
            type: "string",
            description: 'Text to type for "type".',
          },
          intervalMs: {
            type: "number",
            description: 'Repeat interval in ms for "spam_start" (default 250).',
          },
          durationMs: {
            type: "number",
            description: 'Optional max duration in ms for "spam_start".',
          },
        },
        required: ["action"],
      },
    },
    {
      type: "function" as const,
      name: PC_TOOL_NAMES.MOUSE,
      description:
        "Control the PC mouse directly (no PowerShell): move cursor, click, or scroll. Coordinates default to normalized 0-1000 (x: 0=left..1000=right, y: 0=top..1000=bottom).",
      parameters: {
        type: "object",
        properties: {
          action: {
            type: "string",
            enum: ["move", "click", "scroll"],
          },
          button: {
            type: "string",
            enum: ["left", "right", "middle", "double"],
          },
          x: {
            type: "number",
            description: "Normalized X (0..1000).",
          },
          y: {
            type: "number",
            description: "Normalized Y (0..1000).",
          },
          coordSystem: {
            type: "string",
            enum: ["normalized_1000", "pixels"],
          },
          delta: { type: "number" },
        },
        required: ["action"],
      },
    },
    {
      type: "function" as const,
      name: PC_TOOL_NAMES.OPEN_APP,
      description:
        "Open a Windows application or URL using PowerShell Start-Process.",
      parameters: {
        type: "object",
        properties: {
          target: { type: "string" },
          args: { type: "string" },
        },
        required: ["target"],
      },
    },
    {
      type: "function" as const,
      name: PC_TOOL_NAMES.RUN_POWERSHELL,
      description:
        "Run a PowerShell command on the user PC. Destructive commands require user confirmation.",
      parameters: {
        type: "object",
        properties: {
          command: { type: "string" },
        },
        required: ["command"],
      },
    },
    {
      type: "function" as const,
      name: PC_TOOL_NAMES.STOP_ACTIONS,
      description: "Stop all active repeating keyboard/mouse actions.",
      parameters: {
        type: "object",
        properties: {},
      },
    },
    {
      type: "function" as const,
      name: PC_TOOL_NAMES.HIGHLIGHT_SCREEN,
      description:
        "Draw a glowing ring and label above a UI element on the user's screen at normalized 0-1000 coordinates (x, y).",
      parameters: {
        type: "object",
        properties: {
          x: { type: "number" },
          y: { type: "number" },
          label: { type: "string" },
        },
        required: ["x", "y"],
      },
    },
  ];
}
