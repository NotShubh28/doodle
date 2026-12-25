"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useChat } from "@ai-sdk/react";
import {
  AssistantRuntimeProvider,
  useAui,
  useAuiState,
  useRemoteThreadListRuntime,
} from "@assistant-ui/react";
import { useAISDKRuntime, AssistantChatTransport } from "@assistant-ui/ai-sdk";
import { AfkBriefingDialog } from "@/components/afk-briefing-dialog";
import { DoodleModelSelector } from "@/components/doodle-model-selector";
import { AgentStatus } from "@/components/agent-status.aui";
import { ContextDisplay } from "@/components/context-display.aui";
import { GeminiLiveDialog } from "@/components/gemini-live-dialog";
import { useLiveMode, LiveModeProvider } from "@/components/live-mode-context";
import SoftAurora from "@/components/SoftAurora";
import {
  RunPowershellToolUI,
  StopPcActionsButton,
} from "@/components/pc-tool-ui";
import { TaskGroup } from "@/components/task-card.aui";
import { ThemeToggle } from "@/components/theme-toggle";
import { Thread } from "@/components/thread.aui";
import { ThreadListSidebar } from "@/components/threadlist-sidebar.aui";
import { Separator } from "@/components/ui/separator";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import {
  API_KEY_CHANGED_EVENT,
  getStoredGoogleApiKey,
  getStoredGroqApiKey,
  getStoredOpenAiApiKey,
  getStoredPcControlEnabled,
} from "@/lib/api-key-storage";
import { createDoodleThreadListAdapter } from "@/lib/local-thread-storage";
import { ensureThreadMode, isValidThreadMode } from "@/lib/thread-metadata";

function ChatModelSelector() {
  const [model, setModel] = useState("gemini-4-hydrogen");
  const [effort, setEffort] = useState("medium");
  const { isLiveOpen } = useLiveMode();
  const prevModelRef = useRef<string | null>(null);
  const api = useAui();

  useEffect(() => {
    if (!model) return;
    const config = {
      config: {
        modelName: model,
        ...(effort ? { reasoningEffort: effort } : undefined),
      },
    };
    return api.modelContext.register({
      getModelContext: () => config,
    });
  }, [api, model, effort]);

  useEffect(() => {
    try {
      const savedModel = window.localStorage.getItem("doodle_selected_model");
      const savedEffort = window.localStorage.getItem("doodle_selected_effort");
      if (savedModel) {
        setModel(savedModel);
        window.dispatchEvent(
          new CustomEvent("doodle:model-change", { detail: savedModel }),
        );
      }
      if (savedEffort) setEffort(savedEffort);
    } catch {}
  }, []);

  useEffect(() => {
    if (isLiveOpen) {
      if (model !== "gemini-4-live") {
        prevModelRef.current = model;
        setModel("gemini-4-live");
        window.dispatchEvent(
          new CustomEvent("doodle:model-change", { detail: "gemini-4-live" }),
        );
      }
    } else if (prevModelRef.current) {
      const restored = prevModelRef.current;
      setModel(restored);
      prevModelRef.current = null;
      window.dispatchEvent(
        new CustomEvent("doodle:model-change", { detail: restored }),
      );
    }
  }, [isLiveOpen, model]);

  const handleModelChange = (next: string) => {
    setModel(next);
    try {
      window.localStorage.setItem("doodle_selected_model", next);
      window.dispatchEvent(
        new CustomEvent("doodle:model-change", { detail: next }),
      );
    } catch {}
  };

  const handleEffortChange = (next: string) => {
    setEffort(next);
    try {
      window.localStorage.setItem("doodle_selected_effort", next);
    } catch {}
  };

  return (
    <DoodleModelSelector
      value={model}
      onValueChange={handleModelChange}
      effort={effort}
      onEffortChange={handleEffortChange}
    />
  );
}

const threadComponents = {
  ComposerExtra: ChatModelSelector,
  TaskGroup,
};

