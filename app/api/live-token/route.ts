import { GoogleGenAI, Modality, ThinkingLevel } from "@google/genai";
import { saveDiscordBotGeminiKey } from "@/lib/discord-memory";
import { getInteractionMcpTools, getMcpSystemPrompt } from "@/lib/mcp-tools";
import {
  getInteractionMemoryTools,
  getMemorySystemPrompt,
} from "@/lib/memory-tools";
import {
  DOODLE_OWNER_LOYALTY_RULE,
  getLivePcFunctionDeclarations,
  getLiveScreenShareDeclarations,
  LIVE_SCREEN_SHARE_PROMPT,
  PC_SYSTEM_PROMPT,
} from "@/lib/pc-tools";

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

const THINKING_LEVEL_MAP: Record<string, ThinkingLevel> = {
  minimal: ThinkingLevel.MINIMAL,
  low: ThinkingLevel.LOW,
  medium: ThinkingLevel.MEDIUM,
  high: ThinkingLevel.HIGH,
};

export async function POST(req: Request) {
  if (!isAllowedRequestContext(req)) {
    return Response.json(
      { error: "Cross-origin requests are not allowed." },
      { status: 403 },
    );
  }

  const apiKey =
    req.headers.get("x-google-api-key")?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim();

  if (!apiKey) {
    return Response.json(
      {
        error:
          "Google AI Studio API key missing. Add your API key in Settings or set GEMINI_API_KEY.",
      },
      { status: 401 },
    );
  }

  let body: {
    voiceName?: string;
    thinkingLevel?: string;
    systemInstruction?: string;
    pcControlEnabled?: boolean;
  } = {};
  try {
    body = await req.json();
  } catch {
    // Optional JSON body
  }

  const voiceName =
    typeof body.voiceName === "string" && body.voiceName.trim()
      ? body.voiceName.trim()
      : "Charon";

  const thinkingEnum =
    typeof body.thinkingLevel === "string"
      ? THINKING_LEVEL_MAP[body.thinkingLevel.toLowerCase()]
      : undefined;

  const isNonBlocking = Boolean(
    thinkingEnum && thinkingEnum !== ThinkingLevel.MINIMAL,
  );
  const pcControlEnabled = body.pcControlEnabled !== false;

  const memoryPrompt = getMemorySystemPrompt();
  saveDiscordBotGeminiKey(apiKey);
  const mcpTools = getInteractionMcpTools();
  const mcpPrompt = getMcpSystemPrompt();

  const baseSystemInstruction =
    typeof body.systemInstruction === "string" && body.systemInstruction.trim()
      ? body.systemInstruction.trim()
      : pcControlEnabled
        ? PC_SYSTEM_PROMPT
        : `You are Doodle, a friendly, concise real-time voice and coding assistant.\n\n${DOODLE_OWNER_LOYALTY_RULE}\n\n${LIVE_SCREEN_SHARE_PROMPT}`;

  const systemInstruction = [mcpPrompt, memoryPrompt, baseSystemInstruction]
    .filter(Boolean)
    .join("\n\n");

  const extraDeclarations = [...getInteractionMemoryTools(), ...mcpTools].map(
    (t) => ({
      name: t.name,
      description: t.description,
      parametersJsonSchema: t.parameters,
    }),
  );

  const functionDeclarations = [
    ...getLiveScreenShareDeclarations(isNonBlocking),
    ...(pcControlEnabled ? getLivePcFunctionDeclarations(isNonBlocking) : []),
    ...extraDeclarations,
  ];

  try {
    // v1beta is required for Live API ephemeral tokens and gemini-4-live.
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { apiVersion: "v1beta" },
    });

    const token = await ai.authTokens.create({
      config: {
        uses: 1,
        liveConnectConstraints: {
          model: "gemini-4-live",
          config: {
            responseModalities: [Modality.AUDIO],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            contextWindowCompression: { slidingWindow: {} },
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
            ...(isNonBlocking
              ? { thinkingConfig: { thinkingLevel: thinkingEnum } }
              : {}),
            tools: [{ functionDeclarations }],
            systemInstruction: {
              parts: [{ text: systemInstruction }],
            },
          },
        },
      },
    });

    if (!token.name) {
      return Response.json(
        { error: "Failed to mint ephemeral Live token." },
        { status: 502 },
      );
    }

    return Response.json({
      token: token.name,
      model: "gemini-4-live",
      voiceName,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to initialize Gemini 4 Live token.";
    return Response.json({ error: message }, { status: 500 });
  }
}
