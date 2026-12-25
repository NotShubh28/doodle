"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { makeAssistantToolUI } from "@assistant-ui/react";
import {
  CheckIcon,
  ShieldAlertIcon,
  SquareIcon,
  TerminalIcon,
  XIcon,
} from "lucide-react";
import AgentGate from "@/components/AgentGate";
import { Button } from "@/components/ui/button";

export function StopPcActionsButton() {
  const [activeCount, setActiveCount] = useState(0);

  const pollTasks = useCallback(async () => {
    try {
      const res = await fetch("/api/pc-control");
      if (!res.ok) return;
      const data = await res.json();
      setActiveCount(Array.isArray(data.activeTasks) ? data.activeTasks.length : 0);
    } catch {
      // Ignore polling errors
    }
  }, []);

  useEffect(() => {
    pollTasks();
    const onStart = () => {
      void pollTasks();
    };
    window.addEventListener("doodle:pc-action-started", onStart);
    return () => window.removeEventListener("doodle:pc-action-started", onStart);
  }, [pollTasks]);

  useEffect(() => {
    if (activeCount === 0) return;
    const timer = setInterval(pollTasks, 1500);
    return () => clearInterval(timer);
  }, [activeCount, pollTasks]);

  if (activeCount === 0) return null;

  const handleStop = async () => {
    await fetch("/api/pc-control", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "stop_pc_actions", args: {} }),
    });
    setActiveCount(0);
  };

  return (
    <Button
      type="button"
      variant="destructive"
      size="sm"
      onClick={handleStop}
      className="h-8 gap-1.5 rounded-full px-3 text-xs"
    >
      <SquareIcon className="size-3 fill-current" aria-hidden="true" />
      <span>Stop PC ({activeCount})</span>
    </Button>
  );
}

type RunPowershellArgs = {
  command?: string;
};

type RunPowershellResult = {
  ok?: boolean;
  needsConfirmation?: boolean;
  command?: string;
  reason?: string;
  stdout?: string;
  stderr?: string;
  error?: string;
};

export const RunPowershellToolUI = makeAssistantToolUI<
  RunPowershellArgs,
  RunPowershellResult
>({
  toolName: "run_powershell",
  render: ({ args, result, status }) => {
    const [decision, setDecision] = useState<
      "idle" | "running" | "approved" | "denied"
    >("idle");
    const [execResult, setExecResult] = useState<RunPowershellResult | null>(
      null,
    );

    const command = result?.command || args?.command || "";
    const needsConfirm = Boolean(result?.needsConfirmation);

    const handleApprove = async () => {
      setDecision("running");
      try {
        const res = await fetch("/api/pc-control", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: "run_powershell",
            args: { command },
            confirmed: true,
          }),
        });
        const data = (await res.json()) as RunPowershellResult;
        setExecResult(data);
        setDecision("approved");
      } catch (err) {
        setExecResult({
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
        setDecision("approved");
      }
    };

    if (needsConfirm && decision === "idle") {
      const gate = (
        <div className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2">
          <AgentGate
            title={result?.reason || "Run PowerShell command?"}
            description={command}
            reversible={false}
            showScope={false}
            onDecision={(next) => {
              if (next === "allow") {
                void handleApprove();
              } else if (next === "deny") {
                setDecision("denied");
              }
            }}
          />
        </div>
      );
      return typeof document !== "undefined"
        ? createPortal(gate, document.body)
        : gate;
    }

    const finalResult = execResult ?? result;
    return (
      <div className="bg-muted/40 my-1.5 flex flex-col gap-1 rounded-lg border px-3 py-2 text-xs">
        <div className="flex items-center gap-1.5 font-medium">
          <TerminalIcon className="text-muted-foreground size-3.5" aria-hidden="true" />
          <span className="truncate font-mono">{command || "PowerShell"}</span>
          <span className="text-muted-foreground ms-auto">
            {decision === "denied"
              ? "Denied"
              : decision === "running" || status.type === "running"
                ? "Running..."
                : finalResult?.ok
                  ? "Done"
                  : "Error"}
          </span>
        </div>
        {finalResult?.stdout && (
          <pre className="text-muted-foreground max-h-32 overflow-auto font-mono text-[11px] whitespace-pre-wrap">
            {finalResult.stdout}
          </pre>
        )}
        {(finalResult?.stderr || finalResult?.error) && (
          <pre className="text-destructive max-h-24 overflow-auto font-mono text-[11px] whitespace-pre-wrap">
            {finalResult.stderr || finalResult.error}
          </pre>
        )}
      </div>
    );
  },
});
