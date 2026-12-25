import { createOpenAI } from "@ai-sdk/openai";
import { frontendTools } from "@assistant-ui/ai-sdk";
import {
  GoogleGenAI,
  ThinkingLevel,
  type Content,
  type FunctionDeclaration,
  type Part,
} from "@google/genai";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  jsonSchema,
  type JSONSchema7,
  stepCountIs,
  streamText,
  tool,
  type ToolSet,
  type UIMessage,
} from "ai";
import {
  executeModeToolCall,
  getInteractionModeTools,
  getModeSystemPrompt,
  MODE_TOOL_NAMES,
  type AgentMode,
} from "@/lib/agent-modes";
import {
  executeMcpToolCall,
  getInteractionMcpTools,
  getMcpSystemPrompt,
  MCP_TOOL_NAMES,
} from "@/lib/mcp-tools";
import {
  saveDiscordBotGeminiKey,
  saveDiscordBotGroqKey,
  saveDiscordBotOpenAiKey,
} from "@/lib/discord-memory";
import {
  normalizeColabBaseUrl,
  readColabConfig,
  resolveColabTargetModel,
} from "@/lib/colab-config";
import {
  executeMemoryToolCall,
  extractAndSaveMainMemoryInBackground,
  getCompactMemoryContext,
  getInteractionMemoryTools,
  getMemorySystemPrompt,
  MEMORY_TOOL_NAMES,
} from "@/lib/memory-tools";
import { executePcToolCall } from "@/lib/pc-executor";
import {
  DOODLE_OWNER_LOYALTY_RULE,
  getInteractionPcTools,
  PC_SYSTEM_PROMPT,
} from "@/lib/pc-tools";
import {
  parseResetDurationMs,
  type ProviderRateLimitHeaders,
  type RateLimitEventMetadata,
} from "@/lib/rate-limits";

export const maxDuration = 60;

function isAllowedRequestContext(req: Request) {
  const fetchSite = req.headers.get("sec-fetch-site");
  if (fetchSite !== null) {
    return fetchSite === "same-origin" || fetchSite === "none";
  }

  const origin = req.headers.get("origin");
  if (origin === null) return true;

  try {
    return new URL(origin).origin === new URL(req.url).origin;
  } catch {
    return false;
  }
}

function isGeminiModel(modelId: string): boolean {
  return modelId.startsWith("gemini-") || modelId.startsWith("gemma-");
}

function parseDataUrl(url: string): { mimeType: string; data: string } | null {
  const match = /^data:([^;]+);base64,([\s\S]+)$/.exec(url);
  if (!match) return null;
  return { mimeType: match[1]!, data: match[2]! };
}

type ToolCategory = "pc" | "mcp" | "memory" | "mode";

const BASE_CHAT_PROMPT =
  `You are Doodle, a concise, accurate, helpful real AI assistant. Never fabricate facts, file paths, or tool results; if you need a capability (PC control, Discord/WhatsApp/Notion/reports/summaries, or memory editing) that isn't loaded yet, call \`activate_tools\`. Note: 'summarise'/'summary'/'report'/'scan' for Discord refers to generating a Discord intelligence report via the mcp tools.\n\n${DOODLE_OWNER_LOYALTY_RULE}`;

const PC_INTENT_RE =
  /\b(pc|windows|desktop|screen|screenshot|capture|highlight|click|mouse|keyboard|type|press|scroll|hotkey|shortcut|open|launch|app|chrome|notepad|calc|terminal|powershell|cmd|command|process|file|folder|volume|window|minimize|maximize|close)\b/i;

const MCP_INTENT_RE =
  /\b(discord|guild|server|channel|dm|dms|whatsapp|notion|message|messages|inbox|send|reply|chat|report|reports|scan|summarise|summarize|summary)\b/i;

const REPORT_INTENT_RE =
  /\b(report|reports|scan|summarise|summarize|summary)\b/i;

