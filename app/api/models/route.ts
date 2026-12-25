import { NextResponse } from "next/server";
import { probeColabServer, readColabConfig } from "@/lib/colab-config";

export interface FetchedModelOption {
  id: string;
  name: string;
  provider: "openai" | "google" | "groq" | "colab";
  description?: string;
  efforts?: boolean;
}

function formatOpenAiName(id: string): string {
  return id
    .replace(/^gpt-/i, "GPT-")
    .replace(/^chatgpt-/i, "ChatGPT-")
    .replace(/-mini\b/g, " mini")
    .replace(/-nano\b/g, " nano")
    .replace(/-pro\b/g, " Pro")
    .replace(/-turbo\b/g, " Turbo");
}

function isRelevantOpenAiChatModel(id: string): boolean {
  if (!/^(gpt-|o\d|chatgpt-)/i.test(id)) return false;
  if (
    /(realtime|audio|transcribe|tts|instruct|image|search|diarize|embedding|moderation)/i.test(
      id,
    )
  ) {
    return false;
  }
  return true;
}

export async function GET(req: Request) {
  const googleKey =
    req.headers.get("x-google-api-key")?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim();

  const openaiKey =
    req.headers.get("x-openai-api-key")?.trim() ||
    process.env.OPENAI_API_KEY?.trim();

  const groqKey =
    req.headers.get("x-groq-api-key")?.trim() ||
    process.env.GROQ_API_KEY?.trim();

  const models: FetchedModelOption[] = [];

  const tasks: Promise<void>[] = [];

  if (openaiKey) {
    tasks.push(
      (async () => {
        try {
          const res = await fetch("https://api.openai.com/v1/models", {
            headers: { Authorization: `Bearer ${openaiKey}` },
            signal: AbortSignal.timeout(8000),
          });
          if (!res.ok) return;
          const json = (await res.json()) as {
            data?: Array<{ id?: string; owned_by?: string }>;
          };
          for (const item of json.data ?? []) {
            const id = item.id?.trim();
            if (!id || !isRelevantOpenAiChatModel(id)) continue;
            const isReasoning = /^(o\d|gpt-5|gpt-6)/i.test(id);
            models.push({
              id,
              name: formatOpenAiName(id),
              provider: "openai",
              description: "OpenAI model",
              ...(isReasoning ? { efforts: true } : {}),
            });
          }
        } catch {
          // Ignore OpenAI model fetch failure; fallback list remains available
        }
      })(),
    );
  }

  if (googleKey) {
    tasks.push(
      (async () => {
        try {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(googleKey)}&pageSize=100`,
            { signal: AbortSignal.timeout(8000) },
          );
          if (!res.ok) return;
          const json = (await res.json()) as {
            models?: Array<{
              name?: string;
              displayName?: string;
              description?: string;
              supportedGenerationMethods?: string[];
            }>;
          };
          for (const item of json.models ?? []) {
            const rawName = item.name?.replace(/^models\//, "").trim();
            if (!rawName) continue;
            if (!/^(gemini-|gemma-)/i.test(rawName)) continue;
            if (/(embedding|aqa|imagen|veo|lyria|tts)/i.test(rawName)) continue;
            const methods = item.supportedGenerationMethods ?? [];
            if (
              methods.length > 0 &&
              !methods.includes("generateContent") &&
              !methods.includes("bidiGenerateContent")
            ) {
              continue;
            }
            models.push({
              id: rawName,
              name: item.displayName?.trim() || rawName,
              provider: "google",
              description: item.description?.trim() || "Google Gemini model",
              ...(rawName.startsWith("gemini-4-") ? { efforts: true } : {}),
            });
          }
        } catch {
          // Ignore Gemini model fetch failure; fallback list remains available
        }
      })(),
    );
  }

  if (groqKey) {
    tasks.push(
      (async () => {
        try {
          const res = await fetch("https://api.groq.com/openai/v1/models", {
            headers: { Authorization: `Bearer ${groqKey}` },
            signal: AbortSignal.timeout(8000),
          });
          if (!res.ok) return;
          const json = (await res.json()) as {
            data?: Array<{ id?: string; owned_by?: string }>;
          };
          for (const item of json.data ?? []) {
            const id = item.id?.trim();
            if (!id) continue;
            if (
              /(whisper|tts|orpheus|playai|guard|safeguard|embed)/i.test(id)
            ) {
              continue;
            }
            models.push({
              id: `groq:${id}`,
              name: `Groq · ${id}`,
              provider: "groq",
              description: item.owned_by
                ? `Groq · ${item.owned_by}`
                : "Groq fast inference model",
            });
          }
        } catch {
          // Ignore Groq model fetch failure; fallback list remains available
        }
      })(),
    );
  }

  tasks.push(
    (async () => {
      try {
        const colabConfig = readColabConfig();
        if (!colabConfig.baseUrl || !colabConfig.enabled) return;
        const probe = await probeColabServer(colabConfig);
        if (probe.status === "online" && probe.models.length > 0) {
          for (const m of probe.models) {
            models.push({
              id: `colab:${m.id}`,
              name: `Colab · ${m.name}`,
              provider: "colab",
              description: "Running on Google Colab GPU",
            });
          }
        } else {
          const fallbackId = colabConfig.modelName || "default";
          const label =
            colabConfig.modelName ||
            (probe.status === "online" ? "GGUF Model" : "GGUF (Offline)");
          models.push({
            id: `colab:${fallbackId}`,
            name: `Colab · ${label}`,
            provider: "colab",
            description:
              probe.status === "online"
                ? "Running on Google Colab GPU"
                : probe.error || "Google Colab server offline",
          });
        }
      } catch {
        // Ignore Colab probe errors
      }
    })(),
  );

  await Promise.all(tasks);

  return NextResponse.json({ models });
}