function useDoodleThreadRuntime() {
  const id = useAuiState((s) => s.threadListItem.id);

  const transport = useMemo(
    () =>
      new AssistantChatTransport({
        api: "/api/chat",
        prepareSendMessagesRequest: async (options) => {
          const googleApiKey = getStoredGoogleApiKey();
          const openaiApiKey = getStoredOpenAiApiKey();
          const groqApiKey = getStoredGroqApiKey();
          const pcControl = getStoredPcControlEnabled();
          const agentMode =
            typeof window !== "undefined"
              ? window.localStorage.getItem("doodle_agent_mode") || "personal"
              : "personal";
          const activeThreadId = options.id || id;
          if (activeThreadId && isValidThreadMode(agentMode)) {
            ensureThreadMode(activeThreadId, agentMode);
          }
          const selectedModel =
            typeof window !== "undefined"
              ? window.localStorage.getItem("doodle_selected_model")?.trim()
              : undefined;
          const selectedEffort =
            typeof window !== "undefined"
              ? window.localStorage.getItem("doodle_selected_effort")?.trim()
              : undefined;
          const existingConfig =
            (options.body as { config?: Record<string, unknown> } | undefined)
              ?.config ?? {};
          return {
            headers: {
              ...(googleApiKey ? { "x-google-api-key": googleApiKey } : {}),
              ...(openaiApiKey ? { "x-openai-api-key": openaiApiKey } : {}),
              ...(groqApiKey ? { "x-groq-api-key": groqApiKey } : {}),
              "x-pc-control": String(pcControl),
              "x-agent-mode": agentMode,
            },
            body: {
              ...options.body,
              config: {
                ...existingConfig,
                ...(existingConfig.modelName
                  ? {}
                  : selectedModel
                    ? { modelName: selectedModel }
                    : {}),
                ...(existingConfig.reasoningEffort
                  ? {}
                  : selectedEffort
                    ? { reasoningEffort: selectedEffort }
                    : {}),
              },
              id: options.id,
              messages: options.messages,
              trigger: options.trigger,
              messageId: options.messageId,
              metadata: options.requestMetadata,
            },
          };
        },
      }),
    [id],
  );

  const chat = useChat({
    id,
    transport,
  });

  const runtime = useAISDKRuntime(chat, {
    unstable_enableMessageQueue: true,
  });

  useEffect(() => {
    transport.setRuntime(runtime);
  }, [transport, runtime]);

  return runtime;
}

export const Assistant = () => {
  const adapter = useMemo(() => createDoodleThreadListAdapter(), []);

  useEffect(() => {
    const bootstrapMcp = () => {
      const apiKey = getStoredGoogleApiKey();
      const openaiKey = getStoredOpenAiApiKey();
      const groqKey = getStoredGroqApiKey();
      const discordHeaders: Record<string, string> = {};
      if (apiKey) discordHeaders["x-google-api-key"] = apiKey;
      if (openaiKey) discordHeaders["x-openai-api-key"] = openaiKey;
      if (groqKey) discordHeaders["x-groq-api-key"] = groqKey;
      void fetch("/api/mcp").catch(() => {});
      void fetch("/api/discord", {
        headers:
          Object.keys(discordHeaders).length > 0 ? discordHeaders : undefined,
      }).catch(() => {});
    };
    bootstrapMcp();
    window.addEventListener(API_KEY_CHANGED_EVENT, bootstrapMcp);
    return () => {
      window.removeEventListener(API_KEY_CHANGED_EVENT, bootstrapMcp);
    };
  }, []);

  const runtime = useRemoteThreadListRuntime({
    runtimeHook: useDoodleThreadRuntime,
    adapter,
    allowNesting: true,
  });

  return (
    <LiveModeProvider>
      <AssistantRuntimeProvider runtime={runtime}>
        <SidebarProvider>
          <ThreadListSidebar collapsible="icon" />
          <SidebarInset className="relative flex h-dvh flex-col overflow-hidden">
            <div className="pointer-events-none absolute inset-0 z-0">
              <SoftAurora
                speed={0.45}
                scale={1.5}
                brightness={0.85}
                color1="#f7f7f7"
                color2="#e100ff"
                bandHeight={0.5}
                bandSpread={1}
                opacity={0.28}
                enableMouseInteraction={false}
                clickPulse={false}
              />
            </div>
            <header className="relative z-10 flex h-12 shrink-0 items-center justify-between border-b px-3">
              <div className="flex items-center gap-2">
                <SidebarTrigger aria-label="Toggle sidebar" />
                <Separator orientation="vertical" className="h-4" />
                <span className="text-sm font-semibold tracking-tight">
                  Doodle
                </span>
                <span className="text-muted-foreground text-[11px]">v1</span>
              </div>
              <div className="flex items-center gap-2">
                <StopPcActionsButton />
                <AgentStatus />
                <ContextDisplay.Ring
                  modelContextWindow={1048576}
                  side="bottom"
                />
                <ThemeToggle />
              </div>
            </header>
            <div className="relative z-10 min-h-0 flex-1">
              <RunPowershellToolUI />
              <Thread components={threadComponents} />
            </div>
          </SidebarInset>
        </SidebarProvider>
        <GeminiLiveDialog />
        <AfkBriefingDialog />
      </AssistantRuntimeProvider>
    </LiveModeProvider>
  );
};