const DISCORD_RAW_READ_TOOLS = new Set([
  "discord_list_channels",
  "discord_read_messages",
  "discord_read_memory",
  "discord_send_message",
]);

const MEMORY_INTENT_RE =
  /\b(remember|forget|memory|memories|save that|note that|my name|i like|i prefer|my goal|profile)\b/i;

function getRecentUserText(messages: UIMessage[], limit = 2): string {
  const texts: string[] = [];
  for (let i = messages.length - 1; i >= 0 && texts.length < limit; i--) {
    const m = messages[i];
    if (m?.role !== "user") continue;
    const text = m.parts
      ?.filter((p): p is { type: "text"; text: string } => p.type === "text")
      .map((p) => p.text)
      .join(" ")
      .trim();
    if (text) texts.push(text);
  }
  return texts.join(" ");
}

function uiMessagesToGenAiContents(messages: UIMessage[]): Content[] {
  const contents: Content[] = [];

  for (const msg of messages) {
    const parts: Part[] = [];

    for (const part of msg.parts ?? []) {
      if (part.type === "text" && part.text) {
        parts.push({ text: part.text });
      } else if (part.type === "file" && typeof part.url === "string") {
        const parsed = parseDataUrl(part.url);
        if (parsed) {
          parts.push({
            inlineData: {
              mimeType: parsed.mimeType,
              data: parsed.data,
            },
          });
        }
      }
    }

    if (parts.length === 0) continue;

    if (msg.role === "assistant") {
      contents.push({ role: "model", parts });
    } else if (msg.role === "user") {
      contents.push({ role: "user", parts });
    }
  }

  return contents;
}

function toFunctionDeclarations(
  defs: Array<{
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  }>,
): FunctionDeclaration[] {
  return defs.map((def) => ({
    name: def.name,
    description: def.description,
    parametersJsonSchema: def.parameters,
  }));
}

function toThinkingLevel(effort: string | undefined): ThinkingLevel | undefined {
  if (effort === "low") return ThinkingLevel.LOW;
  if (effort === "medium") return ThinkingLevel.MEDIUM;
  if (effort === "high") return ThinkingLevel.HIGH;
  return undefined;
}

function getLastUserMessageText(messages: UIMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m?.role !== "user") continue;
    const text = m.parts
      ?.filter((p): p is { type: "text"; text: string } => p.type === "text")
      .map((p) => p.text)
      .join(" ")
      .trim();
    if (text) return text;
  }
  return "";
}

function buildBackendAiSdkTools(
  agentMode: AgentMode,
  pcControlEnabled: boolean,
  isReportIntent: boolean,
) {
  const mcpTools = getInteractionMcpTools().filter(
    (t) => !(isReportIntent && DISCORD_RAW_READ_TOOLS.has(t.name)),
  );
  const defs = [
    ...getInteractionMemoryTools(),
    ...mcpTools,
    ...getInteractionModeTools(agentMode),
    ...(pcControlEnabled ? getInteractionPcTools() : []),
  ];

  const mapped: ToolSet = {};
  for (const def of defs) {
    mapped[def.name] = tool({
      description: def.description,
      inputSchema: jsonSchema<Record<string, unknown>>(
        def.parameters as JSONSchema7,
      ),
      execute: async (args) => {
        if (MEMORY_TOOL_NAMES.has(def.name)) {
          return executeMemoryToolCall(def.name, args);
        }
        if (MCP_TOOL_NAMES.has(def.name)) {
          return executeMcpToolCall(def.name, args);
        }
        if (MODE_TOOL_NAMES.has(def.name)) {
          return executeModeToolCall(def.name, args);
        }
        return executePcToolCall(def.name, args);
      },
    });
  }
  return mapped;
}

