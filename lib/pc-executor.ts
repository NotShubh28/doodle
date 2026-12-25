import {
  clickMouse,
  moveMouse,
  pressKeyCombo,
  scrollMouse,
  startKeySpam,
  stopAllPcActions,
  typeUnicodeText,
} from "@/lib/pc-input";
import {
  captureInstantScreenshot,
  detectDestructiveCommand,
  highlightScreenRegion,
  openAppOrUrl,
  runPowerShellCommand,
} from "@/lib/pc-shell";
import { PC_TOOL_NAMES } from "@/lib/pc-tools";

export async function executePcToolCall(
  name: string,
  args: Record<string, unknown>,
  confirmed = false,
): Promise<Record<string, unknown>> {
  switch (name) {
    case PC_TOOL_NAMES.KEYBOARD: {
      const action = String(args.action ?? "press");
      if (action === "press") {
        const key = String(args.key ?? "");
        pressKeyCombo(key);
        return { ok: true, action: "press", key };
      }
      if (action === "type") {
        const text = String(args.text ?? "");
        typeUnicodeText(text);
        return { ok: true, action: "type", length: text.length };
      }
      if (action === "spam_start") {
        const key = String(args.key ?? "win");
        const intervalMs =
          typeof args.intervalMs === "number" ? args.intervalMs : 250;
        const durationMs =
          typeof args.durationMs === "number" ? args.durationMs : undefined;
        const started = startKeySpam(key, intervalMs, durationMs);
        return { ok: true, action: "spam_start", ...started };
      }
      throw new Error(`Unsupported keyboard action: ${action}`);
    }

    case PC_TOOL_NAMES.MOUSE: {
      const action = String(args.action ?? "click");
      const coordSystem =
        args.coordSystem === "pixels" ? "pixels" : "normalized_1000";
      if (action === "move") {
        const moved = moveMouse(
          Number(args.x ?? 500),
          Number(args.y ?? 500),
          coordSystem,
        );
        return { ok: true, action: "move", coordSystem, ...moved };
      }
      if (action === "click") {
        const button = String(args.button ?? "left") as
          | "left"
          | "right"
          | "middle"
          | "double";
        const x = typeof args.x === "number" ? args.x : undefined;
        const y = typeof args.y === "number" ? args.y : undefined;
        const clicked = clickMouse(button, x, y, coordSystem);
        return { ok: true, action: "click", button, coordSystem, ...clicked };
      }
      if (action === "scroll") {
        const delta = Number(args.delta ?? -3);
        scrollMouse(delta);
        return { ok: true, action: "scroll", delta };
      }
      throw new Error(`Unsupported mouse action: ${action}`);
    }

    case PC_TOOL_NAMES.OPEN_APP: {
      const target = String(args.target ?? "");
      const appArgs = typeof args.args === "string" ? args.args : undefined;
      const res = await openAppOrUrl(target, appArgs);
      return { ok: true, ...res };
    }

    case PC_TOOL_NAMES.RUN_POWERSHELL: {
      const command = String(args.command ?? "");
      const dangerReason = detectDestructiveCommand(command);
      if (dangerReason && !confirmed) {
        return {
          ok: false,
          needsConfirmation: true,
          command,
          reason: dangerReason,
        };
      }
      const res = await runPowerShellCommand(command);
      return { ok: true, ...res };
    }

    case PC_TOOL_NAMES.STOP_ACTIONS: {
      const res = stopAllPcActions();
      return { ok: true, ...res };
    }

    case PC_TOOL_NAMES.CAPTURE_SCREEN: {
      const shot = await captureInstantScreenshot(1280);
      return { ok: true, ...shot };
    }

    case PC_TOOL_NAMES.HIGHLIGHT_SCREEN: {
      const x = Number(args.x ?? 500);
      const y = Number(args.y ?? 500);
      const label = typeof args.label === "string" ? args.label : "";
      return highlightScreenRegion(x, y, label, 4000);
    }

    default:
      throw new Error(`Unknown PC tool: ${name}`);
  }
}