export async function POST(req: Request) {
  if (!isAllowedRequestContext(req)) {
    return Response.json(
      { error: "Cross-origin requests are not allowed." },
      { status: 403 },
    );
  }

  const {
    messages,
    system,
    tools,
    config,
  }: {
    messages: UIMessage[];
    system?: string;
    tools?: Record<string, { description?: string; parameters: JSONSchema7 }>;
    config?: {
      modelName?: string;
      reasoningEffort?: string;
    };
  } = await req.json();

  const rawModelName =
    typeof config?.modelName === "string" && config.modelName.trim()
      ? config.modelName.trim()
      : "gemini-4-hydrogen";
  const modelName =
    rawModelName === "gemini-4-live" ? "gemini-3.5-flash-lite" : rawModelName;

  const pcControlEnabled = req.headers.get("x-pc-control") !== "false";

  if (isGeminiModel(modelName)) {
    const rawGeminiKey = req.headers.get("x-google-api-key")?.trim();
    const rawOpenAiKey = req.headers.get("x-openai-api-key")?.trim();
    const rawGroqKey = req.headers.get("x-groq-api-key")?.trim();
    if (rawGeminiKey) saveDiscordBotGeminiKey(rawGeminiKey);
    if (rawOpenAiKey) saveDiscordBotOpenAiKey(rawOpenAiKey);
    if (rawGroqKey) saveDiscordBotGroqKey(rawGroqKey);

    const apiKey =
      rawGeminiKey ||
      process.env.GEMINI_API_KEY?.trim() ||
      process.env.GOOGLE_API_KEY?.trim();

    if (!apiKey) {
      return Response.json(
        {
          error:
            "Google AI Studio API key missing. Add your key in Settings or set GEMINI_API_KEY.",
        },
        { status: 401 },
      );
    }

    saveDiscordBotGeminiKey(apiKey);

    const ai = new GoogleGenAI({ apiKey });
    const conversationContents = uiMessagesToGenAiContents(messages);
    const effort = config?.reasoningEffort;
    const supportsThinking = modelName.startsWith("gemini-4-");
    const thinkingLevel = supportsThinking ? toThinkingLevel(effort) : undefined;

    const rawMode = req.headers.get("x-agent-mode");
    const agentMode: AgentMode =
      rawMode === "coding" || rawMode === "study" ? rawMode : "personal";
    const modePrompt = getModeSystemPrompt(agentMode);

    const recentUserText = getRecentUserText(messages, 4);
    const latestUserText = getLastUserMessageText(messages);
    const isExplicitRawDiscordOp =
      /\b(send|reply|dm|channels|read messages|last \d+ messages)\b/i.test(
        latestUserText,
      );
    const isReportIntent =
      !isExplicitRawDiscordOp && REPORT_INTENT_RE.test(recentUserText);
    const allMemoryTools = getInteractionMemoryTools();
    const allMcpTools = getInteractionMcpTools().filter(
      (t) => !(isReportIntent && DISCORD_RAW_READ_TOOLS.has(t.name)),
    );
    const allModeTools = getInteractionModeTools(agentMode);
    const allPcTools = pcControlEnabled ? getInteractionPcTools() : [];

    // Mode-aware Smart Pre-Router: always load Coding/Study tools in those modes,
    // and pre-load PC/MCP/Memory only when recent user intent calls for them.
    const activeCategories = new Set<ToolCategory>();
    if (agentMode !== "personal" && allModeTools.length > 0) {
      activeCategories.add("mode");
    }
    if (pcControlEnabled && PC_INTENT_RE.test(recentUserText)) {
      activeCategories.add("pc");
    }
    if (allMcpTools.length > 0 && MCP_INTENT_RE.test(recentUserText)) {
      activeCategories.add("mcp");
    }
    if (MEMORY_INTENT_RE.test(recentUserText)) {
      activeCategories.add("memory");
    }

    const availableLazyCategories: ToolCategory[] = [
      ...(pcControlEnabled ? (["pc"] as const) : []),
      ...(allMcpTools.length > 0 ? (["mcp"] as const) : []),
      "memory",
    ];

    const buildActiveConfig = () => {
      const inactive = availableLazyCategories.filter(
        (c) => !activeCategories.has(c),
      );
      const defs = [
        ...(activeCategories.has("memory") ? allMemoryTools : []),
        ...(activeCategories.has("mcp") ? allMcpTools : []),
        ...(activeCategories.has("mode") ? allModeTools : []),
        ...(activeCategories.has("pc") ? allPcTools : []),
      ];

      if (inactive.length > 0) {
        defs.push({
          type: "function",
          name: "activate_tools",
          description: `Load additional tool categories on demand (${inactive.join(", ")}). Call this before using PC control, Discord/WhatsApp/Notion, or explicit memory edit tools if not yet loaded.`,
          parameters: {
            type: "object",
            properties: {
              categories: {
                type: "array",
                items: { type: "string", enum: inactive },
                description: "Categories to load for this turn.",
              },
            },
            required: ["categories"],
          },
        });
      }

      const memoryBlock = activeCategories.has("memory")
        ? getMemorySystemPrompt()
        : getCompactMemoryContext();

      const systemInstruction =
        [
          BASE_CHAT_PROMPT,
          modePrompt,
          memoryBlock,
          activeCategories.has("mcp") ? getMcpSystemPrompt() : "",
          activeCategories.has("pc") ? PC_SYSTEM_PROMPT : "",
          system ?? "",
        ]
          .filter(Boolean)
          .join("\n\n") || undefined;

      return {
        systemInstruction,
        declarations: toFunctionDeclarations(defs),
      };
    };

    const stream = createUIMessageStream({
      execute: async ({ writer }) => {
        const textId = crypto.randomUUID();
        const reasoningId = crypto.randomUUID();
        let textStarted = false;
        let reasoningStarted = false;

        writer.write({ type: "start" });
        writer.write({ type: "start-step" });

        const maxToolHops = 6;
        const workingContents: Content[] = [...conversationContents];
        let latestUsage:
          | {
              promptTokenCount?: number;
              candidatesTokenCount?: number;
              thoughtsTokenCount?: number;
              cachedContentTokenCount?: number;
              totalTokenCount?: number;
            }
          | undefined;
        let hopCount = 0;
        let assistantText = "";
        let savedMemoryInTurn = false;

        for (let hop = 0; hop < maxToolHops; hop++) {
          hopCount++;
          const { systemInstruction, declarations } = buildActiveConfig();

          const genStream = await ai.models.generateContentStream({
            model: modelName,
            contents: workingContents,
            config: {
              abortSignal: req.signal,
              ...(systemInstruction ? { systemInstruction } : {}),
              ...(declarations.length > 0
                ? { tools: [{ functionDeclarations: declarations }] }
                : {}),
              ...(thinkingLevel
                ? {
                    thinkingConfig: {
                      includeThoughts: true,
                      thinkingLevel,
                    },
                  }
                : {}),
            },
          });

          const modelParts: Part[] = [];
          const functionCalls: Array<{
            id: string;
            name: string;
            args: Record<string, unknown>;
          }> = [];

          for await (const chunk of genStream) {
            if (chunk.usageMetadata) {
              latestUsage = chunk.usageMetadata;
            }

            const parts = chunk.candidates?.[0]?.content?.parts ?? [];
            for (const part of parts) {
              modelParts.push(part);

              if (part.thought && typeof part.text === "string" && part.text) {
                if (!reasoningStarted) {
                  writer.write({ type: "reasoning-start", id: reasoningId });
                  reasoningStarted = true;
                }
                writer.write({
                  type: "reasoning-delta",
                  id: reasoningId,
                  delta: part.text,
                });
              } else if (typeof part.text === "string" && part.text) {
                if (reasoningStarted) {
                  writer.write({ type: "reasoning-end", id: reasoningId });
                  reasoningStarted = false;
                }
                if (!textStarted) {
                  writer.write({ type: "text-start", id: textId });
                  textStarted = true;
                }
                assistantText += part.text;
                writer.write({
                  type: "text-delta",
                  id: textId,
                  delta: part.text,
                });
              } else if (part.functionCall?.name) {
                functionCalls.push({
                  id: part.functionCall.id || crypto.randomUUID(),
                  name: part.functionCall.name,
                  args: (part.functionCall.args ?? {}) as Record<
                    string,
                    unknown
                  >,
                });
              }
            }
          }

          if (functionCalls.length === 0) {
            break;
          }

          workingContents.push({ role: "model", parts: modelParts });
          const responseParts: Part[] = [];

          for (const call of functionCalls) {
            if (MEMORY_TOOL_NAMES.has(call.name)) {
              savedMemoryInTurn = true;
            }
            const isSilentTool =
              call.name === "activate_tools" ||
              MEMORY_TOOL_NAMES.has(call.name) ||
              call.name === "update_study_stats";

            if (!isSilentTool) {
              writer.write({
                type: "tool-input-start",
                toolCallId: call.id,
                toolName: call.name,
              });
              writer.write({
                type: "tool-input-available",
                toolCallId: call.id,
                toolName: call.name,
                input: call.args,
              });
            }

            let result: Record<string, unknown>;
            try {
              if (call.name === "activate_tools") {
                const requested = Array.isArray(call.args.categories)
                  ? call.args.categories
                  : [];
                const activated: string[] = [];
                for (const item of requested) {
                  if (
                    (item === "pc" && pcControlEnabled) ||
                    (item === "mcp" && allMcpTools.length > 0) ||
                    item === "memory"
                  ) {
                    activeCategories.add(item);
                    activated.push(item);
                  }
                }
                result = { ok: true, activated };
              } else {
                result = MEMORY_TOOL_NAMES.has(call.name)
                  ? executeMemoryToolCall(call.name, call.args)
                  : MODE_TOOL_NAMES.has(call.name)
                    ? executeModeToolCall(call.name, call.args)
                    : MCP_TOOL_NAMES.has(call.name)
                      ? await executeMcpToolCall(call.name, call.args)
                      : await executePcToolCall(call.name, call.args, false);
              }
            } catch (err) {
              result = {
                ok: false,
                error: err instanceof Error ? err.message : String(err),
              };
            }

            if (!isSilentTool) {
              writer.write({
                type: "tool-output-available",
                toolCallId: call.id,
                output: result,
              });
            }

            responseParts.push({
              functionResponse: {
                ...(call.id ? { id: call.id } : {}),
                name: call.name,
                response: result,
              },
            });
          }

          workingContents.push({ role: "user", parts: responseParts });
        }

        if (reasoningStarted) {
          writer.write({ type: "reasoning-end", id: reasoningId });
        }
        if (textStarted) {
          writer.write({ type: "text-end", id: textId });
        }
        writer.write({ type: "finish-step" });
        const rateLimit: RateLimitEventMetadata = {
          provider: "google",
          modelId: rawModelName,
          requestsUsed: Math.max(1, hopCount),
          tokensUsed:
            latestUsage?.promptTokenCount ?? latestUsage?.totalTokenCount ?? 0,
          totalTokens: latestUsage?.totalTokenCount ?? 0,
          timestamp: Date.now(),
          source: "tracked",
        };
        const messageMetadata = {
          ...(latestUsage
            ? {
                usage: {
                  inputTokens: latestUsage.promptTokenCount ?? 0,
                  outputTokens: latestUsage.candidatesTokenCount ?? 0,
                  ...(latestUsage.thoughtsTokenCount !== undefined
                    ? { reasoningTokens: latestUsage.thoughtsTokenCount }
                    : {}),
                  ...(latestUsage.cachedContentTokenCount !== undefined
                    ? { cachedInputTokens: latestUsage.cachedContentTokenCount }
                    : {}),
                  totalTokens:
                    latestUsage.totalTokenCount ??
                    (latestUsage.promptTokenCount ?? 0) +
                      (latestUsage.candidatesTokenCount ?? 0),
                },
              }
            : {}),
          rateLimit,
        };
        writer.write({
          type: "finish",
          finishReason: "stop",
          messageMetadata,
        });

        if (!savedMemoryInTurn) {
          const lastUserMsg = getLastUserMessageText(messages);
          if (lastUserMsg) {
            void extractAndSaveMainMemoryInBackground({
              userMessage: lastUserMsg,
              assistantReply: assistantText,
              geminiApiKey: apiKey,
            });
          }
        }
      },
      onError: (error) =>
        error instanceof Error ? error.message : String(error),
    });

    return createUIMessageStreamResponse({ stream });
  }

  const isColabModel = modelName.startsWith("colab:");
  const isGroqModel = modelName.startsWith("groq:");
  let languageModel;
  let effectiveSystem = system;

  const rawMode = req.headers.get("x-agent-mode");
  const agentMode: AgentMode =
    rawMode === "coding" || rawMode === "study" ? rawMode : "personal";

  if (isGroqModel) {
    const groqApiKey =
      req.headers.get("x-groq-api-key")?.trim() ||
      process.env.GROQ_API_KEY?.trim();
    if (!groqApiKey) {
      return Response.json(
        {
          error:
            "Groq API key missing. Add your key in Settings or set GROQ_API_KEY.",
        },
        { status: 401 },
      );
    }

    const targetModel =
      modelName.slice("groq:".length).trim() || "llama-3.3-70b-versatile";
    const groqProvider = createOpenAI({
      baseURL: "https://api.groq.com/openai/v1",
      apiKey: groqApiKey,
    });
    languageModel = groqProvider.chat(targetModel);

    const combinedSystem = [
      getModeSystemPrompt(agentMode),
      getMemorySystemPrompt(),
      getMcpSystemPrompt(),
      pcControlEnabled ? PC_SYSTEM_PROMPT : "",
      system ?? "",
    ]
      .filter(Boolean)
      .join("\n\n");
    effectiveSystem = combinedSystem || undefined;
  } else if (isColabModel) {
    const colabConfig = readColabConfig();
    const colabBaseUrl = normalizeColabBaseUrl(colabConfig.baseUrl);
    if (!colabConfig.enabled || !colabBaseUrl) {
      return Response.json(
        {
          error:
            "Google Colab backend is not configured. Open Settings and enter your Colab tunnel URL.",
        },
        { status: 400 },
      );
    }

    const targetModel = await resolveColabTargetModel(modelName);
    const colabProvider = createOpenAI({
      baseURL: colabBaseUrl,
      apiKey: colabConfig.apiKey || "colab-no-key",
    });
    languageModel = colabProvider.chat(targetModel);

    const combinedSystem = [
      getModeSystemPrompt(agentMode),
      getMemorySystemPrompt(),
      getMcpSystemPrompt(),
      pcControlEnabled ? PC_SYSTEM_PROMPT : "",
      system ?? "",
    ]
      .filter(Boolean)
      .join("\n\n");
    effectiveSystem = combinedSystem || undefined;
  } else {
    const openaiApiKey =
      req.headers.get("x-openai-api-key")?.trim() ||
      process.env.OPENAI_API_KEY?.trim();
    if (!openaiApiKey) {
      return Response.json(
        {
          error:
            "OpenAI API key missing. Add your key in Settings or set OPENAI_API_KEY.",
        },
        { status: 401 },
      );
    }
    const openaiProvider = createOpenAI({ apiKey: openaiApiKey });
    languageModel = openaiProvider(modelName);
    const mcpSys = getMcpSystemPrompt();
    if (mcpSys) {
      effectiveSystem = [mcpSys, effectiveSystem].filter(Boolean).join("\n\n");
    }
  }

  const recentUserText4 = getRecentUserText(messages, 4);
  const latestUserText = getLastUserMessageText(messages);
  const isReportIntent =
    !/\b(send|reply|dm|channels|read messages|last \d+ messages)\b/i.test(
      latestUserText,
    ) && REPORT_INTENT_RE.test(recentUserText4);
  const aiSDKTools = {
    ...frontendTools(tools ?? {}),
    ...buildBackendAiSdkTools(agentMode, pcControlEnabled, isReportIntent),
  };
  const result = streamText({
    abortSignal: req.signal,
    model: languageModel,
    messages: await convertToModelMessages(messages, { tools: aiSDKTools }),
    tools: aiSDKTools,
    stopWhen: stepCountIs(6),
    ...(effectiveSystem === undefined ? {} : { system: effectiveSystem }),
    onFinish: ({ text, steps: finishedSteps }) => {
      const calledMemoryTool = finishedSteps?.some((s) =>
        s.toolCalls?.some((tc) => MEMORY_TOOL_NAMES.has(tc.toolName)),
      );
      if (!calledMemoryTool) {
        const lastUserMsg = getLastUserMessageText(messages);
        const geminiApiKey =
          req.headers.get("x-google-api-key")?.trim() ||
          process.env.GEMINI_API_KEY?.trim() ||
          process.env.GOOGLE_API_KEY?.trim();
        if (lastUserMsg && geminiApiKey) {
          void extractAndSaveMainMemoryInBackground({
            userMessage: lastUserMsg,
            assistantReply: text || "",
            geminiApiKey,
          });
        }
      }
    },
  });

  const uiStream = result.toUIMessageStream({
    messageMetadata: ({ part }) => {
      if (part.type === "finish") {
        const rateLimit: RateLimitEventMetadata = {
          provider: "openai",
          modelId: rawModelName,
          requestsUsed: 1,
          tokensUsed:
            part.totalUsage?.inputTokens ?? part.totalUsage?.totalTokens ?? 0,
          totalTokens: part.totalUsage?.totalTokens ?? 0,
          timestamp: Date.now(),
          source: "tracked",
        };
        return { usage: part.totalUsage, rateLimit };
      }
      return undefined;
    },
    onError: (error) =>
      error instanceof Error ? error.message : String(error),
  });

  const enrichedStream = uiStream.pipeThrough(
    new TransformStream({
      async transform(chunk, controller) {
        if (chunk.type === "finish" && chunk.messageMetadata) {
          try {
            const res = await result.response;
            const headers = res?.headers;
            if (headers) {
              const parseNum = (v: string | undefined) => {
                if (!v) return undefined;
                const n = Number(v);
                return Number.isFinite(n) ? n : undefined;
              };
              const limitRequests = parseNum(
                headers["x-ratelimit-limit-requests"],
              );
              const remainingRequests = parseNum(
                headers["x-ratelimit-remaining-requests"],
              );
              const resetRequestsMs = parseResetDurationMs(
                headers["x-ratelimit-reset-requests"],
              );
              const limitTokens = parseNum(headers["x-ratelimit-limit-tokens"]);
              const remainingTokens = parseNum(
                headers["x-ratelimit-remaining-tokens"],
              );
              const resetTokensMs = parseResetDurationMs(
                headers["x-ratelimit-reset-tokens"],
              );

              if (
                limitRequests !== undefined ||
                limitTokens !== undefined
              ) {
                const providerHeaders: ProviderRateLimitHeaders = {
                  limitRequests,
                  remainingRequests,
                  resetRequestsMs,
                  limitTokens,
                  remainingTokens,
                  resetTokensMs,
                  capturedAt: Date.now(),
                };
                const meta = chunk.messageMetadata as Record<string, unknown>;
                const existing = meta.rateLimit as
                  | RateLimitEventMetadata
                  | undefined;
                if (existing) {
                  meta.rateLimit = {
                    ...existing,
                    source: "live-headers",
                    providerHeaders,
                  };
                }
              }
            }
          } catch {
            // Ignore response header extraction errors
          }
        }
        controller.enqueue(chunk);
      },
    }),
  );

  return createUIMessageStreamResponse({ stream: enrichedStream });
}
